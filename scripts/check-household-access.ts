/**
 * Checks household access control end to end against the database in
 * `DATABASE_URL`:
 *
 * 1. Row Level Security, the way the Supabase Data API sees it: raw SQL run
 *    as the `anon` role (signed out) and as the `authenticated` role for each
 *    test user. Every statement here is rolled back.
 * 2. The server: the tRPC procedures and the `server/db` functions used by
 *    server actions and pages, called as each test user.
 *
 * Test users: a signed-out client, a nonmember, a regular member, a second
 * member, an admin, and the admin of a second household (used for "another
 * household by ID" attempts).
 *
 * It creates throwaway profiles and households with random IDs and deletes
 * them at the end. Run it after `npm run db:push`:
 *
 *   npm run check:access
 */

import { randomUUID } from "node:crypto";
import { createCaller } from "@/server/api/root";
import { asUser, client, db } from "@/server/db";
import { loadDashboard, completeAssignment } from "@/server/db/dashboard";
import {
  AccessError,
  availableMemberIds,
  listSwapRequests,
  requestSwap,
  respondToSwap,
  setAway,
  updateAssignment,
  updateChore,
} from "@/server/db/household-permissions";
import {
  createHousehold,
  joinHousehold,
  listHouseholds,
  loadHousehold,
  removeHouseholdMember,
} from "@/server/db/households";
import { runChoreScheduler, shiftByPeriod } from "@/server/db/scheduler";
import {
  choreAssignmentsTable,
  choresTable,
  householdMembersTable,
  householdsTable,
  profilesTable,
} from "@/server/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import type postgres from "postgres";

const users = {
  admin: randomUUID(),
  member: randomUUID(),
  member2: randomUUID(),
  outsider: randomUUID(),
  otherAdmin: randomUUID(),
};
type Who = keyof typeof users | "anon";

let failures = 0;
function check(label: string, pass: boolean, detail = "") {
  if (!pass) failures++;
  console.log(
    `${pass ? "PASS" : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`,
  );
}

// ---------------------------------------------------------------------------
// Raw SQL as a Data API role, always rolled back
// ---------------------------------------------------------------------------

type Outcome = { ok: true; count: number } | { ok: false; error: string };
const ROLLBACK = new Error("rollback");

async function as(
  who: Who,
  query: (tx: postgres.TransactionSql) => Promise<{ count: number }>,
): Promise<Outcome> {
  let count = 0;
  try {
    await client.begin(async (tx) => {
      const claims =
        who === "anon"
          ? { role: "anon" }
          : { sub: users[who], role: "authenticated" };
      await tx`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`;
      await tx.unsafe(
        `set local role ${who === "anon" ? "anon" : "authenticated"}`,
      );
      count = (await query(tx)).count;
      throw ROLLBACK;
    });
  } catch (error) {
    if (error === ROLLBACK) return { ok: true, count };
    return { ok: false, error: (error as Error).message };
  }
  return { ok: true, count };
}

const describe = (o: Outcome) => (o.ok ? `${o.count} row(s)` : o.error);
const allows = (label: string, o: Outcome, rows = 1) =>
  check(label, o.ok && o.count === rows, describe(o));
/** Blocked means an error, or a statement that touched no rows. */
const blocks = (label: string, o: Outcome) =>
  check(label, !o.ok || o.count === 0, describe(o));

// ---------------------------------------------------------------------------
// Server functions
// ---------------------------------------------------------------------------

async function rejects(
  label: string,
  promise: Promise<unknown>,
  code?: string,
) {
  try {
    await promise;
    check(label, false, "was allowed");
  } catch (error) {
    const actual =
      error instanceof AccessError
        ? error.code
        : ((error as { code?: string }).code ?? (error as Error).message);
    check(label, code === undefined || actual === code, String(actual));
  }
}

async function succeeds(label: string, promise: Promise<unknown>) {
  try {
    await promise;
    check(label, true);
  } catch (error) {
    check(label, false, (error as Error).message);
  }
}

// ---------------------------------------------------------------------------

async function seed() {
  await db.insert(profilesTable).values(
    Object.entries(users).map(([name, id]) => ({
      id,
      name: `rls-check ${name}`,
      handle: `rls-check-${name}`,
    })),
  );
  const homeInvite = randomUUID();
  const [home, other] = await db
    .insert(householdsTable)
    .values([
      {
        name: "rls-check home",
        createdBy: users.admin,
        inviteCode: homeInvite,
      },
      {
        name: "rls-check other",
        createdBy: users.otherAdmin,
        inviteCode: randomUUID(),
      },
    ])
    .returning({ id: householdsTable.id });
  await db.insert(householdMembersTable).values([
    { householdId: home.id, userId: users.admin, role: "admin" },
    { householdId: home.id, userId: users.member },
    { householdId: home.id, userId: users.member2 },
    { householdId: other.id, userId: users.otherAdmin, role: "admin" },
  ]);
  const [homeChore, otherChore] = await db
    .insert(choresTable)
    .values([
      { householdId: home.id, name: "Dishes", description: "" },
      { householdId: other.id, name: "Trash", description: "" },
    ])
    .returning({ id: choresTable.id });
  const dueDate = "2030-01-01";
  const [aAdmin, aMember, aMember2, aOther] = await db
    .insert(choreAssignmentsTable)
    .values([
      { choreId: homeChore.id, assignedTo: users.admin, dueDate },
      { choreId: homeChore.id, assignedTo: users.member, dueDate },
      { choreId: homeChore.id, assignedTo: users.member2, dueDate },
      { choreId: otherChore.id, assignedTo: users.otherAdmin, dueDate },
    ])
    .returning({ id: choreAssignmentsTable.id });
  return {
    homeInvite,
    home: home.id,
    other: other.id,
    homeChore: homeChore.id,
    otherChore: otherChore.id,
    aAdmin: aAdmin.id,
    aMember: aMember.id,
    aMember2: aMember2.id,
    aOther: aOther.id,
  };
}

