import assert from "node:assert/strict";
import { test } from "node:test";
import { createJiti } from "jiti";

const load = createJiti(import.meta.url, {
  jsx: { runtime: "automatic" },
  tsconfigPaths: true,
});
const supabase = load("../utils/supabase/clients/server.ts");
const households = load("../server/db/households.ts");
const preferences = load("../server/personal-preferences.ts");
const { default: HouseholdPage } = load(
  "../app/households/[householdId]/page.tsx",
);

function openHousehold(householdId) {
  return HouseholdPage({ params: Promise.resolve({ householdId }) });
}

function pageText(node) {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(pageText).join(" ");
  return node?.props ? pageText(node.props.children) : "";
}

test("the household page enforces access and shows unassigned alerts only to admins", async (t) => {
  let userId = null;
  t.mock.method(supabase, "createSupabaseServerClient", async () => ({
    auth: {
      getClaims: async () => ({
        data: userId ? { claims: { sub: userId } } : null,
      }),
    },
  }));
  const lookup = t.mock.method(households, "loadHousehold", async () => null);
  const sidebar = t.mock.method(households, "listHouseholds", () =>
    assert.fail("Unexpected sidebar read"),
  );
  const settings = t.mock.method(preferences, "loadPersonalPreferences", () =>
    assert.fail("Unexpected preferences read"),
  );
  await assert.rejects(openHousehold("2"), {
    digest: "NEXT_REDIRECT;replace;/login;307;",
  });
  assert.equal(lookup.mock.callCount(), 0);

  userId = "signed-in-user";
  for (const id of ["2", "2147483647"]) {
    await assert.rejects(openHousehold(id), {
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
  }
  assert.deepEqual(lookup.mock.calls.map(({ arguments: args }) => args), [
    ["signed-in-user", 2],
    ["signed-in-user", 2147483647],
  ]);
  let role = "admin";
  sidebar.mock.mockImplementation(async () => []);
  settings.mock.mockImplementation(async () => ({
    dateFormat: "iso",
  }));
  lookup.mock.mockImplementation(async () => ({
    name: "Test Household",
    role,
    timeZone: "UTC",
    members: [],
    swaps: [],
    choreDefinitions: [],
    chores: [
      {
        id: 1,
        name: "Wash the dishes",
        status: "active",
        assignmentId: 2,
        assigneeId: null,
        completed: false,
        dueDate: "2099-01-01",
      },
    ],
  }));

  const adminPage = pageText(await openHousehold("2"));
  assert.match(adminPage, /Unassigned Chores/);
  assert.match(adminPage, /Wash the dishes/);
  assert.match(adminPage, /Nobody is assigned/);

  role = "member";
  const memberPage = pageText(await openHousehold("2"));
  assert.doesNotMatch(memberPage, /Unassigned Chores/);
});
