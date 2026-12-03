import assert from "node:assert/strict";
import { test } from "node:test";
import { createJiti } from "jiti";

const load = createJiti(import.meta.url, { jsx: true, tsconfigPaths: true });
const supabase = load("../utils/supabase/clients/server.ts");
const households = load("../server/db/households.ts");
const preferences = load("../server/personal-preferences.ts");
const { default: HouseholdPage } = load(
  "../app/households/[householdId]/page.tsx",
);

function openHousehold(householdId) {
  return HouseholdPage({ params: Promise.resolve({ householdId }) });
}

test("the household page redirects signed-out users and hides inaccessible IDs", async (t) => {
  let userId = null;
  t.mock.method(supabase, "createSupabaseServerClient", async () => ({
    auth: {
      getClaims: async () => ({
        data: userId ? { claims: { sub: userId } } : null,
      }),
    },
  }));
  const lookup = t.mock.method(households, "loadHousehold", async () => null);
  t.mock.method(households, "listHouseholds", () =>
    assert.fail("Unexpected sidebar read"),
  );
  t.mock.method(preferences, "loadPersonalPreferences", () =>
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
});
