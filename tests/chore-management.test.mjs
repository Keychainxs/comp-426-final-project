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
  t.mock.method(allowed, "requireRole", async () => "admin");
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
    await assert.rejects(operations.createChore("admin", 42, input), {
      code: "BAD_REQUEST",
    });
    await assert.rejects(operations.updateChore("admin", 1, input), {
      code: "BAD_REQUEST",
    });
  }
  for (const input of [
    {},
    { status: "done" },
    { choreId: 1 },
    { lastAssignedTo: "member" },
  ]) {
    await assert.rejects(operations.updateChore("admin", 1, input), {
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
    async () => "admin",
  );
  const storedRole = t.mock.method(allowed, "requireChoreRole", async () => 42);
  assert.deepEqual(
    await operations.createChore("admin", 42, {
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
    "admin",
    42,
    "admin",
  ]);
  await operations.updateChore("admin", 17, { nextDueDate: null });
  assert.deepEqual(writes[1], { nextDueDate: null });
  assert.deepEqual(storedRole.mock.calls[0].arguments.slice(1), [
    "admin",
    17,
    "admin",
  ]);
});

test("the reassignment form receives an error if the open row is no longer writable", async (t) => {
  const auth = load("../utils/supabase/auth.ts");
  const { reassignChore } = load(
    "../app/households/[householdId]/admin-actions.ts",
  );
  t.mock.method(auth, "requireUser", async () => ({ id: "admin" }));
  const responses = [
    [],
    [], // transaction-local claims and role
    [[17, 42, "A", false]],
    [["admin"]],
    [[42]],
    [["B"]],
  ];
  let update;
  t.mock.method(sql, "begin", (run) =>
    run({
      unsafe(query, params) {
        if (query.startsWith('update "chore_assignments"')) {
          update = { query, params };
          return { values: async () => [] };
        }
        const result = Promise.resolve(responses.shift());
        return Object.assign(result, { values: () => result });
      },
    }),
  );
  assert.deepEqual(await reassignChore(42, 17, "B"), {
    ok: false,
    message: "This assignment changed. Refresh and try again.",
  });
  assert.match(
    update.query,
    /where .*"id" = \$2.*"completed" = \$3.*returning/i,
  );
  assert.deepEqual(update.params, ["B", 17, false]);
});

// Opt in with a disposable database initialized with the project's schema and access SQL.
test(
  "PostgreSQL enforces household chore permissions throughout the lifecycle",
  {
    skip:
      !testUrl && "Set CHORE_TEST_DATABASE_URL to an initialized test database",
  },
  async (t) => {
    const { updateChore, deleteChore } = operations;
    const auth = load("../utils/supabase/auth.ts");
    const { POST } = load("../app/api/households/[householdId]/chores/route.ts");
    const { PATCH, DELETE } = load("../app/api/chores/[choreId]/route.ts");
    let actor = null;
    t.mock.method(auth, "getSignedInUser", async () => actor && { id: actor });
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
      const create = (householdId = home.id) =>
        POST(new Request("http://localhost", {
          method: "POST",
          body: JSON.stringify(fields),
        }), { params: Promise.resolve({ householdId: String(householdId) }) });
      const remove = (choreId) =>
        DELETE(new Request("http://localhost", { method: "DELETE" }), {
          params: Promise.resolve({ choreId: String(choreId) }),
        });

      const editChore = (choreId, changes) =>
        PATCH(new Request("http://localhost", {
          method: "PATCH",
          body: JSON.stringify(changes),
        }), { params: Promise.resolve({ choreId: String(choreId) }) });

      assert.equal((await create()).status, 401);
      actor = admin;
      const response = await create();
      assert.equal(response.status, 201);
      const { id } = await response.json();
      actor = null;
      assert.equal((await remove(id)).status, 401);
      assert.equal((await editChore(id, { name: "Mop" })).status, 401);
      actor = member;
      assert.equal((await create()).status, 403);
      assert.equal((await remove(id)).status, 403);
      const list = async () =>
        (await loadHousehold(member, home.id)).choreDefinitions;
      assert.equal((await list())[0].name, "Sweep");
      const [assignment] = await sql`insert into chore_assignments (chore_id,assigned_to,due_date)
        values (${id},${member},'2031-01-01'),(${id},null,'2031-01-08') returning id`;
      await allowed.updateAssignment(member, {
        assignmentId: assignment.id,
        completed: true,
      });
      const [completed] = await sql`select completed from chore_assignments where id = ${assignment.id}`;
      assert.equal(completed.completed, true);
      for (const changes of [{ name: "Mop" }, { status: "paused" }, { status: "active" }, { status: "archived" }]) {
        assert.equal((await editChore(id, changes)).status, 403);
      }
      assert.equal((await list())[0].status, "active");
      actor = admin;
      const updated = await editChore(id, {
        name: "Mop",
        pointValue: 4,
        recurrence: "monthly",
        nextDueDate: null,
      });
      assert.equal(updated.status, 200);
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
      const [open] = await sql`
        insert into chore_assignments (chore_id, assigned_to, due_date)
        values (${id}, ${member}, '2031-01-15') returning id
      `;
      await allowed.updateChore(admin, { choreId: id, rotationOrder: [member] });
      await allowed.updateChore(admin, { choreId: id, rotationOrder: [admin] });
      const [historical] = await sql`select assigned_to, completed from chore_assignments where id = ${assignment.id}`;
      const [reassigned] = await sql`select assigned_to, completed from chore_assignments where id = ${open.id}`;
      assert.deepEqual({ ...historical }, { assigned_to: member, completed: true });
      assert.deepEqual({ ...reassigned }, { assigned_to: admin, completed: false });

      await t.test(
        "an override moves only the selected cycle between dashboards",
        async () => {
          const { loadDashboard } = load("../server/db/dashboard.ts");
          const { runChoreScheduler } = load("../server/db/scheduler.ts");
          const secondMember = randomUUID();
          users.push(secondMember);
          await sql`insert into profiles values (${secondMember}, 'Second member', ${secondMember})`;
          await sql`insert into household_members (household_id, user_id, role)
          values (${home.id}, ${secondMember}, 'member')`;
          const { id: choreId } = await operations.createChore(admin, home.id, {
            name: "Weekly bins",
            description: "",
            recurrence: "weekly",
            nextDueDate: "2031-01-08",
          });
          await allowed.updateChore(admin, {
            choreId,
            rotationOrder: [member, secondMember],
          });
          const schedule = (today) =>
            runChoreScheduler({ today, choreIds: [choreId] });
          await schedule("2031-01-01");
          const active = async (viewer) =>
            (await loadDashboard(viewer)).chores
              .filter((row) => row.choreId === choreId && !row.completed)
              .map((row) => row.assignmentId);
          const [assignmentId] = await active(member);
          assert.ok(assignmentId);
          const assign = (actor, assignedTo) =>
            allowed.updateAssignment(actor, { assignmentId, assignedTo });
          for (const target of [secondMember, secondMember, member]) {
            await assign(admin, target);
            assert.deepEqual(await active(target), [assignmentId]);
            assert.deepEqual(
              await active(target === member ? secondMember : member),
              [],
            );
          }
          await assert.rejects(assign(member, secondMember), {
            code: "FORBIDDEN",
          });
          await assert.rejects(assign(otherAdmin, secondMember), {
            code: "NOT_FOUND",
          });
          await assert.rejects(assign(admin, outsider), {
            code: "BAD_REQUEST",
          });
          await assign(admin, secondMember);
          await allowed.updateAssignment(secondMember, {
            assignmentId,
            completed: true,
          });
          await assert.rejects(assign(admin, member), { code: "BAD_REQUEST" });
          const next = await schedule("2031-01-08");
          assert.deepEqual(next.assigned, [
            { choreId, assignedTo: secondMember, dueDate: "2031-01-15" },
          ]);
          const rows =
            await sql`select id, assigned_to, completed, cycle_date::text as cycle
          from chore_assignments where chore_id = ${choreId} order by cycle_date`;
          assert.equal(rows.length, 2);
          assert.deepEqual(
            { ...rows[0] },
            {
              id: assignmentId,
              assigned_to: secondMember,
              completed: true,
              cycle: "2031-01-08",
            },
          );
          assert.deepEqual(await active(secondMember), [rows[1].id]);
          await deleteChore(admin, choreId);
        },
      );

      for (const status of ["paused", "active", "archived"]) {
        assert.equal((await editChore(id, { status })).status, 200);
        assert.equal((await list())[0].status, status);
      }
      await assert.rejects(deleteChore(member, id), { code: "FORBIDDEN" });
      for (const userId of [outsider, otherAdmin]) {
        assert.equal(await loadHousehold(userId, home.id), null);
        actor = userId;
        const hiddenHousehold = await create();
        assert.equal(hiddenHousehold.status, 404);
        assert.deepEqual(await hiddenHousehold.json(), {
          error: "Household not found.",
        });
        assert.equal((await editChore(id, { name: "Mop" })).status, 404);
        const hiddenChore = await remove(id);
        assert.equal(hiddenChore.status, 404);
        assert.deepEqual(await hiddenChore.json(), { error: "Chore not found." });
      }
      actor = admin;
      const deleted = await remove(id);
      assert.equal(deleted.status, 200);
      assert.deepEqual(await deleted.json(), { id });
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
