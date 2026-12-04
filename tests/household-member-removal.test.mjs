import assert from "node:assert/strict";
import { test } from "node:test";
import { createJiti } from "jiti";

const load = createJiti(import.meta.url, { tsconfigPaths: true });
const { client } = load("../server/db/index.ts");
const { dateInTimeZone } = load("../utils/household-dates.ts");
const {
  changeHouseholdMemberRole,
  joinHousehold,
  leaveHousehold,
  removeHouseholdMember,
  renameHousehold,
  resetHouseholdInvite,
  updateHouseholdTimeZone,
} = load("../server/db/households.ts");

const householdId = 42;
const adminId = "admin";
const otherAdminId = "other-admin";
const memberId = "member";

function stubTransaction(
  t,
  {
    householdExists = true,
    admins = [adminId],
    removedMember,
    membershipExists = true,
    respond,
  } = {},
) {
  const queries = [];
  const responses = [
    [],
    householdExists ? [[householdId]] : [],
    admins.map((id) => [id]),
    membershipExists ? [[removedMember ?? memberId]] : [],
    [[101], [102]],
    [],
    [],
    [],
    membershipExists ? [[removedMember ?? memberId]] : [],
  ];

  const begin = t.mock.method(client, "begin", async (runTransaction) =>
    runTransaction({
      unsafe(sql, params) {
        queries.push({ sql, params });
        const result = Promise.resolve(
          respond ? respond(sql, params) : responses.shift(),
        );
        return Object.assign(result, { values: () => result });
      },
    }),
  );

  return { begin, queries };
}

test("rejects removal from a missing household before reading memberships", async (t) => {
  const { queries } = stubTransaction(t, { householdExists: false });

  assert.equal(
    await removeHouseholdMember(adminId, householdId, memberId),
    "forbidden",
  );
  assert.equal(queries.length, 2);
  assert.match(queries[1].sql, /from "households"/i);
});

test("rejects a caller who is not an admin of the household", async (t) => {
  const { queries } = stubTransaction(t);

  assert.equal(
    await removeHouseholdMember(memberId, householdId, adminId),
    "forbidden",
  );
  assert.equal(queries.length, 3);
});

test("prevents the sole admin from removing themselves", async (t) => {
  const { queries } = stubTransaction(t);

  assert.equal(
    await removeHouseholdMember(adminId, householdId, adminId),
    "last-admin",
  );
  assert.equal(queries.length, 3);
});

test("allows an admin to remove themselves when another admin remains", async (t) => {
  const { queries } = stubTransaction(t, { admins: [adminId, otherAdminId] });

  assert.equal(
    await removeHouseholdMember(adminId, householdId, adminId),
    "removed",
  );
  assert.match(queries[8].sql, /^delete from "household_members"/i);
  assert.deepEqual(queries[8].params, [householdId, adminId]);
});

test("locks the household before checking admins and scopes deletion to the requested membership", async (t) => {
  const { begin, queries } = stubTransaction(t);

  assert.equal(
    await removeHouseholdMember(adminId, householdId, memberId),
    "removed",
  );
  assert.equal(begin.mock.callCount(), 1);
  assert.equal(queries.length, 9);
  assert.match(
    queries[0].sql,
    /^set transaction isolation level read committed$/i,
  );
  assert.match(queries[1].sql, /from "households".*for no key update$/i);
  assert.deepEqual(queries[1].params, [householdId]);
  assert.match(
    queries[2].sql,
    /from "household_members".*where .*"household_id" = \$1\)? and .*"role" = \$2/i,
  );
  assert.deepEqual(queries[2].params, [householdId, "admin"]);
  assert.match(queries[3].sql, /^select .*from "household_members"/i);
  assert.deepEqual(queries[3].params, [householdId, memberId]);
  assert.match(queries[4].sql, /^select .*from "chore_assignments"/i);
  assert.deepEqual(queries[4].params, [householdId, memberId, false]);
  assert.match(queries[5].sql, /^update "chore_assignments"/i);
  assert.match(queries[5].sql, /"assigned_to" = \$1/i);
  assert.match(queries[5].sql, /"completed" = \$4/i);
  assert.deepEqual(queries[5].params, [null, 101, 102, false]);
  assert.match(queries[6].sql, /^update "swap_requests"/i);
  assert.match(queries[6].sql, /"status" = \$1/i);
  assert.ok(queries[6].params.includes(101));
  assert.ok(queries[6].params.includes(102));
  assert.match(queries[7].sql, /^update "chores"/i);
  assert.match(queries[7].sql, /array_remove/i);
  assert.match(queries[7].sql, /cardinality/i);
  assert.match(
    queries[8].sql,
    /^delete from "household_members" where .*"household_id" = \$1\)? and .*"user_id" = \$2/i,
  );
  assert.deepEqual(queries[8].params, [householdId, memberId]);
});

