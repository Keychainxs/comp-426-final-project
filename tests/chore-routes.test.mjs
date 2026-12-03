import assert from "node:assert/strict";
import { test } from "node:test";
import { createJiti } from "jiti";

const load = createJiti(import.meta.url, {
  tsconfigPaths: true,
  interopDefault: false,
});
const auth = load("../utils/supabase/auth.ts");
const chores = load("../server/db/chores.ts");
const { AccessError } = load("../server/db/household-permissions.ts");
const { POST } = load("../app/api/households/[householdId]/chores/route.ts");
const { PATCH, DELETE } = load("../app/api/chores/[choreId]/route.ts");
const endpoints = [
  {
    method: "POST",
    handler: POST,
    param: "householdId",
    operation: "createChore",
    success: 201,
  },
  {
    method: "PATCH",
    handler: PATCH,
    param: "choreId",
    operation: "updateChore",
    success: 200,
  },
  {
    method: "DELETE",
    handler: DELETE,
    param: "choreId",
    operation: "deleteChore",
    success: 200,
  },
];

for (const { method, handler, param, operation, success } of endpoints) {
  const invoke = (id, body) =>
    handler(new Request("http://localhost", { method, body }), {
      params: Promise.resolve({ [param]: id }),
    });
  test(`${method} authenticates before validating the ID or parsing JSON`, async (t) => {
    t.mock.method(auth, "getSignedInUser", async () => null);
    const mutation = t.mock.method(chores, operation, () =>
      assert.fail("Unexpected database call"),
    );
    for (const id of ["15", "invalid"]) {
      const response = await invoke(id, "{");
      assert.equal(response.status, 401);
      assert.match((await response.json()).error, /sign in/i);
    }
    assert.equal(mutation.mock.callCount(), 0);
  });
  test(`${method} takes the actor from the verified session and the target from the path`, async (t) => {
    t.mock.method(auth, "getSignedInUser", async () => ({ id: "signed-in" }));
    const mutation = t.mock.method(chores, operation, async () => ({ id: 15 }));
    const response = await invoke("15", '{"name":"Mop"}');
    assert.equal(response.status, success);
    assert.deepEqual(await response.json(), { id: 15 });
    assert.deepEqual(
      mutation.mock.calls[0].arguments,
      method === "DELETE"
        ? ["signed-in", 15]
        : ["signed-in", 15, { name: "Mop" }],
    );
  });
  test(`${method} returns 400 for invalid IDs and malformed mutation bodies`, async (t) => {
    t.mock.method(auth, "getSignedInUser", async () => ({ id: "member" }));
    const mutation = t.mock.method(chores, operation, () =>
      assert.fail("Unexpected database call"),
    );
    for (const id of ["0", "1abc", "2147483648"])
      assert.equal((await invoke(id, "{}")).status, 400);
    if (method !== "DELETE")
      assert.equal((await invoke("12", "{")).status, 400);
    assert.equal(mutation.mock.callCount(), 0);
  });
  test(`${method} preserves database error messages and HTTP status`, async (t) => {
    t.mock.method(auth, "getSignedInUser", async () => ({ id: "member" }));
    for (const [code, status] of [
      ["NOT_FOUND", 404],
      ["FORBIDDEN", 403],
      ["BAD_REQUEST", 400],
    ]) {
      const mutation = t.mock.method(chores, operation, async () => {
        throw new AccessError(code, "Message from database");
      });
      const response = await invoke("12", "{}");
      assert.equal(response.status, status);
      assert.deepEqual(await response.json(), {
        error: "Message from database",
      });
      mutation.mock.restore();
    }
  });
}
