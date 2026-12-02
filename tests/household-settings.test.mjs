import assert from "node:assert/strict";
import { test } from "node:test";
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
