import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createJiti } from "jiti";

// An explicit test URL selects the database before the production client is loaded.
const testUrl = process.env.CHORE_TEST_DATABASE_URL;
const previousUrl = process.env.DATABASE_URL;
if (testUrl) process.env.DATABASE_URL = testUrl;
const load = createJiti(import.meta.url, {
  tsconfigPaths: true,
  interopDefault: false,
});
const allowed = load("../server/db/household-permissions.ts");
const operations = load("../server/db/chores.ts");
const { client: sql } = load("../server/db/index.ts");
if (previousUrl === undefined) delete process.env.DATABASE_URL;
else process.env.DATABASE_URL = previousUrl;

test("invalid chore bodies fail before writing", async (t) => {
  t.mock.method(allowed, "withHouseholdAccess", (_user, run) => run({}));
  t.mock.method(allowed, "requireRole", async () => "member");
  t.mock.method(allowed, "requireChoreRole", async () => 42);
  const fields = { name: "Sweep", description: "" };
  for (const input of [
    null,
    [],
    { ...fields, name: " " },
    { ...fields, description: "x".repeat(501) },
    { ...fields, name: "x\0y" },
    { ...fields, recurrence: "yearly" },
    { ...fields, pointValue: 11 },
    { ...fields, pointValue: 1.5 },
    { ...fields, nextDueDate: "2030-02-30" },
    { ...fields, nextDueDate: "0000-01-01" },
    { ...fields, rotationOrder: [] },
    { ...fields, householdId: 2 },
  ]) {
    await assert.rejects(operations.createChore("member", 42, input), {
      code: "BAD_REQUEST",
    });
    await assert.rejects(operations.updateChore("member", 1, input), {
      code: "BAD_REQUEST",
    });
  }
  for (const input of [
    {},
    { status: "done" },
    { choreId: 1 },
    { lastAssignedTo: "member" },
  ]) {
    await assert.rejects(operations.updateChore("member", 1, input), {
      code: "BAD_REQUEST",
    });
  }
});

test("create uses schema defaults and updates send only supplied fields", async (t) => {
  const writes = [];
  const returning = () => [{ id: 17 }];
  const tx = {
    insert: () => ({
      values: (values) => {
        writes.push(values);
        return { returning };
      },
    }),
    update: () => ({
      set: (values) => {
        writes.push(values);
        return { where: () => ({ returning }) };
      },
    }),
  };
  t.mock.method(allowed, "withHouseholdAccess", (_user, run) => run(tx));
  const membership = t.mock.method(
    allowed,
    "requireRole",
    async () => "member",
  );
  const storedRole = t.mock.method(allowed, "requireChoreRole", async () => 42);
  assert.deepEqual(
    await operations.createChore("member", 42, {
      name: " Sweep ",
      description: "",
    }),
    { id: 17 },
  );
  assert.deepEqual(writes[0], {
    householdId: 42,
    name: "Sweep",
    description: "",
    recurrence: "weekly",
    pointValue: 1,
  });
  assert.deepEqual(membership.mock.calls[0].arguments.slice(1), [
    "member",
    42,
    "member",
  ]);
  await operations.updateChore("member", 17, { nextDueDate: null });
  assert.deepEqual(writes[1], { nextDueDate: null });
  assert.deepEqual(storedRole.mock.calls[0].arguments.slice(1), [
    "member",
    17,
    "member",
  ]);
});

// Opt in with a disposable database initialized with the project's schema and access SQL.
test(
  "PostgreSQL enforces household chore permissions throughout the lifecycle",
  {
    skip:
      !testUrl && "Set CHORE_TEST_DATABASE_URL to an initialized test database",
  },
  async () => {
    const { createChore, updateChore, deleteChore } = operations;
    const { loadHousehold } = load("../server/db/households.ts");
    const [member, admin, outsider, otherAdmin] = Array.from(
      { length: 4 },
      () => randomUUID(),
    );
    const users = [member, admin, outsider, otherAdmin];
    try {
      for (const id of users)
        await sql`insert into profiles values (${id}, 'Chore test', ${id})`;
      const [home, other] =
        await sql`insert into households (name,invite_code,created_by)
      values ('First',${randomUUID()},${admin}), ('Second',${randomUUID()},${otherAdmin}) returning id`;
      await sql`insert into household_members (household_id,user_id,role) values
      (${home.id},${member},'member'), (${home.id},${admin},'admin'), (${other.id},${otherAdmin},'admin')`;

      const fields = {
        name: "Sweep",
        description: "Kitchen",
        nextDueDate: "2031-01-01",
      };
      const { id } = await createChore(member, home.id, fields);
      const list = async () =>
        (await loadHousehold(member, home.id)).choreDefinitions;
      assert.equal((await list())[0].name, "Sweep");
      await sql`insert into chore_assignments (chore_id,due_date) values (${id},'2031-01-01'),(${id},'2031-01-08')`;
      await updateChore(member, id, {
        name: "Mop",
        pointValue: 4,
        recurrence: "monthly",
        nextDueDate: null,
      });
      const edited = await list();
      assert.equal(edited.length, 1);
      assert.deepEqual(edited[0], {
        id,
        name: "Mop",
        description: "Kitchen",
        pointValue: 4,
        recurrence: "monthly",
        nextDueDate: null,
        status: "active",
        rotationOrder: [],
      });
      for (const status of ["paused", "active", "archived"]) {
        await updateChore(member, id, { status });
        assert.equal((await list())[0].status, status);
      }
      await assert.rejects(deleteChore(member, id), { code: "FORBIDDEN" });
      for (const userId of [outsider, otherAdmin]) {
        assert.equal(await loadHousehold(userId, home.id), null);
        await assert.rejects(createChore(userId, home.id, fields), {
          code: "NOT_FOUND",
        });
        await assert.rejects(updateChore(userId, id, { status: "active" }), {
          code: "NOT_FOUND",
        });
        await assert.rejects(deleteChore(userId, id), { code: "NOT_FOUND" });
      }
      await deleteChore(admin, id);
      assert.deepEqual(await list(), []);
      await assert.rejects(updateChore(member, id, { status: "active" }), {
        code: "NOT_FOUND",
      });
      await assert.rejects(deleteChore(admin, id), { code: "NOT_FOUND" });
    } finally {
      await sql`delete from profiles where id = any(${users})`;
      await sql.end();
    }
  },
);
