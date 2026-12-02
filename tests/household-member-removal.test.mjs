import assert from "node:assert/strict";
import { test } from "node:test";
import { createJiti } from "jiti";

const load = createJiti(import.meta.url, { tsconfigPaths: true });
const { client } = load("../server/db/index.ts");
const { removeHouseholdMember } = load("../server/db/households.ts");

const householdId = 42;
const adminId = "admin";
const otherAdminId = "other-admin";
const memberId = "member";

function stubTransaction(
  t,
  { householdExists = true, admins = [adminId] } = {},
) {
  const queries = [];
  const responses = [
    [],
    householdExists ? [[householdId]] : [],
    admins.map((id) => [id]),
    [],
  ];

  const begin = t.mock.method(client, "begin", async (runTransaction) =>
    runTransaction({
      unsafe(sql, params) {
        queries.push({ sql, params });
        const result = Promise.resolve(responses.shift());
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
  assert.match(queries[3].sql, /^delete from "household_members"/i);
  assert.deepEqual(queries[3].params, [householdId, adminId]);
});

test("locks the household before checking admins and scopes deletion to the requested membership", async (t) => {
  const { begin, queries } = stubTransaction(t);

  assert.equal(
    await removeHouseholdMember(adminId, householdId, memberId),
    "removed",
  );
  assert.equal(begin.mock.callCount(), 1);
  assert.equal(queries.length, 4);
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
  assert.match(
    queries[3].sql,
    /^delete from "household_members" where .*"household_id" = \$1\)? and .*"user_id" = \$2/i,
  );
  assert.deepEqual(queries[3].params, [householdId, memberId]);
});
