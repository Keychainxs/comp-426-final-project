import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { compileFunction } from "node:vm";
import { readFileSync } from "node:fs";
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

function fixture({
  assignment = { householdId: 42 },
  members = ["caller", "target"],
} = {}) {
  const schema = loadModule("server/db/schema.ts");
  const dialect = new PgDialect();
  const captured = { selects: [], update: null };
  const responses = [
    assignment ? [assignment] : [],
    [{ id: 42 }],
    members.map((userId) => ({ userId })),
  ];
  const db = {
    transaction: (callback) =>
      callback({
        select: () => {
          const query = {
            from() {
              return this;
            },
            innerJoin() {
              return this;
            },
            where(condition) {
              captured.selects.push(condition);
              return this;
            },
            for() {
              return this;
            },
            then(resolve, reject) {
              return Promise.resolve(responses.shift()).then(resolve, reject);
            },
          };
          return query;
        },
        update(table) {
          return {
            set(values) {
              return {
                from() {
                  return {
                    where(condition) {
                      captured.update = { table, values, condition };
                      return { returning: async () => [{ id: 77 }] };
                    },
                  };
                },
              };
            },
          };
        },
      }),
  };
  const { reassignOpenAssignment } = loadModule("server/db/dashboard.ts", {
    "./index": { db },
    "./households": { listHouseholds: async () => [] },
    "./schema": schema,
  });
  return { reassignOpenAssignment, captured, schema, dialect };
}

test("a current household member can assign an unassigned occurrence to another member", async () => {
  const { reassignOpenAssignment, captured, schema, dialect } = fixture();

  assert.equal(await reassignOpenAssignment("caller", 77, "target"), true);
  assert.equal(captured.update.table, schema.choreAssignmentsTable);
  assert.deepEqual(captured.update.values, {
    assignedTo: "target",
    awayAssigneeId: null,
  });
  const update = dialect.sqlToQuery(captured.update.condition);
  assert.ok(update.params.includes(42));
  assert.ok(update.params.includes("active"));
  assert.match(update.sql, /"assigned_to" is null/);
  assert.ok(update.params.includes(false));
  assert.match(update.sql, /"household_id"/);
});

test("a caller who is not a current household member cannot reassign work", async () => {
  const { reassignOpenAssignment, captured } = fixture({ members: ["target"] });
  assert.equal(await reassignOpenAssignment("outsider", 77, "target"), false);
  assert.equal(captured.update, null);
});

test("an assignment cannot be given to someone outside its household", async () => {
  const { reassignOpenAssignment, captured } = fixture({ members: ["caller"] });
  assert.equal(await reassignOpenAssignment("caller", 77, "outsider"), false);
  assert.equal(captured.update, null);
});

test("a missing assignment cannot be reassigned", async () => {
  const { reassignOpenAssignment, captured } = fixture({ assignment: null });
  assert.equal(await reassignOpenAssignment("caller", 77, "target"), false);
  assert.equal(captured.selects.length, 1);
  assert.equal(captured.update, null);
});
