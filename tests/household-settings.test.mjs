import assert from "node:assert/strict";
import { test } from "node:test";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { createJiti } from "jiti";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const load = createJiti(import.meta.url, {
  tsconfigPaths: true,
  jsx: { runtime: "automatic" },
});
const { HouseholdSettings } = load(
  "../app/households/[householdId]/household-settings.tsx",
);

const { HouseholdForm } = load("../app/household-form.tsx");
const { dialogActions, dialogBody, dialogHeader, dialogInput, dialogPanel, dialogTitle } =
  load("../components/ui/dialog-styles.ts");

const members = [
  { id: "admin", name: "Alex", role: "admin" },
  { id: "member", name: "Bailey", role: "member" },
];

function renderSettings({ isAdmin, roster = members }) {
  return renderToStaticMarkup(
    createElement(HouseholdSettings, {
      householdId: 42,
      name: "Apt 4B",
      timeZone: "UTC",
      isAdmin,
      canLeave:
        !isAdmin || roster.filter(({ role }) => role === "admin").length > 1,
      inviteCode: isAdmin ? "sample-invite" : null,
      members: roster,
    }),
  );
}

test("Members is a collapsed inline section before Invites in the scrollable dialog", () => {
  const html = renderSettings({ isAdmin: true });

  assert.match(html, /<dialog\b[^>]*\boverflow-auto\b/);
  assert.match(
    html,
    /<details\b(?![^>]*\sopen(?:=|\s|>))[^>]*><summary[^>]*dashboard-accent[^>]*>Members[\s\S]*?<\/details>[\s\S]*?>Invites<\/h3>/,
  );
  assert.doesNotMatch(html, /View Members|href="#members-title"/);
});

test("members can see each saved role without seeing role-change actions", () => {
  const html = renderSettings({ isAdmin: false });

  assert.match(html, />Alex<\/p><p[^>]*>Admin<\/p>/);
  assert.match(html, />Bailey<\/p><p[^>]*>Member<\/p>/);
  assert.doesNotMatch(html, />Make (?:Admin|Member)<\/button>/);
});

test("admins see promotion and demotion actions while the sole admin is protected", () => {
  const soleAdmin = renderSettings({ isAdmin: true });
  assert.match(soleAdmin, /aria-label="Make Bailey Admin"/);
  assert.match(soleAdmin, />Only Admin<\/span>/);
  assert.doesNotMatch(soleAdmin, /aria-label="Make Alex Member"/);

  const multipleAdmins = renderSettings({
    isAdmin: true,
    roster: [...members, { id: "other-admin", name: "Casey", role: "admin" }],
  });
  assert.match(multipleAdmins, /aria-label="Make Alex Member"/);
  assert.match(multipleAdmins, /aria-label="Make Casey Member"/);
});

test("settings uses the shared dialog layout and keeps destructive actions distinct", () => {
  const html = renderSettings({
    isAdmin: true,
    roster: [...members, { id: "other-admin", name: "Casey", role: "admin" }],
  });

  assert.ok(html.includes(`class="${dialogPanel}"`));
  assert.ok(html.includes(`class="${dialogHeader}"`));
  assert.ok(html.includes(`class="${dialogTitle}">Household Settings</h2>`));
  assert.ok(html.includes(`class="${dialogActions}"`));

  assert.match(
    html,
    /<button[^>]*class="[^"]*bg-\[#d8fc43\][^"]*"[^>]*>Save Name<\/button>/,
  );
  for (const label of ["Leave Household", "Delete Household"]) {
    const button = html.match(new RegExp(`<button[^>]*>${label}</button>`));
    assert.ok(button, `${label} button should be present`);
    assert.match(button[0], /\bbg-destructive\b/);
    assert.match(button[0], /\bmin-h-11\b/);
  }
});

test("create and join render the shared form styles with their own labels", () => {
  for (const [mode, label, action] of [
    ["create", "Household Name", "Create Household"],
    ["join", "Invite Link or Code", "Join Household"],
  ]) {
    const html = renderToStaticMarkup(
      createElement(
        AppRouterContext.Provider,
        { value: { refresh() {} } },
        createElement(HouseholdForm, {
          mode,
          inviteCode: "sample-invite",
          onSuccess() {},
        }),
      ),
    );

    assert.ok(html.includes(`class="grid gap-3 ${dialogBody}"`));
    for (const className of dialogInput.split(" ")) {
      assert.ok(html.match(/<input[^>]*>/)?.[0].includes(className));
    }
    assert.ok(html.includes(`for="household-input">${label}</label>`));
    const button = html.match(/<button[^>]*>[^<]*<\/button>/)?.[0];
    assert.ok(button);
    assert.match(button, /\bbg-\[#d8fc43\]/);
    assert.ok(button.endsWith(`>${action}</button>`));
  }
});
