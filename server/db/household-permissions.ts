/**
 * Household operations that need a permission check: away status,
 * configuring chores and rotations, completing or overriding
 * assignments, and swap requests.
 *
 * Member operations normally run under RLS and check the user's household
 * role in code. The away handoff uses a trusted transaction to change
 * assignees after verifying the caller's membership.
 *
 * A household the user does not belong to is reported as "not found", never
 * "forbidden", so its ID does not reveal whether it exists.
 */

import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { asUser, db, type UserTransaction } from "@/server/db";
import {
  choreAssignmentsTable as assignments,
  choresTable as chores,
  householdMembersTable as members,
  householdsTable as households,
  swapRequestsTable as swaps,
} from "@/server/db/schema";
import {
  AssignmentUpdate,
  ChoreUpdate,
  NewSwapRequest,
  SwapResponse,
} from "@/server/models/inputs";
import { pickAssignee } from "@/server/db/scheduler";

export type AccessErrorCode =
  "NOT_FOUND" | "FORBIDDEN" | "BAD_REQUEST" | "CONFLICT";

export class AccessError extends Error {
  constructor(
    readonly code: AccessErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AccessError";
  }
}

type Role = "admin" | "member";

/** Runs `fn` under RLS and turns database permission errors into `AccessError`s. */
export async function withHouseholdAccess<T>(
  userId: string,
  fn: (tx: UserTransaction) => Promise<T>,
): Promise<T> {
  try {
    return await asUser(userId, fn);
  } catch (error) {
    if (error instanceof AccessError) throw error;
    const code = postgresErrorCode(error);
    if (code === "42501") {
      throw new AccessError("FORBIDDEN", "You can't make this change.");
    }
    if (code === "P0001") {
      throw new AccessError("CONFLICT", postgresErrorMessage(error));
    }
    throw error;
  }
}

function postgresErrorCode(error: unknown): string | undefined {
  // Drizzle wraps driver errors; the Postgres error is on `cause`.
  for (let e = error; e && typeof e === "object"; e = (e as Error).cause) {
    if ("code" in e && typeof e.code === "string") return e.code;
  }
  return undefined;
}

function postgresErrorMessage(error: unknown): string {
  let message = "This change conflicts with the current data.";
  for (let e = error; e && typeof e === "object"; e = (e as Error).cause) {
    if ("code" in e && e instanceof Error) message = e.message;
  }
  return message;
}

async function roleIn(
  tx: UserTransaction,
  userId: string,
  householdId: number,
): Promise<Role | null> {
  const [row] = await tx
    .select({ role: members.role })
    .from(members)
    .where(
      and(eq(members.householdId, householdId), eq(members.userId, userId)),
    );
  return row?.role ?? null;
}

export async function requireRole(
  tx: UserTransaction,
  userId: string,
  householdId: number,
  needed: Role,
): Promise<Role> {
  const role = await roleIn(tx, userId, householdId);
  if (!role) throw new AccessError("NOT_FOUND", "Household not found.");
  if (needed === "admin" && role !== "admin") {
    throw new AccessError(
      "FORBIDDEN",
      "Only household admins can make this change.",
    );
  }
  return role;
}

async function memberIds(tx: UserTransaction, householdId: number) {
  const rows = await tx
    .select({ id: members.userId })
    .from(members)
    .where(eq(members.householdId, householdId));
  return new Set(rows.map((r) => r.id));
}

