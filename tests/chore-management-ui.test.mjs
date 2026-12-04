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
const { SwapRequests } = load(
  "../app/households/[householdId]/swap-controls.tsx",
);
const chore = {
  id: 11,
  name: "Mop",
  description: "Kitchen floor",
  nextDueDate: "2031-01-01",
  recurrence: "biweekly",
  pointValue: 4,
  status: "active",
  rotationOrder: [],
};
function renderList(status, isAdmin, latestAssignment, overdueAssignments = [], swapTarget, ownAssignments = []) {
  return renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: {} },
      createElement(ChoreManager, {
        householdId: 2,
        chores: [{ ...chore, status, latestAssignment, overdueAssignments, swapTarget }],
        isAdmin,
        ownAssignments,
        members: [{ id: "julian", name: "Julian", isAway: false }],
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
test("members see chore details and only admins see management actions", () => {
  for (const status of ["active", "paused", "archived"]) {
    const member = renderList(status, false);
    assert.match(member, /Every two weeks/);
    assert.match(member, /4 points/);
    assert.match(member, new RegExp(status, "i"));
    assert.doesNotMatch(member, /aria-label="Add chore"|>(Edit|Pause|Resume|Archive|Delete)</);
  }

  const active = renderList("active", true);
  assert.match(active, /<button[^>]*aria-label="Add chore"[^>]*><svg/);
  assert.match(active, /id="chores-title"[^>]*><svg/);
  assert.doesNotMatch(active, /aria-expanded=/);
  assert.match(active, />Edit</);
  assert.match(active, />Pause</);
  assert.match(active, />Archive</);
  assert.match(active, />Delete</);
  const paused = renderList("paused", true);
  assert.match(paused, />Resume</);
  assert.doesNotMatch(paused, />Pause</);
  const archived = renderList("archived", true);
  assert.doesNotMatch(archived, />Pause<|>Resume<|>Archive</);
});

test("household chores show the assignee and latest assignment status", () => {
  const assignment = { id: 42, assigneeId: "mila", assignee: "Mila", dueDate: "2031-01-02" };
  for (const [completed, label] of [[false, "Incomplete"], [true, "Completed"]]) {
    const html = renderList("active", false, { ...assignment, completed });
    assert.match(html, new RegExp(`>Mila</span><span[^>]*>${label}</span>`));
    assert.match(html, /<time dateTime="2031-01-02">2031-01-02<\/time>/);
  }
  assert.match(renderList("active", false), />No assignment yet</);
});

test("only admins can assign an open chore or edit its rotation from the chore row", () => {
  const assignment = { id: 42, assigneeId: null, assignee: null, completed: false, dueDate: null };
  const member = renderList("active", false, assignment);
  assert.doesNotMatch(member, />Assign<|>Set rotation</);
  const admin = renderList("active", true, assignment);
  assert.match(admin, />Assign</);
  assert.match(admin, />Set rotation</);
  const assigned = renderList("active", true, { ...assignment, assigneeId: "mila" });
  assert.match(assigned, />Reassign</);
  for (const [status, isAdmin, completed] of [
    ["active", false, false],
    ["paused", true, false],
    ["archived", true, false],
    ["active", true, true],
  ]) {
    const html = renderList(status, isAdmin, { ...assignment, assigneeId: "mila", completed });
    assert.doesNotMatch(html, />Assign<|>Reassign</);
  }
});

test("an overdue assignment stays visible on the chore row even if a newer cycle exists", () => {
  const latest = { id: 43, assigneeId: "mila", assignee: "Mila", completed: false, dueDate: "2031-01-15" };
  const html = renderList("active", false, latest, [{ id: 42, dueDate: "2031-01-01" }]);
  assert.match(html, /aria-label="Your overdue assignments"[\s\S]*Overdue[\s\S]*Assigned to you/);
  assert.match(html, /Assignment due <time dateTime="2031-01-15"/);
  assert.doesNotMatch(renderList("active", false, latest), /aria-label="Your overdue assignments"/);
});

test("members can request a swap when they have a chore to offer", () => {
  const target = { id: 42, dueDate: "2031-01-02", requested: false };
  const offered = [{ id: 41, name: "Sweep", dueDate: "2031-01-01" }];
  assert.match(renderList("active", false, undefined, [], target, offered), />Request swap</);
  assert.doesNotMatch(renderList("active", false, undefined, [], target), />Request swap</);
  assert.match(renderList("active", false, undefined, [], { ...target, requested: true }, offered), />Swap requested</);
});

test("answered swaps do not appear in the household swap panel", () => {
  const html = renderToStaticMarkup(
    createElement(SwapRequests, {
      householdId: 2,
      viewerId: "julian",
      swaps: [
        { id: 1, status: "accepted", requesterId: "julian", recipientId: "mila", offeredChore: "Old offer" },
        { id: 2, status: "declined", requesterId: "mila", recipientId: "julian", offeredChore: "Old request" },
      ],
    }),
  );
  assert.match(html, /No pending swap requests/);
  assert.doesNotMatch(html, /Old offer|Old request|Recent/);
});
