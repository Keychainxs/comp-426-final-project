import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "./index";
import { listHouseholds } from "./households";
import {
  choreAssignmentsTable as assignments,
  choresTable as chores,
  householdMembersTable as members,
  householdsTable as households,
  profilesTable as profiles,
  swapRequestsTable as swaps,
} from "./schema";

/**
 * Load chores visible to this user across all households they currently
 * belong to. The left join keeps chores with no assignment visible as
 * "Unassigned". Each assignment remains a separate row, so recurring chores
 * can have overdue, upcoming, and completed occurrences at the same time.
 *
 * Only active chores contribute open work. Completed assignments remain
 * available as history even after a chore is paused or archived.
 */
export async function loadDashboard(userId: string) {
  const memberAssignmentIds = db
    .select({ id: assignments.id })
    .from(assignments)
    .innerJoin(chores, eq(chores.id, assignments.choreId))
    .innerJoin(members, eq(members.householdId, chores.householdId))
    .where(eq(members.userId, userId));

  const dueDate = sql<string | null>`
    coalesce(${assignments.dueDate}, ${chores.nextDueDate})
  `;

  const [householdRows, choreRows, swapRows] = await Promise.all([
    listHouseholds(userId),
    db
      .select({
        choreId: chores.id,
        assignmentId: assignments.id,
        name: chores.name,
        householdId: households.id,
        household: households.name,
        timeZone: households.timeZone,
        assignedTo: assignments.assignedTo,
        assignee: profiles.name,
        dueDate,
        completed: sql<boolean>`coalesce(${assignments.completed}, false)`,
        completedAt: assignments.completedAt,
      })
      .from(chores)
      .innerJoin(households, eq(households.id, chores.householdId))
      .innerJoin(members, eq(members.householdId, households.id))
      .leftJoin(assignments, eq(assignments.choreId, chores.id))
      .leftJoin(profiles, eq(profiles.id, assignments.assignedTo))
      .where(
        and(
          eq(members.userId, userId),
          or(eq(chores.status, "active"), eq(assignments.completed, true)),
        ),
      )
      .orderBy(
        sql`${dueDate} asc nulls last`,
        asc(chores.id),
        asc(assignments.id),
      ),
    db
      .select({ id: swaps.id })
      .from(swaps)
      .where(
        and(
          eq(swaps.status, "pending"),
          inArray(swaps.requesterAssignmentId, memberAssignmentIds),
          inArray(swaps.recipientAssignmentId, memberAssignmentIds),
          or(eq(swaps.requesterId, userId), eq(swaps.recipientId, userId)),
        ),
      ),
  ]);

  return {
    households: householdRows,
    chores: choreRows,
    pendingSwaps: swapRows.length,
  };
}

/**
 * A member can complete only their own open assignment while its chore is
 * active and the member still belongs to the household.
 */
export async function completeAssignment(userId: string, assignmentId: number) {
  const updated = await db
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
    .returning({ id: assignments.id });

  return updated.length > 0;
}
