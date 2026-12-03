import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/server/db";
import {
  choreAssignmentsTable,
  choresTable,
  householdMembersTable,
  householdsTable,
  profilesTable,
  swapRequestsTable,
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
          timeZone: householdsTable.timeZone,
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
          completedAt: choreAssignmentsTable.completedAt,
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
        .where(
          and(
            eq(choresTable.householdId, householdId),
            or(
              eq(choresTable.status, "active"),
              eq(choreAssignmentsTable.completed, true),
            ),
          ),
        )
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

function parseHouseholdName(input: unknown) {
  const name = typeof input === "string" ? input.trim() : "";
  return name && name.length <= 100 && !name.includes("\0") ? name : null;
}

export async function createHousehold(userId: string, input: unknown) {
  const name = parseHouseholdName(input);
  if (!name) {
    return { error: "Enter a Household Name Between 1 and 100 Characters." };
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
    return { error: "Enter a Valid Household Invite Link or Code." };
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

  return result ?? { error: "This Household Invite Is Invalid." };
}

export function removeHouseholdMember(
  callerId: string,
  householdId: number,
  memberId: string,
) {
  return removeMembership(householdId, callerId, memberId, true);
}

export function leaveHousehold(userId: string, householdId: number) {
  return removeMembership(householdId, userId, userId, false);
}

type HouseholdTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function lockHouseholdAdminRoster(
  tx: HouseholdTransaction,
  householdId: number,
) {
  // Role changes and departures must read the roster under the same lock.
  const [household] = await tx
    .select({ id: householdsTable.id })
    .from(householdsTable)
    .where(eq(householdsTable.id, householdId))
    .for("no key update");

  if (!household) return null;

  const membershipScope = eq(householdMembersTable.householdId, householdId);
  const admins = await tx
    .select({ userId: householdMembersTable.userId })
    .from(householdMembersTable)
    .where(and(membershipScope, eq(householdMembersTable.role, "admin")));

  return { membershipScope, admins };
}

export function changeHouseholdMemberRole(
  callerId: string,
  householdId: number,
  memberId: string,
  role: "admin" | "member",
) {
  return db.transaction(
    async (tx) => {
      const roster = await lockHouseholdAdminRoster(tx, householdId);
      if (!roster?.admins.some(({ userId }) => userId === callerId))
        return "forbidden";

      const { membershipScope, admins } = roster;
      if (role === "member" && admins.length === 1 && callerId === memberId) {
        return "last-admin";
      }

      const [membership] = await tx
        .update(householdMembersTable)
        .set({ role })
        .where(and(membershipScope, eq(householdMembersTable.userId, memberId)))
        .returning({ userId: householdMembersTable.userId });

      return membership ? "updated" : "not-member";
    },
    { isolationLevel: "read committed" },
  );
}

function removeMembership(
  householdId: number,
  callerId: string,
  memberId: string,
  requiresAdmin: boolean,
) {
  return db.transaction(
    async (tx) => {
      const roster = await lockHouseholdAdminRoster(tx, householdId);
      if (!roster) return "forbidden";

      const { membershipScope, admins } = roster;
      const callerIsAdmin = admins.some(({ userId }) => userId === callerId);
      if (requiresAdmin && !callerIsAdmin) return "forbidden";
      if (callerIsAdmin && callerId === memberId && admins.length === 1) {
        return "last-admin";
      }

      const [memberToRemove] = await tx
        .select({ userId: householdMembersTable.userId })
        .from(householdMembersTable)
        .where(
          and(membershipScope, eq(householdMembersTable.userId, memberId)),
        );
      if (!memberToRemove) return "forbidden";

      // Materialize the affected IDs before clearing assignees. Reusing a
      // subquery after the update would no longer find these rows because its
      // assigned_to predicate would no longer match.
      const affectedAssignments = await tx
        .select({ id: choreAssignmentsTable.id })
        .from(choreAssignmentsTable)
        .innerJoin(
          choresTable,
          eq(choresTable.id, choreAssignmentsTable.choreId),
        )
        .where(
          and(
            eq(choresTable.householdId, householdId),
            eq(choreAssignmentsTable.assignedTo, memberId),
            eq(choreAssignmentsTable.completed, false),
          ),
        );
      const affectedAssignmentIds = affectedAssignments.map(({ id }) => id);

      if (affectedAssignmentIds.length > 0) {
        // Keep unfinished occurrences and their due dates, but make them
        // available for reassignment. Completed history is deliberately intact.
        await tx
          .update(choreAssignmentsTable)
          .set({ assignedTo: null })
          .where(
            and(
              inArray(choreAssignmentsTable.id, affectedAssignmentIds),
              // Completion can race with the ID capture above. Recheck the
              // state at update time so completed history keeps its assignee.
              eq(choreAssignmentsTable.completed, false),
            ),
          );

        // A swap cannot remain actionable after either offered assignment has
        // become unassigned. Use the captured IDs, not the changed assignment rows.
        await tx
          .update(swapRequestsTable)
          .set({ status: "declined" })
          .where(
            and(
              eq(swapRequestsTable.status, "pending"),
              or(
                inArray(
                  swapRequestsTable.requesterAssignmentId,
                  affectedAssignmentIds,
                ),
                inArray(
                  swapRequestsTable.recipientAssignmentId,
                  affectedAssignmentIds,
                ),
              ),
            ),
          );
      }

      // Rotation order is stored per chore. Remove only this household's
      // departing member, and clear lastAssignedTo if it points to them.
      await tx
        .update(choresTable)
        .set({
          rotationOrder: sql`array_remove(${choresTable.rotationOrder}, ${memberId})`,
          lastAssignedTo: sql`case when ${choresTable.lastAssignedTo} = ${memberId} or cardinality(array_remove(${choresTable.rotationOrder}, ${memberId})) = 0 then null else ${choresTable.lastAssignedTo} end`,
        })
        .where(eq(choresTable.householdId, householdId));

      const [membership] = await tx
        .delete(householdMembersTable)
        .where(and(membershipScope, eq(householdMembersTable.userId, memberId)))
        .returning({ userId: householdMembersTable.userId });

      return membership ? "removed" : "forbidden";
    },
    { isolationLevel: "read committed" },
  );
}

async function lockHouseholdForAdmin(
  tx: HouseholdTransaction,
  userId: string,
  householdId: number,
) {
  // Use the same household-first lock order as membership changes.
  const [household] = await tx
    .select({ name: householdsTable.name })
    .from(householdsTable)
    .where(eq(householdsTable.id, householdId))
    .for("update");

  if (!household) return undefined;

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

  return admin ? household : undefined;
}

export function renameHousehold(
  userId: string,
  householdId: number,
  input: unknown,
) {
  const name = parseHouseholdName(input);
  if (!name) return "invalid-name";

  return updateHouseholdForAdmin(userId, householdId, { name });
}

export function resetHouseholdInvite(userId: string, householdId: number) {
  return updateHouseholdForAdmin(userId, householdId, {
    inviteCode: randomBytes(16).toString("hex"),
  });
}

export function updateHouseholdTimeZone(
  userId: string,
  householdId: number,
  input: unknown,
) {
  if (typeof input !== "string") return "invalid-time-zone";
  const timeZone = input.trim();
  if (!timeZone || /^[+-]/.test(timeZone)) return "invalid-time-zone";

  try {
    // Use named IANA zones so daylight saving changes are applied automatically.
    new Intl.DateTimeFormat("en", { timeZone });
  } catch {
    return "invalid-time-zone";
  }

  return updateHouseholdForAdmin(userId, householdId, { timeZone });
}

function updateHouseholdForAdmin(
  userId: string,
  householdId: number,
  changes: { name: string } | { inviteCode: string } | { timeZone: string },
) {
  return db.transaction(
    async (tx) => {
      const household = await lockHouseholdForAdmin(tx, userId, householdId);
      if (!household) return "forbidden";

      await tx
        .update(householdsTable)
        .set(changes)
        .where(eq(householdsTable.id, householdId));

      return "updated";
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
      const household = await lockHouseholdForAdmin(tx, userId, householdId);
      if (!household) return "forbidden";
      if (household.name !== confirmation) return "name-mismatch";

      // Foreign keys cascade to household memberships, chores, assignments,
      // and swap requests in the same transaction.
      await tx
        .delete(householdsTable)
        .where(eq(householdsTable.id, householdId));
      return "deleted";
    },
    { isolationLevel: "read committed" },
  );
}
