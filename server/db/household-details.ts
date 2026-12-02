import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/server/db";
import {
  choreAssignmentsTable,
  choresTable,
  householdMembersTable,
  householdsTable,
  profilesTable,
} from "@/server/db/schema";

export function loadHousehold(userId: string, householdId: number) {
  return db.transaction(
    async (tx) => {
      const [household] = await tx
        .select({
          name: householdsTable.name,
          inviteCode: sql<
            string | null
          >`case when ${householdMembersTable.role} = 'admin' then ${householdsTable.inviteCode} end`,
        })
        .from(householdMembersTable)
        .innerJoin(
          householdsTable,
          eq(householdsTable.id, householdMembersTable.householdId),
        )
        .where(
          and(
            eq(householdMembersTable.householdId, householdId),
            eq(householdMembersTable.userId, userId),
          ),
        );

      if (!household) return null;

      const members = await tx
        .select({
          id: profilesTable.id,
          name: profilesTable.name,
          role: householdMembersTable.role,
        })
        .from(householdMembersTable)
        .innerJoin(
          profilesTable,
          eq(profilesTable.id, householdMembersTable.userId),
        )
        .where(eq(householdMembersTable.householdId, householdId))
        .orderBy(asc(profilesTable.name), asc(profilesTable.id));

      const dueDate = sql<
        string | null
      >`coalesce(${choreAssignmentsTable.dueDate}, ${choresTable.nextDueDate})`;
      const chores = await tx
        .select({
          id: choresTable.id,
          name: choresTable.name,
          assignmentId: choreAssignmentsTable.id,
          assignee: profilesTable.name,
          dueDate,
          completed: choreAssignmentsTable.completed,
        })
        .from(choresTable)
        .leftJoin(
          choreAssignmentsTable,
          eq(choreAssignmentsTable.choreId, choresTable.id),
        )
        .leftJoin(
          profilesTable,
          eq(profilesTable.id, choreAssignmentsTable.assignedTo),
        )
        .where(eq(choresTable.householdId, householdId))
        .orderBy(
          asc(dueDate),
          asc(choresTable.id),
          asc(choreAssignmentsTable.id),
        );

      return { ...household, members, chores };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