async function main() {
  const ids = await seed();
  const { home, other, homeChore, otherChore } = ids;
  const { aAdmin, aMember, aMember2, aOther } = ids;
  const tables = [
    "profiles",
    "households",
    "household_members",
    "chores",
    "chore_assignments",
    "swap_requests",
  ];

  console.log("\n== Data API (RLS): signed out ==");
  for (const table of tables) {
    blocks(
      `anon cannot read ${table}`,
      await as("anon", (tx) => tx.unsafe(`select * from public.${table}`)),
    );
  }
  blocks(
    "anon cannot rename a household",
    await as(
      "anon",
      (tx) => tx`update public.households set name = 'x' where id = ${home}`,
    ),
  );
  blocks(
    "anon cannot add a membership",
    await as(
      "anon",
      (tx) =>
        tx`insert into public.household_members (household_id, user_id) values (${home}, ${users.outsider})`,
    ),
  );

  console.log("\n== Data API (RLS): nonmember ==");
  blocks(
    "nonmember cannot read the household",
    await as(
      "outsider",
      (tx) => tx`select * from public.households where id = ${home}`,
    ),
  );
  blocks(
    "nonmember cannot read its members",
    await as(
      "outsider",
      (tx) =>
        tx`select * from public.household_members where household_id = ${home}`,
    ),
  );
  blocks(
    "nonmember cannot read its chores",
    await as(
      "outsider",
      (tx) => tx`select * from public.chores where household_id = ${home}`,
    ),
  );
  blocks(
    "nonmember cannot read its assignments",
    await as(
      "outsider",
      (tx) => tx`select * from public.chore_assignments where id = ${aMember}`,
    ),
  );
  for (const who of ["outsider", "otherAdmin", "member", "admin"] as const) {
    const expected = who === "member" || who === "admin" ? 1 : 0;
    const result = await as(
      who,
      (tx) => tx`select 1 where public.assignment_household(${aMember}) = ${home}`,
    );
    check(
      `assignment lookup returns only a household visible to ${who}`,
      result.ok && result.count === expected,
    );
  }
  blocks(
    "nonmember cannot read housemates' profiles",
    await as(
      "outsider",
      (tx) => tx`select * from public.profiles where id = ${users.member}`,
    ),
  );
  allows(
    "nonmember can read own profile",
    await as(
      "outsider",
      (tx) => tx`select * from public.profiles where id = ${users.outsider}`,
    ),
  );
  blocks(
    "nonmember cannot add themselves as a member",
    await as(
      "outsider",
      (tx) =>
        tx`insert into public.household_members (household_id, user_id) values (${home}, ${users.outsider})`,
    ),
  );
  blocks(
    "nonmember cannot create a household directly",
    await as(
      "outsider",
      (tx) =>
        tx`insert into public.households (name, invite_code, created_by) values ('x', ${randomUUID()}, ${users.outsider})`,
    ),
  );
  blocks(
    "nonmember cannot complete an assignment",
    await as(
      "outsider",
      (tx) =>
        tx`update public.chore_assignments set completed = true where id = ${aMember}`,
    ),
  );

  console.log("\n== Data API (RLS): regular member ==");
  allows(
    "member can read the household",
    await as(
      "member",
      (tx) => tx`select * from public.households where id = ${home}`,
    ),
  );
  allows(
    "member can read the member list",
    await as(
      "member",
      (tx) =>
        tx`select * from public.household_members where household_id = ${home}`,
    ),
    3,
  );
  allows(
    "member can read the chores",
    await as(
      "member",
      (tx) => tx`select * from public.chores where household_id = ${home}`,
    ),
  );
  allows(
    "member can read the assignments",
    await as(
      "member",
      (tx) =>
        tx`select * from public.chore_assignments where chore_id = ${homeChore}`,
    ),
    3,
  );
  allows(
    "member can read housemates' profiles only",
    await as(
      "member",
      (tx) => tx`select * from public.profiles where name like 'rls-check %'`,
    ),
    3,
  );
  blocks(
    "member cannot read another household by ID",
    await as(
      "member",
      (tx) => tx`select * from public.households where id = ${other}`,
    ),
  );
  blocks(
    "member cannot read another household's chores",
    await as(
      "member",
      (tx) => tx`select * from public.chores where id = ${otherChore}`,
    ),
  );
  allows(
    "member can set own away status",
    await as(
      "member",
      (tx) =>
        tx`update public.household_members set is_away = true where household_id = ${home} and user_id = ${users.member}`,
    ),
  );
  blocks(
    "member cannot set someone else's away status",
    await as(
      "member",
      (tx) =>
        tx`update public.household_members set is_away = true where household_id = ${home} and user_id = ${users.member2}`,
    ),
  );
  blocks(
    "member cannot make themselves admin",
    await as(
      "member",
      (tx) =>
        tx`update public.household_members set role = 'admin' where household_id = ${home} and user_id = ${users.member}`,
    ),
  );
  allows(
    "member can complete own assignment",
    await as(
      "member",
      (tx) =>
        tx`update public.chore_assignments set completed = true where id = ${aMember}`,
    ),
  );
  blocks(
    "member cannot complete someone else's assignment",
    await as(
      "member",
      (tx) =>
        tx`update public.chore_assignments set completed = true where id = ${aMember2}`,
    ),
  );
  blocks(
    "member cannot reassign own assignment",
    await as(
      "member",
      (tx) =>
        tx`update public.chore_assignments set assigned_to = ${users.member2} where id = ${aMember}`,
    ),
  );
  blocks(
    "member cannot reschedule own assignment",
    await as(
      "member",
      (tx) =>
        tx`update public.chore_assignments set due_date = '2031-01-01' where id = ${aMember}`,
    ),
  );
  blocks(
    "member cannot remove a member",
    await as(
      "member",
      (tx) =>
        tx`delete from public.household_members where household_id = ${home} and user_id = ${users.member2}`,
    ),
  );
  blocks(
    "member cannot configure a rotation",
    await as(
      "member",
      (tx) =>
        tx`update public.chores set rotation_order = ${[users.member]} where id = ${homeChore}`,
    ),
  );
  blocks(
    "member cannot create a chore",
    await as(
      "member",
      (tx) =>
        tx`insert into public.chores (household_id, name, description) values (${home}, 'x', '')`,
    ),
  );
  blocks("member cannot edit a chore", await as("member", (tx) =>
    tx`update public.chores set name = 'Edited' where id = ${homeChore}`));
  blocks("member cannot pause or archive a chore", await as("member", (tx) =>
    tx`update public.chores set status = 'archived' where id = ${homeChore}`));
  allows("admin can edit and pause a chore", await as("admin", (tx) =>
    tx`update public.chores set name = 'Edited', status = 'paused' where id = ${homeChore}`));
  blocks("member cannot delete a chore", await as("member", (tx) =>
    tx`delete from public.chores where id = ${homeChore}`));
  blocks("admin cannot set a rotation with a nonmember", await as("admin", (tx) =>
    tx`insert into public.chores (household_id, name, description, rotation_order)
       values (${home}, 'x', '', ${[users.outsider]})`));
  blocks("admin cannot choose a chore ID", await as("admin", (tx) =>
    tx`insert into public.chores (id, household_id, name, description) values (-1, ${home}, 'x', '')`));
  blocks("member cannot change the scheduling cursor", await as("member", (tx) =>
    tx`update public.chores set last_assigned_to = ${users.member} where id = ${homeChore}`));
  blocks("member cannot move a chore between households", await as("member", (tx) =>
    tx`update public.chores set household_id = ${other} where id = ${homeChore}`));
  blocks(
    "member cannot create an assignment",
    await as(
      "member",
      (tx) =>
        tx`insert into public.chore_assignments (chore_id, assigned_to, due_date) values (${homeChore}, ${users.member}, '2030-01-01')`,
    ),
  );
  allows(
    "member can request a swap for own assignment",
    await as(
      "member",
      (tx) =>
        tx`insert into public.swap_requests (requester_assignment_id, recipient_assignment_id, requester_id, recipient_id) values (${aMember}, ${aMember2}, ${users.member}, ${users.member2})`,
    ),
  );
  blocks(
    "member cannot offer someone else's assignment",
    await as(
      "member",
      (tx) =>
        tx`insert into public.swap_requests (requester_assignment_id, recipient_assignment_id, requester_id, recipient_id) values (${aMember2}, ${aAdmin}, ${users.member}, ${users.admin})`,
    ),
  );
  blocks(
    "member cannot request a swap as someone else",
    await as(
      "member",
      (tx) =>
        tx`insert into public.swap_requests (requester_assignment_id, recipient_assignment_id, requester_id, recipient_id) values (${aMember2}, ${aMember}, ${users.member2}, ${users.member})`,
    ),
  );
  blocks(
    "member cannot swap across households",
    await as(
      "member",
      (tx) =>
        tx`insert into public.swap_requests (requester_assignment_id, recipient_assignment_id, requester_id, recipient_id) values (${aMember}, ${aOther}, ${users.member}, ${users.otherAdmin})`,
    ),
  );
  blocks(
    "member cannot create an already-accepted swap",
    await as(
      "member",
      (tx) =>
        tx`insert into public.swap_requests (requester_assignment_id, recipient_assignment_id, requester_id, recipient_id, status) values (${aMember}, ${aMember2}, ${users.member}, ${users.member2}, 'accepted')`,
    ),
  );

  console.log("\n== Data API (RLS): admin ==");
  allows(
    "admin can remove a member",
    await as(
      "admin",
      (tx) =>
        tx`delete from public.household_members where household_id = ${home} and user_id = ${users.member2}`,
    ),
  );
  blocks(
    "admin cannot remove themselves",
    await as(
      "admin",
      (tx) =>
        tx`delete from public.household_members where household_id = ${home} and user_id = ${users.admin}`,
    ),
  );
  allows(
    "admin can configure a rotation",
    await as(
      "admin",
      (tx) =>
        tx`update public.chores set rotation_order = ${[users.member, users.admin]} where id = ${homeChore}`,
    ),
  );
  blocks(
    "admin cannot put a nonmember in a rotation",
    await as(
      "admin",
      (tx) =>
        tx`update public.chores set rotation_order = ${[users.outsider]} where id = ${homeChore}`,
    ),
  );
  blocks(
    "admin cannot put someone in a rotation twice",
    await as(
      "admin",
      (tx) =>
        tx`update public.chores set rotation_order = ${[users.member, users.member]} where id = ${homeChore}`,
    ),
  );
  allows(
    "admin can override an assignment",
    await as(
      "admin",
      (tx) =>
        tx`update public.chore_assignments set assigned_to = ${users.member2} where id = ${aMember}`,
    ),
  );
  blocks(
    "admin cannot assign to a nonmember",
    await as(
      "admin",
      (tx) =>
        tx`update public.chore_assignments set assigned_to = ${users.outsider} where id = ${aMember}`,
    ),
  );
  allows(
    "admin can create a chore",
    await as(
      "admin",
      (tx) =>
        tx`insert into public.chores (household_id, name, description) values (${home}, 'x', '')`,
    ),
  );
  blocks(
    "admin cannot read another household by ID",
    await as(
      "admin",
      (tx) => tx`select * from public.households where id = ${other}`,
    ),
  );
  blocks(
    "admin cannot configure another household's rotation",
    await as(
      "admin",
      (tx) =>
        tx`update public.chores set rotation_order = '{}' where id = ${otherChore}`,
    ),
  );
  blocks(
    "admin cannot remove another household's member",
    await as(
      "admin",
      (tx) =>
        tx`delete from public.household_members where household_id = ${other} and user_id = ${users.otherAdmin}`,
    ),
  );
  blocks(
    "admin cannot override another household's assignment",
    await as(
      "admin",
      (tx) =>
        tx`update public.chore_assignments set assigned_to = ${users.admin} where id = ${aOther}`,
    ),
  );

  console.log("\n== Server: signed out ==");
  const signedOut = createCaller({ subject: null });
  await rejects(
    "tRPC setAway rejects a signed-out caller",
    signedOut.households.setAway({ householdId: home, isAway: true }),
    "UNAUTHORIZED",
  );
  await rejects(
    "tRPC listSwapRequests rejects a signed-out caller",
    signedOut.households.listSwapRequests(),
    "UNAUTHORIZED",
  );
  await rejects(
    "tRPC respondToSwap rejects a signed-out caller",
    signedOut.households.respondToSwap({ swapId: 1, status: "accepted" }),
    "UNAUTHORIZED",
  );

  console.log("\n== Server: nonmember ==");
  check(
    "loadHousehold hides the household from a nonmember",
    (await loadHousehold(users.outsider, home)) === null,
  );
  check(
    "listHouseholds shows a nonmember nothing",
    (await listHouseholds(users.outsider)).length === 0,
  );
  check(
    "loadDashboard shows a nonmember nothing",
    (await loadDashboard(users.outsider)).chores.length === 0,
  );
  check(
    "completeAssignment refuses a nonmember",
    !(await completeAssignment(users.outsider, aMember)),
  );
  await rejects(
    "setAway refuses a nonmember",
    setAway(users.outsider, home, true),
    "NOT_FOUND",
  );
  check(
    "member removal refuses a nonmember",
    (await removeHouseholdMember(users.outsider, home, users.member)) ===
      "forbidden",
  );
  await rejects(
    "updateChore refuses a nonmember",
    updateChore(users.outsider, { choreId: homeChore, rotationOrder: [] }),
    "NOT_FOUND",
  );
  await rejects(
    "updateAssignment refuses a nonmember",
    updateAssignment(users.outsider, {
      assignmentId: aMember,
      completed: true,
    }),
    "NOT_FOUND",
  );
  await rejects(
    "requestSwap refuses a nonmember",
    requestSwap(users.outsider, {
      requesterAssignmentId: aMember,
      recipientAssignmentId: aMember2,
    }),
    "NOT_FOUND",
  );

  console.log("\n== Server: regular member ==");
  const memberHome = await loadHousehold(users.member, home);
  check(
    "loadHousehold shows the member list",
    memberHome?.members.length === 3,
  );
  check(
    "loadHousehold hides another household by ID",
    (await loadHousehold(users.member, other)) === null,
  );
  check(
    "loadHousehold hides a nonexistent household by ID",
    (await loadHousehold(users.admin, 2_147_483_647)) === null,
  );
  check(
    "listHouseholds lists only own households",
    (await listHouseholds(users.member)).length === 1,
  );
  await succeeds(
    "setAway updates own away status",
    setAway(users.member, home, true),
  );
  check(
    "the member list shows the member as away",
    (await loadHousehold(users.admin, home))?.members.find(
      (m) => m.id === users.member,
    )?.isAway === true,
  );
  check(
    "being away clears unfinished assignments when the rotation is empty",
    (
      await db
        .select({ to: choreAssignmentsTable.assignedTo })
        .from(choreAssignmentsTable)
        .where(inArray(choreAssignmentsTable.id, [aMember]))
    )[0]?.to === null,
  );
  check(
    "the admin household view includes the unassigned occurrence",
    (await loadHousehold(users.admin, home))?.chores.some(
      (chore) =>
        chore.assignmentId === aMember &&
        chore.assigneeId === null &&
        chore.completed === false,
    ) === true,
  );
  check(
    "the rotation helper skips the away member",
    !(await asUser(users.admin, (tx) => availableMemberIds(tx, home))).includes(
      users.member,
    ),
  );
  await db
    .insert(householdMembersTable)
    .values({ householdId: other, userId: users.member });
  check(
    "away status is per household",
    (await loadHousehold(users.member, other))?.members.find(
      (m) => m.id === users.member,
    )?.isAway === false,
  );
  await db
    .delete(householdMembersTable)
    .where(
      and(
        eq(householdMembersTable.householdId, other),
        eq(householdMembersTable.userId, users.member),
      ),
    );
  await succeeds(
    "setAway marks the member back",
    setAway(users.member, home, false),
  );
  check(
    "the member list shows the member as back",
    (await loadHousehold(users.admin, home))?.members.find(
      (m) => m.id === users.member,
    )?.isAway === false,
  );
  check(
    "returning restores the unfinished chore that had no backup",
    (await loadHousehold(users.admin, home))?.chores.find(
      (chore) => chore.assignmentId === aMember,
    )?.assigneeId === users.member,
  );
  await rejects(
    "setAway refuses another household by ID",
    setAway(users.member, other, true),
    "NOT_FOUND",
  );
  check(
    "completeAssignment refuses someone else's chore",
    !(await completeAssignment(users.member, aMember2)),
  );
  await rejects(
    "updateAssignment refuses completing someone else's chore",
    updateAssignment(users.member, { assignmentId: aMember2, completed: true }),
    "FORBIDDEN",
  );
  await rejects(
    "updateAssignment refuses a member override",
    updateAssignment(users.member, {
      assignmentId: aMember,
      assignedTo: users.member2,
    }),
    "FORBIDDEN",
  );
  check(
    "member removal refuses a regular member",
    (await removeHouseholdMember(users.member, home, users.member2)) ===
      "forbidden",
  );
  await rejects(
    "updateChore refuses a member",
    updateChore(users.member, {
      choreId: homeChore,
      rotationOrder: [users.member],
    }),
    "FORBIDDEN",
  );
  await rejects(
    "requestSwap refuses offering someone else's chore",
    requestSwap(users.member, {
      requesterAssignmentId: aMember2,
      recipientAssignmentId: aAdmin,
    }),
    "FORBIDDEN",
  );
  await rejects(
    "requestSwap refuses another household's chore",
    requestSwap(users.member, {
      requesterAssignmentId: aMember,
      recipientAssignmentId: aOther,
    }),
    "NOT_FOUND",
  );

  const swap = await requestSwap(users.member, {
    requesterAssignmentId: aMember,
    recipientAssignmentId: aMember2,
  });
  check(
    "requestSwap creates a swap for own chore",
    typeof swap.swapId === "number",
  );
  await rejects(
    "requestSwap refuses a duplicate pending request",
    requestSwap(users.member, {
      requesterAssignmentId: aMember,
      recipientAssignmentId: aMember2,
    }),
    "CONFLICT",
  );
  const ofMember = await requestSwap(users.member2, {
    requesterAssignmentId: aMember2,
    recipientAssignmentId: aAdmin,
  });

  console.log("\n== Swap visibility and responses ==");
  check(
    "requester sees the swap",
    (await listSwapRequests(users.member)).some((s) => s.id === swap.swapId),
  );
  check(
    "recipient sees the swap",
    (await listSwapRequests(users.member2)).some((s) => s.id === swap.swapId),
  );
  check(
    "admin of the household does not see it",
    !(await listSwapRequests(users.admin)).some((s) => s.id === swap.swapId),
  );
  check(
    "nonmember does not see it",
    (await listSwapRequests(users.outsider)).length === 0,
  );
  check(
    "household page shows the swap to the requester",
    (await loadHousehold(users.member, home))?.swaps.some(
      (s) => s.id === swap.swapId && s.offeredChore === "Dishes",
    ) === true,
  );
  check(
    "household page shows the swap to the recipient",
    (await loadHousehold(users.member2, home))?.swaps.some(
      (s) => s.id === swap.swapId,
    ) === true,
  );
  check(
    "household page hides the swap from the admin",
    (await loadHousehold(users.admin, home))?.swaps.some(
      (s) => s.id === swap.swapId,
    ) === false,
  );
  check(
    "only the recipient dashboard lists the incoming swap",
    (await loadDashboard(users.member2)).incomingSwaps.some(
      (s) => s.id === swap.swapId && s.householdId === home && s.offeredChore === "Dishes",
    ) &&
      !(await loadDashboard(users.member)).incomingSwaps.some((s) => s.id === swap.swapId) &&
      !(await loadDashboard(users.admin)).incomingSwaps.some((s) => s.id === swap.swapId),
  );
  blocks(
    "Data API: admin cannot read the swap",
    await as(
      "admin",
      (tx) => tx`select * from public.swap_requests where id = ${swap.swapId}`,
    ),
  );
  blocks(
    "Data API: requester cannot accept own swap",
    await as(
      "member",
      (tx) =>
        tx`update public.swap_requests set status = 'accepted' where id = ${swap.swapId}`,
    ),
  );
  blocks(
    "Data API: recipient cannot retarget the swap",
    await as(
      "member2",
      (tx) =>
        tx`update public.swap_requests set recipient_id = ${users.admin} where id = ${swap.swapId}`,
    ),
  );
  await rejects(
    "respondToSwap refuses the requester",
    respondToSwap(users.member, { swapId: swap.swapId, status: "accepted" }),
    "FORBIDDEN",
  );
  await rejects(
    "respondToSwap refuses a housemate",
    respondToSwap(users.admin, { swapId: swap.swapId, status: "declined" }),
    "NOT_FOUND",
  );
  await rejects(
    "respondToSwap refuses a nonmember",
    respondToSwap(users.outsider, { swapId: swap.swapId, status: "declined" }),
    "NOT_FOUND",
  );
  await succeeds(
    "respondToSwap lets the recipient accept",
    respondToSwap(users.member2, { swapId: swap.swapId, status: "accepted" }),
  );

  check(
    "answered requests disappear from the recipient dashboard",
    !(await loadDashboard(users.member2)).incomingSwaps.some((s) => s.id === swap.swapId),
  );

  const after = await db
    .select({
      id: choreAssignmentsTable.id,
      to: choreAssignmentsTable.assignedTo,
    })
    .from(choreAssignmentsTable)
    .where(inArray(choreAssignmentsTable.id, [aMember, aMember2]));
  const owner = (id: number) => after.find((a) => a.id === id)?.to;
  check(
    "accepting exchanged the two assignments",
    owner(aMember) === users.member2 && owner(aMember2) === users.member,
  );
  const [senderDashboard, recipientDashboard] = await Promise.all([
    loadDashboard(users.member),
    loadDashboard(users.member2),
  ]);
  check(
    "both dashboards show their new assignment after acceptance",
    senderDashboard.chores.some(({ assignmentId }) => assignmentId === aMember2) &&
      !senderDashboard.chores.some(({ assignmentId }) => assignmentId === aMember) &&
      recipientDashboard.chores.some(({ assignmentId }) => assignmentId === aMember) &&
      !recipientDashboard.chores.some(({ assignmentId }) => assignmentId === aMember2),
  );
  const stale = (await listSwapRequests(users.member2)).find(
    (s) => s.id === ofMember.swapId,
  );
  check(
    "the now-stale overlapping swap was declined",
    stale?.status === "declined",
  );
  await rejects(
    "an answered swap can't be answered again",
    respondToSwap(users.member2, { swapId: swap.swapId, status: "declined" }),
    "CONFLICT",
  );

  const declined = await requestSwap(users.member2, {
    requesterAssignmentId: aMember,
    recipientAssignmentId: aMember2,
  });
  await succeeds(
    "respondToSwap lets the recipient decline",
    respondToSwap(users.member, { swapId: declined.swapId, status: "declined" }),
  );
  const afterDecline = await db
    .select({ id: choreAssignmentsTable.id, to: choreAssignmentsTable.assignedTo })
    .from(choreAssignmentsTable)
    .where(inArray(choreAssignmentsTable.id, [aMember, aMember2]));
  check(
    "declining leaves both owners in place and clears the incoming request",
    afterDecline.length === 2 &&
      afterDecline.every(({ id, to }) => to === owner(id)) &&
      !(await loadDashboard(users.member)).incomingSwaps.some((s) => s.id === declined.swapId),
  );

  console.log("\n== Server: admin ==");
  await succeeds(
    "updateChore lets an admin set a rotation",
    updateChore(users.admin, {
      choreId: homeChore,
      rotationOrder: [users.admin, users.member],
    }),
  );
  check(
    "the saved rotation order persists",
    JSON.stringify(
      (await loadHousehold(users.admin, home))?.choreDefinitions.find(
        (r) => r.id === homeChore,
      )?.rotationOrder,
    ) === JSON.stringify([users.admin, users.member]),
  );
  await rejects(
    "updateChore refuses duplicates in a rotation",
    updateChore(users.admin, {
      choreId: homeChore,
      rotationOrder: [users.member, users.admin, users.member],
    }),
    "BAD_REQUEST",
  );
  check(
    "the page knows a regular member is not an admin",
    (await loadHousehold(users.member, home))?.role === "member",
  );
  await rejects(
    "updateChore refuses a nonmember in the rotation",
    updateChore(users.admin, {
      choreId: homeChore,
      rotationOrder: [users.outsider],
    }),
    "BAD_REQUEST",
  );
  await succeeds(
    "updateAssignment lets an admin override",
    updateAssignment(users.admin, {
      assignmentId: aMember,
      assignedTo: users.admin,
    }),
  );
  await db
    .update(choreAssignmentsTable)
    .set({ completed: true })
    .where(eq(choreAssignmentsTable.id, aAdmin));
  await rejects(
    "updateAssignment refuses reassigning a completed chore",
    updateAssignment(users.admin, {
      assignmentId: aAdmin,
      assignedTo: users.member,
    }),
    "BAD_REQUEST",
  );
  await rejects(
    "updateAssignment refuses assigning to a nonmember",
    updateAssignment(users.admin, {
      assignmentId: aMember,
      assignedTo: users.outsider,
    }),
    "BAD_REQUEST",
  );
  await rejects(
    "updateChore refuses another household by ID",
    updateChore(users.admin, { choreId: otherChore, rotationOrder: [] }),
    "NOT_FOUND",
  );
  await rejects(
    "updateAssignment refuses another household by ID",
    updateAssignment(users.admin, {
      assignmentId: aOther,
      assignedTo: users.admin,
    }),
    "NOT_FOUND",
  );
  check(
    "member removal refuses another household by ID",
    (await removeHouseholdMember(users.admin, other, users.otherAdmin)) ===
      "forbidden",
  );
  check(
    "the last admin can't remove themselves",
    (await removeHouseholdMember(users.admin, home, users.admin)) ===
      "last-admin",
  );
  check(
    "member removal lets an admin remove a member",
    (await removeHouseholdMember(users.admin, home, users.member2)) !==
      "forbidden",
  );
  check(
    "a removed member loses access",
    (await loadHousehold(users.member2, home)) === null,
  );
  check(
    "a removed member loses access to their historical swap",
    !(await listSwapRequests(users.member2)).some((row) => row.id === swap.swapId),
  );

  console.log("\n== Create and join flows ==");
  const created = await createHousehold(users.outsider, "rls-check created");
  const createdId = "id" in created ? created.id : -1;
  check(
    "createHousehold makes the creator an admin",
    "role" in created && created.role === "admin",
  );
  check(
    "the creator can open the new household",
    (await loadHousehold(users.outsider, createdId))?.inviteCode !== null,
  );
  check(
    "other users can't see the new household",
    (await loadHousehold(users.member, createdId)) === null,
  );
  check(
    "joinHousehold rejects a wrong code",
    "error" in (await joinHousehold(users.outsider, randomUUID())),
  );
  check(
    "no access before joining",
    (await loadHousehold(users.outsider, home)) === null,
  );
  const joined = await joinHousehold(users.outsider, ids.homeInvite);
  check(
    "joinHousehold accepts the invite code",
    "household" in joined && joined.household.id === home,
  );
  const joinedView = await loadHousehold(users.outsider, home);
  check(
    "access after joining, as a regular member",
    joinedView !== null && joinedView.inviteCode === null,
  );
  check(
    "a new member still can't remove members",
    (await removeHouseholdMember(users.outsider, home, users.member)) ===
      "forbidden",
  );

  await checkScheduler(home);
}