async function loadAssignment(tx: UserTransaction, assignmentId: number) {
  const [row] = await tx
    .select({
      id: assignments.id,
      householdId: chores.householdId,
      assignedTo: assignments.assignedTo,
      completed: assignments.completed,
    })
    .from(assignments)
    .innerJoin(chores, eq(chores.id, assignments.choreId))
    .where(eq(assignments.id, assignmentId));
  return row ?? null;
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------

/** A member temporarily hands off unfinished chores or takes them back. */
export function setAway(userId: string, householdId: number, isAway: boolean) {
  return db.transaction(async (tx) => {
    await requireRole(tx, userId, householdId, "member");
    // Serialize against other away toggles and household membership changes.
    await tx
      .select({ id: households.id })
      .from(households)
      .where(eq(households.id, householdId))
      .for("no key update");
    await requireRole(tx, userId, householdId, "member");

    // The scheduler locks the chore before reading member availability.
    const householdChores = isAway
      ? await tx
          .select({
            id: chores.id,
            rotationOrder: chores.rotationOrder,
            lastAssignedTo: chores.lastAssignedTo,
          })
          .from(chores)
          .where(eq(chores.householdId, householdId))
          .orderBy(asc(chores.id))
          .for("no key update")
      : [];

    await tx
      .update(members)
      .set({ isAway })
      .where(
        and(eq(members.householdId, householdId), eq(members.userId, userId)),
      );

    if (!isAway) {
      await tx
        .update(assignments)
        .set({ assignedTo: userId, awayAssigneeId: null })
        .from(chores)
        .where(
          and(
            eq(assignments.choreId, chores.id),
            eq(chores.householdId, householdId),
            eq(assignments.awayAssigneeId, userId),
            eq(assignments.completed, false),
          ),
        );
    }

    if (householdChores.length > 0) {
      const eligible = new Set(await availableMemberIds(tx, householdId));
      for (const chore of householdChores) {
        const replacement = pickAssignee(chore.rotationOrder, userId, eligible);
        const moved = await tx
          .update(assignments)
          .set({
            assignedTo: replacement,
            awayAssigneeId: sql`coalesce(${assignments.awayAssigneeId}, ${userId})`,
          })
          .where(
            and(
              eq(assignments.choreId, chore.id),
              eq(assignments.assignedTo, userId),
              eq(assignments.completed, false),
            ),
          )
          .returning({ id: assignments.id });

        // Advance the cursor only if this handoff replaces its current holder.
        if (moved.length && replacement && chore.lastAssignedTo === userId) {
          await tx
            .update(chores)
            .set({ lastAssignedTo: replacement })
            .where(eq(chores.id, chore.id));
        }
      }
    }
    return { householdId, isAway };
  });
}

/**
 * IDs of members who can get new chores in a household (not away). For the
 * automatic rotation, which should skip away members.
 */
export function availableMemberIds(tx: UserTransaction, householdId: number) {
  return tx
    .select({ id: members.userId })
    .from(members)
    .where(and(eq(members.householdId, householdId), eq(members.isAway, false)))
    .then((rows) => rows.map((r) => r.id));
}

// ---------------------------------------------------------------------------
// Chores and rotations
// ---------------------------------------------------------------------------

/** Authorize a chore mutation against the household on the stored row. */
export async function requireChoreRole(
  tx: UserTransaction,
  userId: string,
  choreId: number,
  role: Role,
) {
  const [chore] = await tx
    .select({ householdId: chores.householdId })
    .from(chores)
    .where(eq(chores.id, choreId));
  if (!chore) throw new AccessError("NOT_FOUND", "Chore not found.");
  await requireRole(tx, userId, chore.householdId, role);
  return chore.householdId;
}

/** An admin updates a chore, including its rotation order. */
export function updateChore(
  userId: string,
  input: z.infer<typeof ChoreUpdate>,
) {
  const { choreId, ...changes } = input;
  return withHouseholdAccess(userId, async (tx) => {
    const householdId = await requireChoreRole(tx, userId, choreId, "admin");

    if (changes.rotationOrder) {
      const ids = await memberIds(tx, householdId);
      if (changes.rotationOrder.some((id) => !ids.has(id))) {
        throw new AccessError(
          "BAD_REQUEST",
          "Every person in a rotation must be a member of the household.",
        );
      }
      if (
        new Set(changes.rotationOrder).size !== changes.rotationOrder.length
      ) {
        throw new AccessError(
          "BAD_REQUEST",
          "Each person can only appear once in a rotation.",
        );
      }

      const [current] = await tx
        .select({ rotationOrder: chores.rotationOrder })
        .from(chores)
        .where(eq(chores.id, choreId))
        .for("no key update");
      if (!current) throw new AccessError("NOT_FOUND", "Chore not found.");

      const newRotation = changes.rotationOrder;
      const removed = current.rotationOrder.filter(
        (id) => !newRotation.includes(id),
      );
      if (removed.length > 0 && newRotation.length > 0) {
        const eligible = new Set(await availableMemberIds(tx, householdId));
        const replacement = newRotation.find((id) => eligible.has(id));
        if (replacement) {
          await tx
            .update(assignments)
            .set({ assignedTo: replacement })
            .where(
              and(
                eq(assignments.choreId, choreId),
                eq(assignments.completed, false),
                inArray(assignments.assignedTo, removed),
              ),
            );
        }
      }
    }
    if (Object.values(changes).every((v) => v === undefined)) {
      return { choreId };
    }

    await tx.update(chores).set(changes).where(eq(chores.id, choreId));
    return { choreId };
  });
}

// ---------------------------------------------------------------------------
// Assignments
// ---------------------------------------------------------------------------

/**
 * Members can mark their own assignments complete or not complete. Admins can
 * also complete anyone's assignment in their household and reassign it to
 * another member.
 */
export function updateAssignment(
  userId: string,
  input: z.infer<typeof AssignmentUpdate>,
) {
  return withHouseholdAccess(userId, async (tx) => {
    const assignment = await loadAssignment(tx, input.assignmentId);
    if (!assignment) {
      throw new AccessError("NOT_FOUND", "Assignment not found.");
    }
    const role = await requireRole(
      tx,
      userId,
      assignment.householdId,
      "member",
    );

    if (input.assignedTo !== undefined) {
      if (role !== "admin") {
        throw new AccessError(
          "FORBIDDEN",
          "Only household admins can reassign chores.",
        );
      }
      if (assignment.completed) {
        throw new AccessError(
          "BAD_REQUEST",
          "Completed chores can't be reassigned.",
        );
      }
      // Departures and role changes lock this row before changing the roster.
      const [household] = await tx
        .select({ id: households.id })
        .from(households)
        .where(eq(households.id, assignment.householdId))
        .for("share");
      if (!household) {
        throw new AccessError("FORBIDDEN", "You can't reassign this chore.");
      }
      const ids = await memberIds(tx, assignment.householdId);
      // null leaves the chore unassigned; anyone else must be a member.
      if (input.assignedTo !== null && !ids.has(input.assignedTo)) {
        throw new AccessError(
          "BAD_REQUEST",
          "Chores can only be assigned to household members.",
        );
      }
    }
    if (
      input.completed !== undefined &&
      role !== "admin" &&
      assignment.assignedTo !== userId
    ) {
      throw new AccessError(
        "FORBIDDEN",
        "You can only complete chores assigned to you.",
      );
    }

    const [updated] = await tx
      .update(assignments)
      .set({
        completed: input.completed,
        completedAt:
          input.completed === undefined
            ? undefined
            : input.completed
              ? new Date()
              : null,
        assignedTo: input.assignedTo,
      })
      .where(
        and(
          eq(assignments.id, assignment.id),
          input.assignedTo !== undefined
            ? eq(assignments.completed, false)
            : undefined,
        ),
      )
      .returning({ assignmentId: assignments.id });
    if (!updated) {
      throw new AccessError(
        "CONFLICT",
        "This assignment changed. Refresh and try again.",
      );
    }
    return updated;
  });
}

// ---------------------------------------------------------------------------
// Swap requests
// ---------------------------------------------------------------------------

/** Swap requests the user is part of (as requester or recipient). */
export function listSwapRequests(userId: string) {
  return withHouseholdAccess(userId, (tx) =>
    tx
      .select()
      .from(swaps)
      .where(or(eq(swaps.requesterId, userId), eq(swaps.recipientId, userId))),
  );
}

/**
 * A member offers one of their own open assignments in exchange for another
 * member's open assignment in the same household.
 */
export function requestSwap(
  userId: string,
  input: z.infer<typeof NewSwapRequest>,
) {
  return withHouseholdAccess(userId, async (tx) => {
    const found = await tx
      .select({
        id: assignments.id,
        householdId: chores.householdId,
        assignedTo: assignments.assignedTo,
        completed: assignments.completed,
      })
      .from(assignments)
      .innerJoin(chores, eq(chores.id, assignments.choreId))
      .where(
        inArray(assignments.id, [
          input.requesterAssignmentId,
          input.recipientAssignmentId,
        ]),
      );
    const mine = found.find((a) => a.id === input.requesterAssignmentId);
    const theirs = found.find((a) => a.id === input.recipientAssignmentId);
    if (!mine || !theirs) {
      throw new AccessError("NOT_FOUND", "Assignment not found.");
    }
    await requireRole(tx, userId, mine.householdId, "member");

    if (mine.assignedTo !== userId) {
      throw new AccessError(
        "FORBIDDEN",
        "You can only offer chores assigned to you.",
      );
    }
    if (theirs.householdId !== mine.householdId) {
      throw new AccessError(
        "BAD_REQUEST",
        "Both chores must be in the same household.",
      );
    }
    if (theirs.assignedTo === null) {
      throw new AccessError(
        "BAD_REQUEST",
        "That chore isn't assigned to anyone yet.",
      );
    }
    if (theirs.assignedTo === userId) {
      throw new AccessError(
        "BAD_REQUEST",
        "Pick a chore assigned to someone else.",
      );
    }
    if (mine.completed || theirs.completed) {
      throw new AccessError(
        "BAD_REQUEST",
        "Completed chores can't be swapped.",
      );
    }
    const [duplicate] = await tx
      .select({ id: swaps.id })
      .from(swaps)
      .where(
        and(
          eq(swaps.requesterAssignmentId, mine.id),
          eq(swaps.recipientAssignmentId, theirs.id),
          eq(swaps.status, "pending"),
        ),
      );
    if (duplicate) {
      throw new AccessError(
        "CONFLICT",
        "You already asked to swap these chores.",
      );
    }
    if (!(await roleIn(tx, theirs.assignedTo, mine.householdId))) {
      throw new AccessError(
        "BAD_REQUEST",
        "That chore's assignee is no longer in the household.",
      );
    }

    const [swap] = await tx
      .insert(swaps)
      .values({
        requesterAssignmentId: mine.id,
        recipientAssignmentId: theirs.id,
        requesterId: userId,
        recipientId: theirs.assignedTo,
      })
      .returning({ id: swaps.id });
    return { swapId: swap.id };
  });
}

/**
 * Only the recipient can accept or decline a pending swap. Accepting it
 * exchanges the two assignments (done by the `swap_requests_apply` trigger).
 */
export function respondToSwap(
  userId: string,
  input: z.infer<typeof SwapResponse>,
) {
  return withHouseholdAccess(userId, async (tx) => {
    const [swap] = await tx
      .select({ recipientId: swaps.recipientId, status: swaps.status })
      .from(swaps)
      .where(eq(swaps.id, input.swapId));
    if (!swap) throw new AccessError("NOT_FOUND", "Swap request not found.");
    if (swap.recipientId !== userId) {
      throw new AccessError(
        "FORBIDDEN",
        "Only the recipient can accept or decline a swap.",
      );
    }
    if (swap.status !== "pending") {
      throw new AccessError(
        "CONFLICT",
        "This swap request was already answered.",
      );
    }

    const [updated] = await tx
      .update(swaps)
      .set({ status: input.status })
      .where(and(eq(swaps.id, input.swapId), eq(swaps.status, "pending")))
      .returning({ id: swaps.id });
    if (!updated) {
      throw new AccessError("CONFLICT", "This swap request is no longer pending.");
    }
    return { swapId: input.swapId, status: input.status };
  });
}
