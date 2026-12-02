import { and, asc, eq, inArray, or } from "drizzle-orm";
import { db } from "./index";
import { listHouseholds } from "./households";
import {
  choreAssignmentsTable as assignments,
  choresTable as chores,
  householdMembersTable as members,
  householdsTable as households,
  swapRequestsTable as swaps,
} from "./schema";

function assignmentScope(userId: string) {
  return and(
    eq(assignments.assignedTo, userId),
    eq(chores.status, "active"),
    eq(members.userId, userId),
  );
}

export async function loadDashboard(userId: string) {
  const memberAssignmentIds = db
    .select({ id: assignments.id })
    .from(assignments)
    .innerJoin(chores, eq(chores.id, assignments.choreId))
    .innerJoin(members, eq(members.householdId, chores.householdId))
    .where(eq(members.userId, userId));

  const [householdRows, choreRows, swapRows] = await Promise.all([
    listHouseholds(userId),
    db
      .select({
        id: assignments.id,
        name: chores.name,
        householdId: households.id,
        household: households.name,
        timeZone: households.timeZone,
        dueDate: assignments.dueDate,
        completed: assignments.completed,
      })
      .from(assignments)
      .innerJoin(chores, eq(chores.id, assignments.choreId))
      .innerJoin(households, eq(households.id, chores.householdId))
      .innerJoin(members, eq(members.householdId, households.id))
      .where(assignmentScope(userId))
      .orderBy(asc(assignments.dueDate), asc(assignments.id)),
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

export async function completeAssignment(userId: string, assignmentId: number) {
  const updated = await db
    .update(assignments)
    .set({ completed: true })
    .from(chores)
    .innerJoin(members, eq(members.householdId, chores.householdId))
    .where(
      and(
        eq(assignments.id, assignmentId),
        eq(assignments.choreId, chores.id),
        assignmentScope(userId),
      ),
    )
    .returning({ id: assignments.id });

  return updated.length > 0;
}