/**
 * The scheduler, on chores created just for this test (it never touches other
 * chores). By now the home household has: admin, member, outsider (joined),
 * and member2 was removed.
 */
async function checkScheduler(home: number) {
  console.log("\n== Automatic assignment ==");
  const today = "2030-03-10";
  const rotation = [users.admin, users.member2, users.member, users.outsider];

  async function chore(
    values: Partial<typeof choresTable.$inferInsert> = {},
  ): Promise<number> {
    const [row] = await db
      .insert(choresTable)
      .values({
        householdId: home,
        name: "rls-check scheduled",
        description: "",
        recurrence: "weekly",
        nextDueDate: "2030-03-12",
        rotationOrder: rotation,
        ...values,
      })
      .returning({ id: choresTable.id });
    return row.id;
  }
  const assignmentsFor = (choreId: number) =>
    db
      .select({
        to: choreAssignmentsTable.assignedTo,
        due: choreAssignmentsTable.dueDate,
      })
      .from(choreAssignmentsTable)
      .where(eq(choreAssignmentsTable.choreId, choreId))
      .orderBy(choreAssignmentsTable.dueDate);
  const choreRow = async (choreId: number) =>
    (await db.select().from(choresTable).where(eq(choresTable.id, choreId)))[0];
  const run = (choreId: number, day = today) =>
    runChoreScheduler({ today: day, choreIds: [choreId] });

  // Schedule types
  const paused = await chore({ status: "paused" });
  const archived = await chore({ status: "archived" });
  await run(paused);
  await run(archived);
  check(
    "paused chores get no assignments",
    (await assignmentsFor(paused)).length === 0,
  );
  check(
    "archived chores get no assignments",
    (await assignmentsFor(archived)).length === 0,
  );

  const oneTime = await chore({
    recurrence: "one_time",
    nextDueDate: "2030-04-01",
  });
  await run(oneTime);
  await run(oneTime, "2030-06-01");
  const oneTimeRows = await assignmentsFor(oneTime);
  check(
    "a one-time chore gets exactly one assignment",
    oneTimeRows.length === 1 && oneTimeRows[0].due === "2030-04-01",
  );
  check(
    "a one-time chore has no next cycle",
    (await choreRow(oneTime)).nextDueDate === null,
  );

  const vacancy = await chore({
    recurrence: "one_time",
    rotationOrder: [users.member],
  });
  await run(vacancy);
  await setAway(users.member, home, true);
  check(
    "an assigned one-time chore can become vacant after its cycle is created",
    (await assignmentsFor(vacancy))[0]?.to === null &&
      (await choreRow(vacancy)).nextDueDate === null,
  );
  await updateChore(users.admin, {
    choreId: vacancy,
    rotationOrder: [users.member, users.outsider, users.admin],
  });
  const fillVacancy = () =>
    runChoreScheduler({ today, choreIds: [vacancy], fillVacancies: true });
  await fillVacancy();
  const filled = await assignmentsFor(vacancy);
  check(
    "saving a rotation fills the existing vacancy with the next available member",
    filled.length === 1 && filled[0].to === users.outsider &&
      filled[0].due === "2030-03-12",
  );
  await fillVacancy();
  check(
    "saving again preserves the current assignee",
    (await assignmentsFor(vacancy))[0]?.to === users.outsider,
  );
  await setAway(users.member, home, false);
  check(
    "a vacancy filled by a rotation save still returns to the original member",
    (await assignmentsFor(vacancy))[0]?.to === users.member,
  );

  const vacancies = await chore({
    nextDueDate: null,
    rotationOrder: [users.member, users.admin],
    lastAssignedTo: users.admin,
  });
  await db.insert(choreAssignmentsTable).values([
    { choreId: vacancies, dueDate: "2030-03-19" },
    { choreId: vacancies, dueDate: "2030-03-05" },
    { choreId: vacancies, dueDate: "2030-03-12" },
  ]);
  await runChoreScheduler({ today, choreIds: [vacancies], fillVacancies: true });
  const distributed = await assignmentsFor(vacancies);
  check(
    "rotation saves distribute multiple vacancies in due-date order",
    distributed.map(({ to }) => to).join() ===
      [users.member, users.admin, users.member].join() &&
      (await choreRow(vacancies)).lastAssignedTo === users.member,
  );

  const future = await chore({ nextDueDate: "2030-03-20" });
  await run(future);
  check(
    "a cycle that hasn't begun is not assigned yet",
    (await assignmentsFor(future)).length === 0,
  );

  // Rotation order, skipping, wrapping
  const weekly = await chore();
  await run(weekly);
  let rows = await assignmentsFor(weekly);
  check(
    "the first cycle goes to the top of the rotation",
    rows.length === 1 &&
      rows[0].to === users.admin &&
      rows[0].due === "2030-03-12",
  );
  check(
    "the next cycle is a week later",
    (await choreRow(weekly)).nextDueDate === "2030-03-19",
  );

  await setAway(users.member, home, true);
  await run(weekly, "2030-03-12");
  rows = await assignmentsFor(weekly);
  check(
    "removed and away members are skipped",
    rows.at(-1)?.to === users.outsider && rows.at(-1)?.due === "2030-03-19",
  );

  await setAway(users.member, home, false);
  await run(weekly, "2030-03-19");
  await run(weekly, "2030-03-26");
  rows = await assignmentsFor(weekly);
  check(
    "the rotation wraps to the start, and a returning member gets their normal turn",
    rows.at(-2)?.to === users.admin && rows.at(-1)?.to === users.member,
  );

  // Nobody eligible: pending, retried, keeps its due date
  const solo = await chore({
    rotationOrder: [users.member],
    nextDueDate: "2030-03-12",
  });
  await setAway(users.member, home, true);
  const pendingRun = await run(solo);
  const soloBefore = await choreRow(solo);
  check(
    "going away hands off open work to the next member in rotation",
    (await assignmentsFor(weekly)).at(-1)?.to === users.outsider &&
      (await choreRow(weekly)).lastAssignedTo === users.outsider,
  );
  check(
    "with nobody eligible, the cycle stays pending",
    pendingRun.pending.includes(solo) &&
      (await assignmentsFor(solo)).length === 0,
  );
  check(
    "a pending cycle doesn't advance the rotation",
    soloBefore.nextDueDate === "2030-03-12" &&
      soloBefore.lastAssignedTo === null,
  );
  await setAway(users.member, home, false);
  check(
    "returning restores the unfinished chore from its temporary assignee",
    (await assignmentsFor(weekly)).at(-1)?.to === users.member,
  );
  await run(solo, "2030-03-11");
  rows = await assignmentsFor(solo);
  check(
    "the retry assigns it with the cycle's original due date",
    rows.length === 1 &&
      rows[0].to === users.member &&
      rows[0].due === "2030-03-12",
  );

  const temporary = await chore({
    recurrence: "one_time",
    rotationOrder: [users.member, users.admin],
  });
  const overridden = await chore({
    recurrence: "one_time",
    rotationOrder: [users.member, users.admin],
  });
  await run(temporary);
  await run(overridden);
  await setAway(users.member, home, true);
  const handoffs = await db
    .select({
      id: choreAssignmentsTable.id,
      choreId: choreAssignmentsTable.choreId,
    })
    .from(choreAssignmentsTable)
    .where(inArray(choreAssignmentsTable.choreId, [temporary, overridden]));
  const completedId = handoffs.find(({ choreId }) => choreId === temporary)!.id;
  const overriddenId = handoffs.find(({ choreId }) => choreId === overridden)!.id;
  await updateAssignment(users.admin, {
    assignmentId: completedId,
    completed: true,
  });
  await updateAssignment(users.admin, {
    assignmentId: overriddenId,
    assignedTo: users.outsider,
  });
  await setAway(users.member, home, false);
  check(
    "returning preserves work completed by the backup and manual reassignments",
    (await assignmentsFor(temporary))[0]?.to === users.admin &&
      (await assignmentsFor(overridden))[0]?.to === users.outsider,
  );

  // A late run catches up, each cycle keeping its own due date
  const late = await chore({ nextDueDate: "2030-03-12" });
  await run(late, "2030-03-27");
  rows = await assignmentsFor(late);
  check(
    "a late run creates one assignment per missed cycle, each with its own due date",
    rows.map((r) => r.due).join() ===
      "2030-03-12,2030-03-19,2030-03-26,2030-04-02",
  );

  // Overlapping runs
  const raced = await chore({ nextDueDate: "2030-03-12" });
  await Promise.all([run(raced), run(raced), run(raced), run(raced)]);
  rows = await assignmentsFor(raced);
  check(
    "overlapping runs create one assignment per cycle",
    rows.length === 1 && rows[0].due === "2030-03-12",
  );
  check(
    "overlapping runs advance the rotation once",
    (await choreRow(raced)).nextDueDate === "2030-03-19" &&
      (await choreRow(raced)).lastAssignedTo === users.admin,
  );

  // Shows on the assignee's dashboard
  check(
    "new assignments show on the assignee's dashboard",
    (await loadDashboard(users.member)).chores.some(
      (c) => c.name === "rls-check scheduled" && c.dueDate === "2030-03-12",
    ),
  );

  const [memberDashboard, adminDashboard] = await Promise.all([
    loadDashboard(users.member),
    loadDashboard(users.admin),
  ]);
  check(
    "household members only see their own assignments on the dashboard",
    memberDashboard.chores.length > 0 &&
      adminDashboard.chores.length > 0 &&
      memberDashboard.chores.every((chore) => chore.assignedTo === users.member) &&
      adminDashboard.chores.every((chore) => chore.assignedTo === users.admin),
  );

  // Monthly dates
  check(
    "monthly cycles keep the day, clamped to short months",
    shiftByPeriod("2030-01-31", "monthly", 1) === "2030-02-28" &&
      shiftByPeriod("2030-03-31", "monthly", -1) === "2030-02-28",
  );
}

main()
  .catch((error) => {
    failures++;
    console.error(error);
  })
  .finally(async () => {
    // Deleting the profiles cascades to the test households and everything in them.
    await db
      .delete(profilesTable)
      .where(inArray(profilesTable.id, Object.values(users)));
    await client.end();
    console.log(
      failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed",
    );
    process.exit(failures ? 1 : 0);
  });
