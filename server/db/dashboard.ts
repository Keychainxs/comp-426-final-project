import { and, asc, eq, or } from "drizzle-orm";
import { db } from "./index";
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
  const [householdRows, choreRows, swapRows] = await Promise.all([
    db
      .select({ id: households.id, name: households.name })
      .from(members)
      .innerJoin(households, eq(households.id, members.householdId))
      .where(eq(members.userId, userId))
      .orderBy(asc(households.name), asc(households.id)),
    db
      .select({
        id: assignments.id,
        name: chores.name,
        householdId: households.id,
        household: households.name,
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