test("declines pending swaps using assignment IDs captured before unassigning", async (t) => {
  const { queries } = stubTransaction(t);

  assert.equal(
    await removeHouseholdMember(adminId, householdId, memberId),
    "removed",
  );

  // The IDs are selected while assigned_to still matches the departing member.
  assert.match(queries[4].sql, /^select .*from "chore_assignments"/i);
  assert.deepEqual(queries[4].params, [householdId, memberId, false]);

  // The assignments are unassigned first, then the captured IDs are used to
  // close any pending swaps that reference either affected assignment.
  assert.match(queries[5].sql, /^update "chore_assignments"/i);
  assert.match(queries[5].sql, /"completed" = \$4/i);
  assert.deepEqual(queries[5].params, [null, 101, 102, false]);
  assert.match(queries[6].sql, /^update "swap_requests"/i);
  assert.ok(queries[6].params.includes(101));
  assert.ok(queries[6].params.includes(102));
  assert.doesNotMatch(queries[6].sql, /select .*from "chore_assignments"/i);
});

test("renaming rejects invalid names before opening a transaction", async (t) => {
  const { begin } = stubTransaction(t);

  for (const name of [null, "  ", "x".repeat(101), "Apt\0"]) {
    assert.equal(
      await renameHousehold(adminId, householdId, name),
      "invalid-name",
    );
  }
  assert.equal(begin.mock.callCount(), 0);
});

test("renaming rejects a member without admin access", async (t) => {
  const { queries } = stubTransaction(t, { admins: [] });

  assert.equal(
    await renameHousehold(memberId, householdId, "New name"),
    "forbidden",
  );
  assert.equal(queries.length, 3);
  assert.deepEqual(queries[2].params, [householdId, memberId, "admin"]);
});

test("renaming updates only the requested household with the trimmed name", async (t) => {
  const { queries } = stubTransaction(t);

  assert.equal(
    await renameHousehold(adminId, householdId, " New name "),
    "updated",
  );
  assert.equal(queries.length, 4);
  assert.match(
    queries[3].sql,
    /^update "households" set "name" = .*where .*"id" =/i,
  );
  assert.deepEqual(queries[3].params, ["New name", householdId]);
});

test("only admins can reset the invite link or change the time zone", async (t) => {
  for (const [label, change] of [
    ["invite reset", () => resetHouseholdInvite(memberId, householdId)],
    [
      "time zone",
      () => updateHouseholdTimeZone(memberId, householdId, "America/New_York"),
    ],
  ]) {
    await t.test(label, async (t) => {
      const { queries } = stubTransaction(t, { admins: [] });

      assert.equal(await change(), "forbidden");
      assert.equal(queries.length, 3);
      assert.deepEqual(queries[2].params, [householdId, memberId, "admin"]);
    });
  }
});

test("reset replaces the invite code used by the join lookup", async (t) => {
  const oldCode = "original-invite";
  let activeCode = oldCode;
  stubTransaction(t, {
    respond(sql, params) {
      if (sql.startsWith("set transaction")) return [];
      if (sql.includes('from "household_members"')) return [[adminId]];
      if (sql.startsWith('update "households"')) {
        assert.match(sql, /set "invite_code" = .*where .*"id" =/i);
        const [newCode, id] = params;
        assert.equal(id, householdId);
        assert.match(newCode, /^[0-9a-f]{32}$/);
        assert.notEqual(newCode, activeCode);
        activeCode = newCode;
        return [];
      }
      if (sql.includes('from "households"')) {
        if (sql.includes('"invite_code" =')) {
          return params[0] === activeCode ? [[householdId, "Apt 4B"]] : [];
        }
        assert.deepEqual(params, [householdId]);
        return [["Apt 4B"]];
      }
      assert.match(sql, /^insert into "household_members"/i);
      return [[householdId]];
    },
  });

  assert.equal(await resetHouseholdInvite(adminId, householdId), "updated");
  assert.deepEqual(await joinHousehold(memberId, oldCode), {
    error: "This Household Invite Is Invalid.",
  });
  assert.deepEqual(await joinHousehold(memberId, activeCode), {
    household: { id: householdId, name: "Apt 4B" },
    alreadyMember: false,
  });
});

