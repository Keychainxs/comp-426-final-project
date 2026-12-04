import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { compileFunction } from "node:vm";
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import ts from "typescript";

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

function dashboardFixture() {
  const schema = loadModule("server/db/schema.ts");
  const captured = {};
  const dialect = new PgDialect();

  function selectQuery() {
    let source;
    const query = {
      from(table) {
        source = table;
        return this;
      },
      innerJoin() {
        return this;
      },
      leftJoin() {
        return this;
      },
      where(condition) {
        if (source === schema.choresTable) captured.dashboardCondition = condition;
        return this;
      },
      orderBy() {
        return Promise.resolve([]);
      },
      getSQL() {
        return sql`select 1`;
      },
      then(resolve, reject) {
        return Promise.resolve([]).then(resolve, reject);
      },
    };
    return query;
  }

  const db = {
    select: selectQuery,
    update(table) {
      return {
        set(values) {
          return {
            from() {
              return {
                innerJoin() {
                  return {
                    where(condition) {
                      captured.completion = {
                        table,
                        values,
                        condition,
                      };
                      return {
                        returning: async () => [{ id: 123 }],
                      };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };

  const { loadDashboard, completeAssignment } = loadModule(
    "server/db/dashboard.ts",
    {
      // asUser runs the callback in a transaction; the fake db stands in for it.
      "./index": { db, asUser: (_userId, callback) => callback(db) },
      "./households": { listHouseholds: async () => [], loadHouseholdSwaps: async () => [] },
      "./schema": schema,
    },
  );

  return { loadDashboard, completeAssignment, captured, schema, dialect };
}

function householdFixture() {
  const schema = loadModule("server/db/schema.ts");
  const captured = {};
  const dialect = new PgDialect();
  let selectCount = 0;
  const db = {
    transaction: (callback) =>
      callback({
        select: () => {
          const queryIndex = selectCount++;
          let source;
          const query = {
            from(table) {
              source = table;
              return this;
            },
            innerJoin() {
              return this;
            },
            leftJoin() {
              return this;
            },
            where(condition) {
              if (source === schema.choresTable) {
                captured.householdCondition = condition;
              }
              return this;
            },
            orderBy() {
              return this;
            },
            then(resolve, reject) {
              return Promise.resolve(
                queryIndex === 0
                  ? [
                      {
                        name: "Household",
                        role: "member",
                        timeZone: "UTC",
                        inviteCode: null,
                      },
                    ]
                  : [],
              ).then(resolve, reject);
            },
          };
          return query;
        },
      }),
  };
  const { loadHousehold } = loadModule("server/db/households.ts", {
    "@/server/db": {
      db,
      asUser: (_userId, callback) => db.transaction(callback),
    },
    "@/server/db/schema": schema,
    "@/utils/household-invites": { inviteCodeFromInput: (value) => value },
  });

  return { loadHousehold, captured, dialect };
}

test("dashboard includes only the viewer’s assignments and retains their completed history", async () => {
  const { loadDashboard, captured, dialect } = dashboardFixture();

  await loadDashboard("member-1");

  const query = dialect.sqlToQuery(captured.dashboardCondition);
  assert.deepEqual(query.params, ["member-1", "member-1", "active", true]);
  assert.match(query.sql, /"chore_assignments"\."assigned_to" = \$2/);
  assert.match(query.sql, /"chores"\."status" = \$3/);
  assert.match(query.sql, /"chore_assignments"\."completed" = \$4/);
});

test("completing an assignment requires its chore to be active", async () => {
  const { completeAssignment, captured, dialect } = dashboardFixture();

  assert.equal(await completeAssignment("member-1", 123), true);

  const query = dialect.sqlToQuery(captured.completion.condition);
  assert.ok(query.params.includes("active"));
  assert.ok(!query.params.includes("archived"));
  assert.match(query.sql, /"chores"\."status" = \$4/);
  assert.deepEqual(captured.completion.values.completed, true);
  assert.ok(captured.completion.values.completedAt instanceof Date);
});

test("household history includes only active open chores and completed history", async () => {
  const { loadHousehold, captured, dialect } = householdFixture();

  await loadHousehold("member-1", 42);

  const query = dialect.sqlToQuery(captured.householdCondition);
  assert.deepEqual(query.params, [42, "active", true]);
  assert.match(query.sql, /"chores"\."status" = \$2/);
  assert.match(query.sql, /"chore_assignments"\."completed" = \$3/);
});
