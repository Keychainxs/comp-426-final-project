import { randomBytes } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/server/db";
import {
  choreAssignmentsTable,
  choresTable,
  householdMembersTable,
  householdsTable,
  profilesTable,
} from "@/server/db/schema";
import { inviteCodeFromInput } from "@/utils/household-invites";

export function listHouseholds(userId: string) {
  return db
    .select({
      id: householdsTable.id,
      name: householdsTable.name,
      role: householdMembersTable.role,
      inviteCode: sql<
        string | null
      >`case when ${householdMembersTable.role} = 'admin' then ${householdsTable.inviteCode} end`,
    })
    .from(householdMembersTable)
    .innerJoin(
      householdsTable,
      eq(householdsTable.id, householdMembersTable.householdId),
    )
    .where(eq(householdMembersTable.userId, userId))
    .orderBy(asc(householdsTable.name), asc(householdsTable.id));
}

export function loadHousehold(userId: string, householdId: number) {
  return db.transaction(
    async (tx) => {
      const [household] = await tx
        .select({
          name: householdsTable.name,
          role: householdMembersTable.role,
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

export async function createHousehold(userId: string, input: unknown) {
  const name = typeof input === "string" ? input.trim() : "";
  if (!name || name.length > 100 || name.includes("\0")) {
    return { error: "Enter a household name between 1 and 100 characters." };
  }

  return db.transaction(async (tx) => {
    const [household] = await tx
      .insert(householdsTable)
      .values({
        name,
        createdBy: userId,
        inviteCode: randomBytes(16).toString("hex"),
      })
      .returning({
        id: householdsTable.id,
        name: householdsTable.name,
        inviteCode: householdsTable.inviteCode,
      });

    const role = "admin";
    await tx
      .insert(householdMembersTable)
      .values({ householdId: household.id, userId, role });
    return { ...household, role };
  });
}

export async function joinHousehold(userId: string, input: unknown) {
  const inviteCode =
    typeof input === "string" ? inviteCodeFromInput(input) : "";
  if (!inviteCode || inviteCode.includes("\0")) {
    return { error: "Enter a valid household invite link or code." };
  }

  const result = await db.transaction(async (tx) => {
    const [household] = await tx
      .select({ id: householdsTable.id, name: householdsTable.name })
      .from(householdsTable)
      .where(eq(householdsTable.inviteCode, inviteCode))
      .for("key share");

    if (!household) return null;

    const inserted = await tx
      .insert(householdMembersTable)
      .values({ householdId: household.id, userId })
      .onConflictDoNothing({
        target: [
          householdMembersTable.householdId,
          householdMembersTable.userId,
        ],
      })
      .returning({ householdId: householdMembersTable.householdId });

    return { household, alreadyMember: inserted.length === 0 };
  });

  return result ?? { error: "This household invite is invalid." };
}

export function removeHouseholdMember(
  callerId: string,
  householdId: number,
  memberId: string,
) {
  return db.transaction(
    async (tx) => {
      // Serialize removals so concurrent requests check the latest admin roster.
      const [household] = await tx
        .select({ id: householdsTable.id })
        .from(householdsTable)
        .where(eq(householdsTable.id, householdId))
        .for("no key update");

      if (!household) return "forbidden";

      const membershipScope = eq(
        householdMembersTable.householdId,
        householdId,
      );
      const admins = await tx
        .select({ userId: householdMembersTable.userId })
        .from(householdMembersTable)
        .where(and(membershipScope, eq(householdMembersTable.role, "admin")));

      if (!admins.some(({ userId }) => userId === callerId)) return "forbidden";
      if (callerId === memberId && admins.length === 1) return "last-admin";

      await tx
        .delete(householdMembersTable)
        .where(
          and(membershipScope, eq(householdMembersTable.userId, memberId)),
        );

      return "removed";
    },
    { isolationLevel: "read committed" },
  );
}

export function deleteHousehold(
  userId: string,
  householdId: number,
  confirmation: string,
) {
  return db.transaction(
    async (tx) => {
      // Use the same household-first lock order as membership changes.
      const [household] = await tx
        .select({ name: householdsTable.name })
        .from(householdsTable)
        .where(eq(householdsTable.id, householdId))
        .for("update");

      if (!household) return "forbidden";

      const [admin] = await tx
        .select({ userId: householdMembersTable.userId })
        .from(householdMembersTable)
        .where(
          and(
            eq(householdMembersTable.householdId, householdId),
            eq(householdMembersTable.userId, userId),
            eq(householdMembersTable.role, "admin"),
          ),
        )
        .for("update");

      if (!admin) return "forbidden";
      if (household.name !== confirmation) return "name-mismatch";

      // Foreign keys cascade to household memberships, chores, assignments,
      // and swap requests in the same transaction.
      await tx.delete(householdsTable).where(eq(householdsTable.id, householdId));
      return "deleted";
    },
    { isolationLevel: "read committed" },
  );
}
