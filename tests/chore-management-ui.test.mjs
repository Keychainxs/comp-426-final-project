import assert from "node:assert/strict";
import { test } from "node:test";
import { createJiti } from "jiti";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";

const load = createJiti(import.meta.url, {
  tsconfigPaths: true,
  jsx: { runtime: "automatic" },
});
const { ChoreForm, ChoreManager } = load(
  "../app/households/[householdId]/chore-manager.tsx",
);
const chore = {
  id: 11,
  name: "Mop",
  description: "Kitchen floor",
  nextDueDate: "2031-01-01",
  recurrence: "biweekly",
  pointValue: 4,
  status: "active",
};
function renderList(status, isAdmin) {
  return renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: {} },
      createElement(ChoreManager, {
        householdId: 2,
        chores: [{ ...chore, status }],
        isAdmin,
        dateFormat: "iso",
      }),
    ),
  );
}
test("the same form has all five fields and uses stored details for editing", () => {
  for (const item of [undefined, chore]) {
    const html = renderToStaticMarkup(
      createElement(ChoreForm, { chore: item, pending: false }),
    );
    for (const field of [
      "name",
      "description",
      "nextDueDate",
      "recurrence",
      "pointValue",
    ]) {
      assert.match(html, new RegExp(`name="${field}"`));
    }
    assert.match(
      html,
      item ? /value="biweekly" selected/ : /value="weekly" selected/,
    );
    if (item)
      for (const value of ["Mop", "Kitchen floor", "2031-01-01", 'value="4"'])
        assert.ok(html.includes(value));
  }
});
test("members see chore details and the available actions for each status", () => {
  const active = renderList("active", false);
  for (const label of [
    "Every two weeks",
    "4 points",
    "Active",
    "Edit",
    "Pause",
    "Archive",
  ])
    assert.ok(active.includes(label));
  assert.doesNotMatch(active, />Add chore<|>Delete<|>Resume</);
  const paused = renderList("paused", false);
  assert.match(paused, />Paused</);
  assert.match(paused, />Resume</);
  assert.doesNotMatch(paused, />Pause</);
  const archived = renderList("archived", false);
  assert.match(archived, />Archived</);
  assert.doesNotMatch(archived, />Pause<|>Resume<|>Archive<|>Delete</);
  const admin = renderList("archived", true);
  assert.match(admin, />Add chore</);
  assert.match(admin, />Delete</);
});
