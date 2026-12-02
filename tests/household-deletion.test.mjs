import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { compileFunction } from "node:vm";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import ts from "typescript";

// Load the production TypeScript with test doubles for its runtime dependencies.
function loadModule(path, imports = {}) {
  const filename = fileURLToPath(new URL(`../${path}`, import.meta.url));
  const localRequire = createRequire(filename);
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
    fileName: filename,
  });
  const exports = {};
  compileFunction(outputText, ["require", "exports"], { filename })(
    (name) =>
      Object.hasOwn(imports, name) ? imports[name] : localRequire(name),
    exports,
  );
  return exports;
}

const schema = loadModule("server/db/schema.ts");
const dialect = new PgDialect();

function deletionFixture({ household, admin }) {
  const statements = [];
  const locks = [];
  const db = {
    transaction: (operation) =>
      operation({
        select: () => ({
          from: (table) => ({
            where: (condition) => ({
              for: (lock) => {
                statements.push(dialect.sqlToQuery(condition));
                locks.push(lock);
                if (table === schema.householdsTable)
                  return household ? [household] : [];
                assert.equal(table, schema.householdMembersTable);
                return admin ? [admin] : [];
              },
            }),
          }),
        }),
        delete: (table) => ({
          where: (condition) => {
            assert.equal(table, schema.householdsTable);
            statements.push(dialect.sqlToQuery(condition));
          },
        }),
      }),
  };
  const { deleteHousehold } = loadModule("server/db/households.ts", {
    "@/server/db": { db },
    "@/server/db/schema": schema,
    "@/utils/household-invites": {},
  });
  return { deleteHousehold, statements, locks };
}

test("missing households and callers without admin membership cannot delete", async () => {
  for (const household of [undefined, { name: "Apt 4B" }]) {
    const { deleteHousehold, statements } = deletionFixture({ household });
    assert.equal(await deleteHousehold("caller", 42, "Apt 4B"), "forbidden");
    assert.equal(statements.length, household ? 2 : 1);
    if (household) {
      assert.deepEqual(statements[1].params, [42, "caller", "admin"]);
      assert.match(statements[1].sql, /"household_id".*"user_id".*"role"/);
    }
  }
});

test("an admin must confirm the exact current household name", async () => {
  const { deleteHousehold, statements } = deletionFixture({
    household: { name: "Apt 4B" },
    admin: { userId: "caller" },
  });
  assert.equal(await deleteHousehold("caller", 42, "apt 4b"), "name-mismatch");
  assert.equal(statements.length, 2);
});

test("authorized deletion locks the household and admin row, then deletes only that household", async () => {
  const { deleteHousehold, statements, locks } = deletionFixture({
    household: { name: "Apt 4B" },
    admin: { userId: "caller" },
  });
  assert.equal(await deleteHousehold("caller", 42, "Apt 4B"), "deleted");
  assert.deepEqual(locks, ["update", "update"]);
  assert.deepEqual(
    statements.map(({ params }) => params),
    [[42], [42, "caller", "admin"], [42]],
  );
  assert.match(statements[2].sql, /"households"\."id"/);
});

test("the schema cascades household deletion through all dependent tables", () => {
  const {
    householdsTable,
    householdMembersTable,
    choresTable,
    choreAssignmentsTable,
    swapRequestsTable,
  } = schema;

  for (const [child, parent, columns] of [
    [householdMembersTable, householdsTable, ["household_id"]],
    [choresTable, householdsTable, ["household_id"]],
    [choreAssignmentsTable, choresTable, ["chore_id"]],
    [
      swapRequestsTable,
      choreAssignmentsTable,
      ["recipient_assignment_id", "requester_assignment_id"],
    ],
  ]) {
    const cascades = getTableConfig(child)
      .foreignKeys.filter((key) => key.onDelete === "cascade")
      .map((key) => key.reference())
      .filter(({ foreignTable }) => foreignTable === parent)
      .flatMap(({ columns }) => columns.map(({ name }) => name));
    assert.deepEqual(cascades.sort(), columns);
  }
});

function actionFixture(deleteHousehold) {
  const calls = [];
  const redirected = new Error("redirect");
  const { confirmHouseholdDeletion } = loadModule(
    "app/households/[householdId]/settings-actions.ts",
    {
      "next/cache": { revalidatePath: (path) => calls.push(path) },
      "next/navigation": {
        redirect: (path) => {
          calls.push(path);
          throw redirected;
        },
      },
      "@/server/db/households": { deleteHousehold },
      "@/utils/supabase/auth": { requireUser: async () => ({ id: "caller" }) },
    },
  );
  const form = new FormData();
  form.set("householdName", "Apt 4B");
  return {
    submit: () => confirmHouseholdDeletion(42, "", form),
    calls,
    redirected,
  };
}

test("successful deletion refreshes affected pages and returns to My households", async () => {
  const { submit, calls, redirected } = actionFixture(async (...args) => {
    assert.deepEqual(args, ["caller", 42, "Apt 4B"]);
    return "deleted";
  });
  await assert.rejects(submit, redirected);
  assert.deepEqual(calls, ["/households/42", "/", "/#households-title"]);
});

test("a database failure keeps the admin on the page and allows a retry", async () => {
  let attempts = 0;
  const { submit, calls, redirected } = actionFixture(async () => {
    attempts += 1;
    if (attempts === 1) throw new Error("database error");
    return "deleted";
  });
  assert.match(await submit(), /please try again/i);
  assert.deepEqual(calls, []);
  await assert.rejects(submit, redirected);
  assert.equal(calls.at(-1), "/#households-title");
});

test("a role-change failure leaves the list untouched and success refreshes it", async () => {
  const refreshed = [];
  let result = "not-member";
  const { saveHouseholdMemberRole } = loadModule(
    "app/households/[householdId]/settings-actions.ts",
    {
      "next/cache": { revalidatePath: (path) => refreshed.push(path) },
      "next/navigation": {},
      "@/server/db/households": {
        changeHouseholdMemberRole: async (...args) => {
          assert.deepEqual(args, ["caller", 42, "target", "admin"]);
          return result;
        },
      },
      "@/utils/supabase/auth": { requireUser: async () => ({ id: "caller" }) },
    },
  );

  assert.match(
    await saveHouseholdMemberRole(42, "target", "owner"),
    /invalid/i,
  );
  assert.match(
    await saveHouseholdMemberRole(42, "target", "admin"),
    /no longer/i,
  );
  assert.deepEqual(refreshed, []);

  result = "updated";
  assert.equal(await saveHouseholdMemberRole(42, "target", "admin"), "");
  assert.deepEqual(refreshed, ["/households/42", "/"]);
});
