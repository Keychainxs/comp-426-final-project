/**
 * Automatic chore assignment.
 *
 * Every active chore with a `nextDueDate` has a pending cycle due on that
 * date. A cycle "begins" one period before its due date (a weekly chore due
 * Friday begins the Friday before), and a one-time chore begins right away.
 * When a cycle has begun, the scheduler assigns it to the next eligible
 * member of the chore's saved rotation, after `lastAssignedTo`, wrapping to
 * the start. Members who are away or no longer in the household are skipped.
 *
 * - If nobody is eligible, the cycle stays pending (nothing is written) and
 *   the next run tries again.
 * - Each assignment keeps its cycle's due date, even when the run is late.
 *   A late run catches up on every cycle it missed, up to a limit per run.
 * - Each chore is handled in its own transaction with the chore row locked,
 *   and a unique index on (chore_id, cycle_date) backs that up, so
 *   overlapping runs create at most one assignment per cycle and advance
 *   the rotation once.
 *
 * This is a trusted system job, so it uses the privileged `db` connection.
 * It runs from the cron route `app/api/cron/assign-chores/route.ts` and from
 * `npm run assign-chores`.
 */

import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import {
  choreAssignmentsTable as assignments,
  choresTable as chores,
  householdMembersTable as members,
} from "@/server/db/schema";

type Recurrence = (typeof chores.recurrence.enumValues)[number];

/** Most cycles one chore can catch up on in a single run. */
const MAX_CYCLES_PER_RUN = 12;

/** Today's date as YYYY-MM-DD (UTC). */
export function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Moves a YYYY-MM-DD date `steps` periods forward (or back, if negative). */
export function shiftByPeriod(
  date: string,
  recurrence: Recurrence,
  steps: number,
): string {
  const d = new Date(`${date}T00:00:00Z`);
  if (recurrence === "monthly") {
    // Keep the day of the month, clamped to the target month's length
    // (Jan 31 + 1 month = Feb 28/29).
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + steps);
    const lastDay = new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
    ).getUTCDate();
    d.setUTCDate(Math.min(day, lastDay));
  } else {
    const days = { daily: 1, weekly: 7, biweekly: 14, one_time: 0 }[recurrence];
    d.setUTCDate(d.getUTCDate() + days * steps);
  }
  return d.toISOString().slice(0, 10);
}

/** The date a cycle due on `dueDate` begins. */
export function cycleStart(dueDate: string, recurrence: Recurrence): string {
  return recurrence === "one_time"
    ? "0001-01-01"
    : shiftByPeriod(dueDate, recurrence, -1);
}

/**
 * The next eligible member after `lastAssignedTo` in the rotation, wrapping
 * around. If `lastAssignedTo` isn't in the rotation, starts at the top.
 */
export function pickAssignee(
  rotation: string[],
  lastAssignedTo: string | null,
  eligible: Set<string>,
): string | null {
  const last = lastAssignedTo ? rotation.indexOf(lastAssignedTo) : -1;
  for (let step = 1; step <= rotation.length; step++) {
    const id = rotation[(last + step) % rotation.length];
    if (eligible.has(id)) return id;
  }
  return null;
}

export type SchedulerResult = {
  /** Assignments created. */
  assigned: { choreId: number; assignedTo: string; dueDate: string }[];
  /** Chores with a cycle that has begun but nobody eligible to take it. */
  pending: number[];
};

/**
 * Creates assignments for every chore cycle that has begun by `today`.
 * Rotation saves can also fill existing unassigned occurrences.
 */
export async function runChoreScheduler({
  today = todayDate(),
  choreIds,
  fillVacancies = false,
}: {
  today?: string;
  choreIds?: number[];
  fillVacancies?: boolean;
} = {}): Promise<SchedulerResult> {
  const due = await db
    .select({ id: chores.id })
    .from(chores)
    .where(
      and(
        eq(chores.status, "active"),
        fillVacancies ? undefined : isNotNull(chores.nextDueDate),
        choreIds ? inArray(chores.id, choreIds) : undefined,
      ),
    );

  const result: SchedulerResult = { assigned: [], pending: [] };
  for (const { id } of due) {
    await scheduleChore(id, today, result, fillVacancies);
  }
  return result;
}

async function scheduleChore(
  choreId: number,
  today: string,
  result: SchedulerResult,
  fillVacancies: boolean,
) {
  await db.transaction(async (tx) => {
    // Lock the chore so overlapping runs handle it one at a time. The second
    // run then sees the advanced `nextDueDate` and does nothing.
    const [chore] = await tx
      .select()
      .from(chores)
      .where(eq(chores.id, choreId))
      .for("update");
    if (!chore || chore.status !== "active") return;
    if (!fillVacancies && !chore.nextDueDate) return;

    const available = await tx
      .select({ id: members.userId })
      .from(members)
      .where(
        and(
          eq(members.householdId, chore.householdId),
          eq(members.isAway, false),
        ),
      );
    const eligible = new Set(available.map((m) => m.id));

    let dueDate: string | null = chore.nextDueDate;
    let lastAssignedTo = chore.lastAssignedTo;

    if (fillVacancies) {
      const vacant = and(
        eq(assignments.choreId, choreId),
        eq(assignments.completed, false),
        isNull(assignments.assignedTo),
      );
      const occurrences = await tx
        .select({ id: assignments.id })
        .from(assignments)
        .where(vacant)
        .orderBy(asc(assignments.dueDate), asc(assignments.id));

      for (const { id } of occurrences) {
        const assignee = pickAssignee(
          chore.rotationOrder,
          lastAssignedTo,
          eligible,
        );
        if (!assignee) break;

        const [filled] = await tx
          .update(assignments)
          .set({ assignedTo: assignee })
          .where(and(vacant, eq(assignments.id, id)))
          .returning({ id: assignments.id });
        if (filled) lastAssignedTo = assignee;
      }
    }

    for (let i = 0; i < MAX_CYCLES_PER_RUN && dueDate; i++) {
      if (cycleStart(dueDate, chore.recurrence) > today) break;

      const assignee = pickAssignee(
        chore.rotationOrder,
        lastAssignedTo,
        eligible,
      );
      if (!assignee) {
        // Nobody can take it. Leave the cycle and rotation as they are.
        result.pending.push(choreId);
        break;
      }

      const created = await tx
        .insert(assignments)
        .values({ choreId, assignedTo: assignee, dueDate, cycleDate: dueDate })
        .onConflictDoNothing({
          target: [assignments.choreId, assignments.cycleDate],
        })
        .returning({ id: assignments.id });

      if (created.length > 0) {
        lastAssignedTo = assignee;
        result.assigned.push({ choreId, assignedTo: assignee, dueDate });
      }

      dueDate =
        chore.recurrence === "one_time"
          ? null
          : shiftByPeriod(dueDate, chore.recurrence, 1);
    }

    if (
      dueDate !== chore.nextDueDate ||
      lastAssignedTo !== chore.lastAssignedTo
    ) {
      await tx
        .update(chores)
        .set({ nextDueDate: dueDate, lastAssignedTo })
        .where(eq(chores.id, choreId));
    }
  });
}
