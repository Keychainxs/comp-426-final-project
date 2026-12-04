import assert from "node:assert/strict";
import { test } from "node:test";
import { createJiti } from "jiti";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";

const load = createJiti(import.meta.url, {
  tsconfigPaths: true,
  fsCache: false,
  jsx: { runtime: "automatic" },
});
const { default: HomePage } = load("../app/home-page.tsx");
const { parsePersonalPreferences } = load("../utils/personal-preferences.ts");

const chores = [
  {
    name: "Take out trash",
    nextDueDate: "2031-01-05",
    dueDate: "2031-01-02",
    householdId: 1,
    timeZone: "UTC",
  },
  {
    name: "Wipe counters",
    dueDate: "2031-01-01",
    householdId: 1,
    timeZone: "UTC",
  },
  {
    name: "Load dishwasher",
    recurrence: "daily",
    dueDate: "2031-01-02",
    householdId: 2,
    timeZone: "America/New_York",
  },
  {
    name: "Clean sink",
    dueDate: "2031-01-01",
    householdId: 1,
    timeZone: "UTC",
    completed: true,
    completedAt: new Date("2031-01-01T16:00:00Z"),
    status: "archived",
  },
].map((chore, index) => ({
  choreId: index + 1,
  assignmentId: index + 1,
  household: chore.householdId === 1 ? "Maple House" : "Oak House",
  assignedTo: "alex",
  assignee: "Alex",
  completed: false,
  recurrence: "weekly",
  status: "active",
  completedAt: null,
  ...chore,
}));

function renderDashboard(householdId, filter, incomingSwaps = []) {
  return renderToStaticMarkup(
    createElement(
      AppRouterContext.Provider,
      { value: {} },
      createElement(HomePage, {
        chores,
        households: [
          { id: 1, name: "Maple House", role: "admin" },
          { id: 2, name: "Oak House", role: "member" },
        ],
        pendingSwaps: incomingSwaps.length,
        incomingSwaps,
        profileName: "Alex",
        inviteCode: "",
        initialNow: "2031-01-02T01:00:00Z",
        preferences: parsePersonalPreferences(householdId, filter, "iso"),
      }),
    ),
  );
}

test("open chores render in section order using each household's local date", () => {
  const html = renderDashboard();
  const headings = [
    ...html.matchAll(/<h3[^>]*id="chores-[^"]+"[^>]*>.*?<\/svg>([^<]+)<\/h3>/g),
  ];
  assert.deepEqual(
    headings.map(([, label]) => label),
    ["Overdue (1)", "Due Today (1)", "Upcoming (1)"],
  );
  assert.match(
    html,
    /Overdue \(1\)[\s\S]*?aria-label="Complete Wipe counters"/,
  );
  assert.match(
    html,
    /Due Today \(1\)[\s\S]*?aria-label="Complete Take out trash"/,
  );
  assert.match(
    html,
    /Upcoming \(1\)[\s\S]*?aria-label="Complete Load dishwasher"/,
  );
  assert.doesNotMatch(html, /Completed \(1\)/);
});

test("household and assignment filters keep counts and visible rows in sync", () => {
  const filtered = renderDashboard("1", "upcoming");
  assert.match(filtered, /Due Today \(1\)/);
  assert.doesNotMatch(filtered, /id="chores-upcoming-title"/);
  assert.doesNotMatch(
    filtered,
    /aria-label="Complete (Wipe counters|Load dishwasher)"/,
  );

  const empty = renderDashboard("2", "overdue");
  assert.match(empty, />No chores assigned</);
  assert.doesNotMatch(empty, /id="chores-(overdue|due-today|upcoming)-title"/);

  const completed = renderDashboard("1", "completed");
  assert.match(completed, /Completed \(1\)[\s\S]*?Clean sink/);
  assert.doesNotMatch(completed, /aria-label="Complete |chores-overdue-title/);
});

test("the middle panels show the selected household's active schedule and recent completions", () => {
  const html = renderDashboard("1", "all");
  assert.match(
    html,
    /id="chores-title"[\s\S]*id="recurring-schedule-title"[\s\S]*id="recent-completions-title"[\s\S]*id="households-title"/,
  );
  const schedule = html.match(
    /<section aria-labelledby="recurring-schedule-title"[\s\S]*?<\/section>/,
  )?.[0];
  assert.ok(schedule);
  assert.match(schedule, /Maple House[\s\S]*Weekly \(Sun\)[\s\S]*Take out trash/);
  assert.doesNotMatch(schedule, /Load dishwasher|Clean sink/);
  assert.match(
    html,
    /Recent Completions[\s\S]*This week \(1\)[\s\S]*Clean sink/,
  );
});

test("incoming swaps in the dashboard show both chores and the response buttons", () => {
  const html = renderDashboard("", "all", [{
    id: 7, householdId: 1, status: "pending",
    requesterId: "mila", recipientId: "alex", requesterName: "Mila", recipientName: "Alex",
    offeredChore: "Sweep", offeredDueDate: "2031-01-01",
    wantedChore: "Mop", wantedDueDate: "2031-01-02",
  }]);
  assert.match(html, /aria-label="Incoming swap requests"[\s\S]*Mila[\s\S]*Sweep[\s\S]*Mop[\s\S]*>Accept<[\s\S]*>Decline</);
});
