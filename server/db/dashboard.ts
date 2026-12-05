import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { asUser, db, type UserTransaction } from "./index";
import { listHouseholds, loadHouseholdSwaps } from "./households";
import {
  choreAssignmentsTable as assignments,
  choresTable as chores,
  householdMembersTable as members,
  householdsTable as households,
  profilesTable as profiles,
} from "./schema";

/**
 * Load assignments for the signed-in user in their current households.
 * Only active chores contribute open work. Completed assignments remain
 * available as history even after a chore is paused or archived.
 */
export async function loadDashboard(userId: string) {
  const householdRows = await listHouseholds(userId);
  const [choreRows, swapRows] = await asUser(userId, (tx) =>
    loadDashboardRows(tx, userId),
  );

  return {
    households: householdRows,
    chores: choreRows,
    pendingSwaps: swapRows.length,
    incomingSwaps: swapRows.filter(({ recipientId }) => recipientId === userId),
  };
}

async function loadDashboardRows(tx: UserTransaction, userId: string) {
  // One transaction runs one query at a time, so these run in order.
  const choreRows = await tx
    .select({
      choreId: chores.id,
      assignmentId: assignments.id,
      name: chores.name,
      recurrence: chores.recurrence,
      nextDueDate: chores.nextDueDate,
      status: chores.status,
      householdId: households.id,
      household: households.name,
      timeZone: households.timeZone,
      assignedTo: assignments.assignedTo,
      assignee: profiles.name,
      dueDate: assignments.dueDate,
      completed: assignments.completed,
      completedAt: assignments.completedAt,
    })
    .from(chores)
    .innerJoin(households, eq(households.id, chores.householdId))
    .innerJoin(members, eq(members.householdId, households.id))
    .innerJoin(assignments, eq(assignments.choreId, chores.id))
    .leftJoin(profiles, eq(profiles.id, assignments.assignedTo))
    .where(
      and(
        eq(members.userId, userId),
        eq(assignments.assignedTo, userId),
        or(eq(chores.status, "active"), eq(assignments.completed, true)),
      ),
    )
    .orderBy(
      asc(assignments.dueDate),
      asc(chores.id),
      asc(assignments.id),
    );

  const swapRows = await loadHouseholdSwaps(tx, userId, { pendingOnly: true });

  return [choreRows, swapRows] as const;
}

/**
 * A member can complete only their own open assignment while its chore is
 * active and the member still belongs to the household.
 */
export async function completeAssignment(userId: string, assignmentId: number) {
  // Runs under RLS as the user, so the database also refuses assignments
  // that aren't theirs.
  const updated = await asUser(userId, (tx) =>
    tx
      .update(assignments)
      .set({ completed: true, completedAt: new Date() })
      .from(chores)
      .innerJoin(members, eq(members.householdId, chores.householdId))
      .where(
        and(
          eq(assignments.id, assignmentId),
          eq(assignments.choreId, chores.id),
          eq(assignments.assignedTo, userId),
          eq(assignments.completed, false),
          eq(chores.status, "active"),
          eq(members.userId, userId),
        ),
      )
      .returning({ id: assignments.id }),
  );

  return updated.length > 0;
}

/**
 * Assign an unassigned open occurrence to a current member of its household.
 * This intentionally does not change the chore's recurring rotation.
 */
export async function reassignOpenAssignment(
  callerId: string,
  assignmentId: number,
  assigneeId: string,
) {
  return db.transaction(async (tx) => {
    const [assignment] = await tx
      .select({ householdId: chores.householdId })
      .from(assignments)
      .innerJoin(chores, eq(chores.id, assignments.choreId))
      .where(eq(assignments.id, assignmentId));

    if (!assignment) return false;

    // Match the household-first lock order used by member removal. This
    // prevents a departure from racing with an assignment to that member.
    const [household] = await tx
      .select({ id: households.id })
      .from(households)
      .where(eq(households.id, assignment.householdId))
      .for("update");
    if (!household) return false;

    const eligibleMembers = await tx
      .select({ userId: members.userId })
      .from(members)
      .where(
        and(
          eq(members.householdId, assignment.householdId),
          inArray(members.userId, [callerId, assigneeId]),
        ),
      );
    if (
      !eligibleMembers.some(({ userId }) => userId === callerId) ||
      !eligibleMembers.some(({ userId }) => userId === assigneeId)
    ) {
      return false;
    }

    const updated = await tx
      .update(assignments)
      .set({ assignedTo: assigneeId, awayAssigneeId: null })
      .from(chores)
      .where(
        and(
          eq(assignments.id, assignmentId),
          eq(assignments.choreId, chores.id),
          isNull(assignments.assignedTo),
          eq(assignments.completed, false),
          eq(chores.householdId, assignment.householdId),
          eq(chores.status, "active"),
        ),
      )
      .returning({ id: assignments.id });

    return updated.length > 0;
  });
}