test("invalid or fixed-offset time zones are rejected before updating", async (t) => {
  const { begin } = stubTransaction(t);

  for (const zone of [null, "", "Mars/Olympus", "+01:00"]) {
    assert.equal(
      await updateHouseholdTimeZone(adminId, householdId, zone),
      "invalid-time-zone",
    );
  }
  assert.equal(begin.mock.callCount(), 0);
});

test("an admin can save a named time zone for their household", async (t) => {
  const { queries } = stubTransaction(t);

  assert.equal(
    await updateHouseholdTimeZone(adminId, householdId, "America/New_York"),
    "updated",
  );
  assert.match(
    queries[3].sql,
    /^update "households" set "time_zone" = .*where .*"id" =/i,
  );
  assert.deepEqual(queries[3].params, ["America/New_York", householdId]);
});

test("household due-date boundaries use the local date and daylight saving", () => {
  const summer = new Date("2026-07-01T04:15:00Z");
  const winter = new Date("2026-01-01T04:15:00Z");

  assert.equal(dateInTimeZone(summer, "America/New_York"), "2026-07-01");
  assert.equal(dateInTimeZone(winter, "America/New_York"), "2025-12-31");
  assert.equal(dateInTimeZone(winter, "UTC"), "2026-01-01");
});

test("members can leave by deleting only their own membership", async (t) => {
  const { queries } = stubTransaction(t, { removedMember: memberId });

  assert.equal(await leaveHousehold(memberId, householdId), "removed");
  assert.match(queries[1].sql, /for no key update$/i);
  assert.match(queries[8].sql, /^delete from "household_members".*returning/i);
  assert.deepEqual(queries[8].params, [householdId, memberId]);
});

test("the sole admin cannot leave from household settings", async (t) => {
  const { queries } = stubTransaction(t);

  assert.equal(await leaveHousehold(adminId, householdId), "last-admin");
  assert.equal(queries.length, 3);
});

test("an admin can leave when another admin remains", async (t) => {
  const { queries } = stubTransaction(t, {
    admins: [adminId, otherAdminId],
    removedMember: adminId,
  });

  assert.equal(await leaveHousehold(adminId, householdId), "removed");
  assert.deepEqual(queries[8].params, [householdId, adminId]);
});

test("leaving fails if no membership belongs to the caller", async (t) => {
  stubTransaction(t, { membershipExists: false });

  assert.equal(await leaveHousehold(memberId, householdId), "forbidden");
});

test("only an admin of the selected household can change roles", async (t) => {
  const { queries } = stubTransaction(t);
  const result = await changeHouseholdMemberRole(
    memberId,
    householdId,
    otherAdminId,
    "admin",
  );

  assert.equal(result, "forbidden");
  assert.equal(queries.length, 3);
  assert.deepEqual(queries[2].params, [householdId, "admin"]);
});

test("promotion updates only the selected household membership", async (t) => {
  const { queries } = stubTransaction(t, { removedMember: memberId });
  const result = await changeHouseholdMemberRole(
    adminId,
    householdId,
    memberId,
    "admin",
  );

  assert.equal(result, "updated");
  assert.match(queries[1].sql, /for no key update$/i);
  assert.match(
    queries[3].sql,
    /^update "household_members" set "role".*where .*"household_id".*"user_id".*returning/i,
  );
  assert.deepEqual(queries[3].params, ["admin", householdId, memberId]);
});

test("a missing target membership cannot be promoted", async (t) => {
  stubTransaction(t, { membershipExists: false, removedMember: undefined });
  assert.equal(
    await changeHouseholdMemberRole(adminId, householdId, memberId, "admin"),
    "not-member",
  );
});

test("the sole admin cannot demote themselves", async (t) => {
  const { queries } = stubTransaction(t);
  assert.equal(
    await changeHouseholdMemberRole(adminId, householdId, adminId, "member"),
    "last-admin",
  );
  assert.equal(queries.length, 3);
});

