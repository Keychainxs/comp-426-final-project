import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import { createJiti } from "jiti";
import ts from "typescript";

const load = createJiti(import.meta.url);
const preferences = load("../utils/personal-preferences.ts");
const actionSource = readFileSync(
  new URL("../app/settings/actions.ts", import.meta.url),
  "utf8",
);
const { outputText } = ts.transpileModule(actionSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
});
const initializeActions = compileFunction(outputText, ["require", "exports"]);

function settingsFixture({
  provider = "email",
  userId = "signed-in-user",
  passwordVerificationError = null,
} = {}) {
  const calls = {
    cookies: [],
    profiles: [],
    passwordVerifications: [],
    passwords: [],
  };
  const profileId = Symbol("profile id");
  const imports = {
    "next/cache": { revalidatePath: () => {} },
    "next/headers": {
      cookies: async () => ({ set: (...args) => calls.cookies.push(args) }),
    },
    "@/server/db": {
      db: {
        insert: () => ({
          values: (row) => ({
            onConflictDoUpdate: (options) =>
              calls.profiles.push({ row, options }),
          }),
        }),
      },
    },
    "@/server/db/households": {
      listHouseholds: async (id) => {
        assert.equal(id, userId);
        return [{ id: 42 }];
      },
    },
    "@/server/db/schema": { profilesTable: { id: profileId } },
    "@/server/personal-preferences": {
      preferencesCookieName: (id) => `personal-preferences-${id}`,
    },
    "@/utils/personal-preferences": preferences,
    "@/utils/supabase/auth": { requireUser: async () => ({ id: userId }) },
    "@/utils/supabase/clients/server": {
      createSupabaseServerClient: async () => ({
        auth: {
          getUser: async () => ({
            data: {
              user: userId
                ? { email: "user@example.com", identities: [{ provider }] }
                : null,
            },
          }),
          signInWithPassword: async (values) => {
            calls.passwordVerifications.push(values);
            return { error: passwordVerificationError };
          },
          updateUser: async (values) => {
            calls.passwords.push(values);
            return { error: null };
          },
        },
      }),
    },
  };
  const actions = {};
  initializeActions((key) => {
    assert.ok(Object.hasOwn(imports, key), `Unexpected test import: ${key}`);
    return imports[key];
  }, actions);

  return { actions, calls, profileId };
}

function formData(fields) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
}

const initialState = { message: "", ok: false };

test("profile updates are scoped to the signed-in account and trim user input", async () => {
  const { actions, calls, profileId } = settingsFixture();
  const invalid = await actions.saveProfile(
    initialState,
    formData({ name: " ", handle: "carol" }),
  );
  assert.equal(invalid.ok, false);
  assert.equal(calls.profiles.length, 0);

  const saved = await actions.saveProfile(
    initialState,
    formData({
      id: "different-user",
      name: " Carol ",
      handle: " carol ",
    }),
  );
  assert.equal(saved.ok, true);
  assert.deepEqual(calls.profiles, [
    {
      row: { id: "signed-in-user", name: "Carol", handle: "carol" },
      options: { target: profileId, set: { name: "Carol", handle: "carol" } },
    },
  ]);
});

test("dashboard preferences reject nonmember households and save accepted values per account", async () => {
  const { actions, calls } = settingsFixture();
  const form = formData({
    householdId: "99",
    choreFilter: "upcoming",
    dateFormat: "dayFirst",
  });
  assert.equal(
    (await actions.savePersonalPreferences(initialState, form)).ok,
    false,
  );
  assert.equal(calls.cookies.length, 0);

  form.set("householdId", "42");
  assert.equal(
    (await actions.savePersonalPreferences(initialState, form)).ok,
    true,
  );
  assert.deepEqual(calls.cookies[0].slice(0, 2), [
    "personal-preferences-signed-in-user",
    "42|upcoming|dayFirst",
  ]);
  assert.equal(calls.cookies[0][2].httpOnly, true);
});

test("invalid preferences fall back and date formats leave the calendar day unchanged", () => {
  assert.deepEqual(
    preferences.parsePersonalPreferences("0", "constructor", "unknown"),
    {
      householdId: "",
      choreFilter: "upcoming",
      dateFormat: "us",
    },
  );
  assert.equal(
    preferences.formatDueDate("2026-01-05", "readable"),
    "Jan 5, 2026",
  );
  assert.equal(preferences.formatDueDate("2026-01-05", "us"), "01/05/2026");
  assert.equal(
    preferences.formatDueDate("2026-01-05", "dayFirst"),
    "05/01/2026",
  );
  assert.equal(preferences.formatDueDate("2026-01-05", "iso"), "2026-01-05");
});

test("email password changes verify the current password before updating", async () => {
  const { actions, calls } = settingsFixture();
  const form = formData({
    currentPassword: "old-password",
    newPassword: "new-password",
    confirmPassword: "mismatch",
  });
  assert.equal((await actions.changePassword(initialState, form)).ok, false);
  assert.equal(calls.passwordVerifications.length, 0);
  assert.equal(calls.passwords.length, 0);

  form.set("confirmPassword", "new-password");
  assert.equal((await actions.changePassword(initialState, form)).ok, true);
  assert.deepEqual(calls.passwordVerifications, [
    { email: "user@example.com", password: "old-password" },
  ]);
  assert.deepEqual(calls.passwords, [{ password: "new-password" }]);
});

test("a failed current-password check prevents a password update", async () => {
  const { actions, calls } = settingsFixture({
    passwordVerificationError: { message: "Invalid login credentials" },
  });
  const result = await actions.changePassword(
    initialState,
    formData({
      currentPassword: "wrong-password",
      newPassword: "new-password",
      confirmPassword: "new-password",
    }),
  );
  assert.deepEqual(result, {
    message: "Your Current Password Is Incorrect.",
    ok: false,
  });
  assert.equal(calls.passwords.length, 0);
});

test("signed-out and Google-only users cannot change passwords through the app", async () => {
  const form = formData({
    currentPassword: "old-password",
    newPassword: "new-password",
    confirmPassword: "new-password",
  });
  for (const options of [{ userId: null }, { provider: "google" }]) {
    const { actions, calls } = settingsFixture(options);
    assert.equal((await actions.changePassword(initialState, form)).ok, false);
    assert.equal(calls.passwords.length, 0);
  }
});