test("an admin can demote themselves when another admin remains", async (t) => {
  const { queries } = stubTransaction(t, {
    admins: [adminId, otherAdminId],
    removedMember: adminId,
  });
  assert.equal(
    await changeHouseholdMemberRole(adminId, householdId, adminId, "member"),
    "updated",
  );
  assert.deepEqual(queries[3].params, ["member", householdId, adminId]);
});

function simulateMembershipTransactions(t) {
  const roster = new Map([
    [adminId, "admin"],
    [otherAdminId, "admin"],
    [memberId, "member"],
  ]);
  let tail = Promise.resolve();

  t.mock.method(client, "begin", async (transaction) => {
    let unlock;
    try {
      return await transaction({
        unsafe(sql, params) {
          const result = (async () => {
            if (/^set transaction isolation level read committed$/i.test(sql))
              return [];
            if (/for no key update$/i.test(sql)) {
              assert.deepEqual(params, [householdId]);
              const previous = tail;
              tail = new Promise((resolve) => {
                unlock = resolve;
              });
              await previous;
              return [[householdId]];
            }

            assert.ok(
              unlock,
              "Membership operations must acquire the household lock first",
            );
            if (sql.startsWith("select") && sql.includes('"household_members"."role" =')) {
              assert.deepEqual(params, [householdId, "admin"]);
              return [...roster]
                .filter(([, role]) => role === "admin")
                .map(([id]) => [id]);
            }
            if (
              sql.startsWith("select") &&
              sql.includes('from "chore_assignments"')
            )
              return [[101]];
            if (sql.startsWith("select") && params.length === 2) {
              assert.deepEqual(params, [householdId, params[1]]);
              return roster.has(params[1]) ? [[params[1]]] : [];
            }
            if (
              sql.startsWith('update "chore_assignments"') ||
              sql.startsWith('update "swap_requests"') ||
              sql.startsWith('update "chores"')
            )
              return [];
            if (sql.startsWith('update "household_members"')) {
              const [role, id, target] = params;
              assert.equal(id, householdId);
              if (!roster.has(target)) return [];
              roster.set(target, role);
              return [[target]];
            }
            assert.match(sql, /^delete from "household_members"/i);
            const [id, target] = params;
            assert.equal(id, householdId);
            if (!roster.has(target)) return [];
            roster.delete(target);
            return [[target]];
          })();
          return Object.assign(result, { values: () => result });
        },
      });
    } finally {
      unlock?.();
    }
  });

  return roster;
}

test("concurrent demotion and removal leave an admin in either lock order", async (t) => {
  for (const demoteFirst of [true, false]) {
    await t.test(
      demoteFirst ? "demotion locks first" : "removal locks first",
      async (t) => {
        const roster = simulateMembershipTransactions(t);
        const demote = () =>
          changeHouseholdMemberRole(
            adminId,
            householdId,
            otherAdminId,
            "member",
          );
        const remove = () =>
          removeHouseholdMember(otherAdminId, householdId, adminId);

        const results = await Promise.all(
          demoteFirst ? [demote(), remove()] : [remove(), demote()],
        );

        assert.deepEqual(results, [
          demoteFirst ? "updated" : "removed",
          "forbidden",
        ]);
        assert.equal(
          [...roster.values()].filter((role) => role === "admin").length,
          1,
        );
      },
    );
  }
});

test("subsequent requests use the caller's current role", async (t) => {
  const roster = simulateMembershipTransactions(t);
  assert.equal(
    await changeHouseholdMemberRole(adminId, householdId, memberId, "admin"),
    "updated",
  );
  assert.equal(
    await changeHouseholdMemberRole(memberId, householdId, adminId, "member"),
    "updated",
  );
  assert.equal(
    await changeHouseholdMemberRole(
      adminId,
      householdId,
      otherAdminId,
      "member",
    ),
    "forbidden",
  );
  assert.equal(
    await removeHouseholdMember(adminId, householdId, otherAdminId),
    "forbidden",
  );
  assert.equal(roster.get(otherAdminId), "admin");
});

test("concurrent demotions cannot remove both admins", async (t) => {
  const roster = simulateMembershipTransactions(t);
  const results = await Promise.all([
    changeHouseholdMemberRole(adminId, householdId, otherAdminId, "member"),
    changeHouseholdMemberRole(otherAdminId, householdId, adminId, "member"),
  ]);
  assert.deepEqual(results, ["updated", "forbidden"]);
  assert.equal(roster.get(adminId), "admin");
  assert.equal(roster.get(otherAdminId), "member");
});
