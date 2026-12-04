"use client";

import {
  AlarmClock,
  ArrowRight,
  CalendarDays,
  ChevronDown,
  Check,
  CircleCheck,
  Circle,
  House,
  ListChecks,
  MoveHorizontal,
  Plus,
  Users,
  X,
} from "lucide-react";
import {
  dialogHeader,
  dialogIcon,
  dialogPanel,
  dialogTitle,
} from "@/components/ui/dialog-styles";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { HouseholdSidebarLink } from "@/components/household-sidebar-link";
import { PersonalSettingsLink } from "@/components/personal-settings-link";
import { dateInTimeZone } from "@/utils/household-dates";
import {
  type ChoreFilter,
  formatDueDate,
  parsePersonalPreferences,
} from "@/utils/personal-preferences";
import { getAssignmentView } from "@/utils/assignment-views";

import type { loadDashboard } from "@/server/db/dashboard";
import { markChoreComplete } from "./dashboard-actions";
import { IncomingSwap } from "./households/[householdId]/swap-controls";
import { HouseholdForm } from "./household-form";

const dashboardCardColors =
  "border-[var(--dashboard-panel-border)] bg-[var(--dashboard-panel)] dark:border-[#303030] dark:bg-[var(--dashboard-surface)] dark:bg-linear-to-b dark:from-[#161616] dark:to-[#101010]";

const dashboardGreenSurface =
  "bg-[#d1e2bf] dark:bg-[var(--dashboard-accent-surface)] dark:bg-linear-to-r dark:from-[#2b4016] dark:to-[#253a12]";

const completionWeekday = new Intl.DateTimeFormat("en", {
  weekday: "short",
  timeZone: "UTC",
});

const recurringCadences = [
  ["daily", "Daily"],
  ["weekly", "Weekly"],
  ["biweekly", "Every 2 weeks"],
  ["monthly", "Monthly"],
] as const;

type HomePageProps = Awaited<ReturnType<typeof loadDashboard>> & {
  profileName: string | null;
  initialNow: string;
  inviteCode: string;
  preferences: ReturnType<typeof parsePersonalPreferences>;
};

export default function HomePage({
  chores,
  households,
  pendingSwaps,
  incomingSwaps,
  profileName,
  initialNow,
  inviteCode,
  preferences,
}: HomePageProps) {
  const router = useRouter();
  const [selectedHousehold, setHousehold] = useState(preferences.householdId);
  const [assignmentView, setAssignmentView] = useState<ChoreFilter>(
    preferences.choreFilter,
  );
  const household = households.some(
    ({ id }) => String(id) === selectedHousehold,
  )
    ? selectedHousehold
    : "";
  const [householdMode, setHouseholdMode] = useState<"create" | "join" | null>(
    inviteCode ? "join" : null,
  );
  const [householdMessage, setHouseholdMessage] = useState("");
  const householdDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = householdDialog.current;
    if (householdMode && dialog && !dialog.open) dialog.showModal();
    if (!householdMode && dialog?.open) dialog.close();
  }, [householdMode]);

  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();
  const [now, setNow] = useState(() => new Date(initialNow));
  const firstName = profileName?.trim().split(/\s+/)[0];
  useEffect(() => {
    const updateNow = () => setNow(new Date());
    updateNow();
    const interval = setInterval(updateNow, 60_000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    // A swap accepted in another session does not invalidate this tab's router cache.
    function refreshDashboard() {
      if (document.visibilityState === "visible") router.refresh();
    }

    const interval = window.setInterval(refreshDashboard, 15_000);
    document.addEventListener("visibilitychange", refreshDashboard);
    window.addEventListener("focus", refreshDashboard);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshDashboard);
      window.removeEventListener("focus", refreshDashboard);
    };
  }, [router]);

  const todayByZone = new Map<string, string>();
  for (const { timeZone } of chores) {
    if (!todayByZone.has(timeZone)) {
      todayByZone.set(timeZone, dateInTimeZone(now, timeZone));
    }
  }

  const householdChores = chores
    .filter((chore) => !household || String(chore.householdId) === household)
    .map((chore) => {
      const today = todayByZone.get(chore.timeZone) ?? null;
      return { ...chore, today, view: getAssignmentView(chore, today) };
    })
    .sort((a, b) => {
      if (a.dueDate === null) return b.dueDate === null ? 0 : 1;
      if (b.dueDate === null) return -1;
      return a.dueDate.localeCompare(b.dueDate);
    });
  const overdueChores = householdChores.filter(
    ({ view }) => view === "overdue",
  );
  const dueTodayChores = householdChores.filter(
    ({ view, dueDate, today }) =>
      view === "upcoming" && dueDate !== null && dueDate === today,
  );
  const upcomingChores = householdChores.filter(
    ({ view, dueDate, today }) =>
      view === "upcoming" && (dueDate === null || dueDate !== today),
  );
  const completedChores = householdChores
    .filter(({ view }) => view === "completed")
    .sort(
      (a, b) =>
        (b.completedAt?.getTime() ?? 0) - (a.completedAt?.getTime() ?? 0),
    );
  const choreSections = [
    {
      id: "overdue",
      filter: "overdue",
      label: "Overdue",
      icon: AlarmClock,
      color:
        "bg-[#f1ccc5] text-[color:var(--dashboard-danger)] dark:bg-[var(--dashboard-danger-surface)]",
      chores: overdueChores,
    },
    {
      id: "due-today",
      filter: "upcoming",
      label: "Due Today",
      icon: CalendarDays,
      color:
        "bg-[#cce1b3] text-[color:var(--dashboard-highlight-text)] dark:bg-[var(--dashboard-highlight)]",
      chores: dueTodayChores,
    },
    {
      id: "upcoming",
      filter: "upcoming",
      label: "Upcoming",
      icon: CalendarDays,
      color:
        "bg-[var(--dashboard-neutral)] text-[color:var(--dashboard-secondary)]",
      chores: upcomingChores,
    },
    {
      id: "completed",
      filter: "completed",
      label: "Completed",
      icon: Check,
      color:
        "bg-[var(--dashboard-accent-surface)] text-[color:var(--dashboard-accent)]",
      chores: completedChores,
    },
  ];
  const visibleSections = choreSections.filter(
    ({ chores, filter }) =>
      chores.length > 0 &&
      (assignmentView === "all"
        ? filter !== "completed"
        : filter === assignmentView),
  );

  const recurringChores = new Map<number, (typeof householdChores)[number]>();
  for (const chore of householdChores) {
    if (chore.status === "active" && chore.recurrence !== "one_time") {
      recurringChores.set(chore.choreId, chore);
    }
  }
  const recurringSchedule = recurringCadences.flatMap(([recurrence, label]) => {
    const rows = new Map<string, string[]>();
    for (const chore of recurringChores.values()) {
      if (chore.recurrence !== recurrence) continue;
      const pill =
        recurrence === "weekly" && chore.nextDueDate
          ? `${label} (${completionWeekday.format(new Date(chore.nextDueDate))})`
          : label;
      const names = rows.get(pill) ?? [];
      names.push(chore.name);
      rows.set(pill, names);
    }
    return [...rows].map(([label, names]) => ({ label, names }));
  });
  const completionsThisWeek = completedChores.filter(
    ({ completedAt, timeZone, today }) => {
      if (!completedAt || !today) return false;
      const monday = new Date(`${today}T00:00:00Z`);
      monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
      const completionDay = dateInTimeZone(completedAt, timeZone);
      return (
        completionDay >= monday.toISOString().slice(0, 10) &&
        completionDay <= today
      );
    },
  ).length;
  const selectedHouseholdName = households.find(
    ({ id }) => String(id) === household,
  )?.name;

  function finishChore(id: number) {
    setError("");
    startSaving(async () => {
      try {
        if (await markChoreComplete(id)) return;
      } catch {
        // Keep the assignment visible when the write fails.
      }
      setError("Couldn’t Complete This Chore. Please Try Again.");
    });
  }

  return (
    <main className="chore-dashboard min-h-full rounded-t-[1.75rem] bg-[var(--dashboard-background)] px-4 py-6 text-[color:var(--dashboard-foreground)] sm:px-8 sm:py-10">
      <div className="grid min-w-0 gap-6 lg:h-[max(40rem,calc(100dvh-9rem))] lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
        <nav
          aria-label="Dashboard"
          className="flex flex-wrap items-start gap-2 border-b border-[var(--dashboard-border)] pb-4 lg:sticky lg:top-4 lg:flex-col lg:border-r lg:border-b-0 lg:pr-5 lg:pb-0"
        >
          <a
            href="#chores-title"
            className="flex items-center gap-2 rounded-xl bg-[var(--dashboard-accent-surface)] px-3 py-2.5 text-sm font-semibold text-[color:var(--dashboard-accent)] hover:bg-[var(--dashboard-highlight)] focus-visible:outline-2 lg:w-full"
          >
            <ListChecks size={19} aria-hidden="true" /> Chores
          </a>
          <HouseholdSidebarLink households={households} />
          <PersonalSettingsLink />
        </nav>

        <div className="min-w-0 lg:flex lg:min-h-0 lg:flex-col">
          <section
            aria-labelledby="dashboard-title"
            className="relative isolate shrink-0 overflow-hidden rounded-[1.75rem] border border-[var(--dashboard-hero-border)] bg-[var(--dashboard-hero)] px-6 py-10 text-[color:var(--dashboard-foreground)] sm:px-10 sm:py-14"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_95%_45%,var(--dashboard-hero-glow),transparent_58%),linear-gradient(115deg,var(--dashboard-hero-start),var(--dashboard-hero-end))]"
            />
            <div className="relative max-w-xl">
              <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-[var(--dashboard-accent)]/30 bg-[var(--dashboard-accent)]/10 px-3 py-1.5 text-sm font-semibold text-[color:var(--dashboard-accent)]">
                <House size={17} aria-hidden="true" /> Your Chore Dashboard
              </p>
              <h1
                id="dashboard-title"
                className="text-4xl leading-[1.02] font-bold tracking-[-0.055em] [overflow-wrap:anywhere] sm:text-6xl xl:text-7xl"
              >
                {firstName ? `Welcome Home, ${firstName}.` : "Welcome Home."}
              </h1>
              <p className="mt-4 max-w-sm text-base leading-relaxed text-[color:var(--dashboard-secondary)] sm:text-lg">
                See What’s Due Across Your Households and Check Off Chores as
                You Go.
              </p>
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 right-[7%] hidden size-64 -translate-y-1/2 place-items-center rounded-full border border-[var(--dashboard-accent)]/25 xl:grid"
            >
              <div className="absolute inset-5 rounded-full border border-dashed border-[var(--dashboard-accent)]/30" />
              <div className="absolute inset-10 rounded-full border border-[var(--dashboard-accent)]/25" />
              <div className="relative grid size-28 rotate-12 place-items-center rounded-[1.75rem] bg-[#c8ff59] text-[#161c10] shadow-[0_0_40px_var(--dashboard-shadow)]">
                <ListChecks size={58} strokeWidth={1.6} />
              </div>
            </div>
          </section>

          <div className="mt-6 grid items-start gap-5 lg:[container-type:size] lg:min-h-0 lg:flex-1 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <section
              aria-labelledby="chores-title"
              className={`rounded-2xl border p-4 sm:p-6 lg:flex lg:max-h-[max(100cqh,24rem)] lg:flex-col ${dashboardCardColors}`}
            >
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
                <h2
                  id="chores-title"
                  tabIndex={-1}
                  className="scroll-mt-4 text-2xl font-semibold tracking-tight"
                >
                  Chores
                </h2>
                <div className="relative min-w-0">
                  <select
                    aria-label="Filter Chores by Household"
                    value={household}
                    onChange={(event) => setHousehold(event.target.value)}
                    className="max-w-full appearance-none rounded-lg border border-[var(--dashboard-control-border)] bg-[var(--dashboard-background)] py-2 pr-9 pl-3 text-sm font-medium text-[color:var(--dashboard-control-text)] focus-visible:outline-2 focus-visible:outline-[var(--dashboard-accent)]"
                  >
                    <option value="">All Households</option>
                    {households.map(({ id, name }) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    size={16}
                    className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[color:var(--dashboard-muted)]"
                  />
                </div>
              </div>
              <div
                className="mt-4 flex shrink-0 flex-wrap gap-2"
                role="group"
                aria-label="Assignment views"
              >
                {(
                  [
                    ["all", "All Open"],
                    ["overdue", "Overdue"],
                    ["upcoming", "Today & Upcoming"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={assignmentView === value}
                    onClick={() => setAssignmentView(value)}
                    className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[var(--dashboard-accent)] ${
                      assignmentView === value
                        ? "border-[var(--dashboard-accent)] bg-[var(--dashboard-accent-surface)] text-[color:var(--dashboard-accent)]"
                        : "border-[var(--dashboard-control-border)] bg-[var(--dashboard-background)] text-[color:var(--dashboard-muted)] hover:bg-[var(--dashboard-inset)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {error && (
                <p
                  role="alert"
                  className="mt-3 shrink-0 text-sm text-[color:var(--dashboard-danger)]"
                >
                  {error}
                </p>
              )}
              <div
                role="region"
                aria-label="Chore assignments"
                tabIndex={visibleSections.length > 0 ? 0 : undefined}
                className="mt-5 grid gap-4 rounded-md focus-visible:outline-2 focus-visible:outline-[var(--dashboard-accent)] lg:min-h-0 lg:overflow-y-auto lg:pr-2"
              >
                {visibleSections.length === 0 && (
                  <p className="text-sm text-[color:var(--dashboard-muted)]">
                    No chores assigned
                  </p>
                )}
                {visibleSections.map(
                  ({ id, label, icon: Icon, color, chores }) => (
                    <section key={id} aria-labelledby={`chores-${id}-title`}>
                      <h3
                        id={`chores-${id}-title`}
                        className={`flex items-center gap-2 rounded-lg px-3 py-2 font-semibold ${color}`}
                      >
                        <Icon size={18} aria-hidden="true" />
                        {label} ({chores.length})
                      </h3>
                      <ul className="divide-y divide-[var(--dashboard-divider)]">
                        {chores.map(
                          ({
                            assignmentId,
                            name,
                            household: householdName,
                            assignee,
                            dueDate,
                            completed,
                            completedAt,
                            timeZone,
                          }) => {
                            return (
                              <li
                                key={assignmentId}
                                className="flex items-center gap-3 py-3.5"
                              >
                                {completed ? (
                                  <span
                                    aria-label="Completed"
                                    className="grid size-10 shrink-0 place-items-center rounded-full text-[color:var(--dashboard-accent)]"
                                  >
                                    <Check size={21} aria-hidden="true" />
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    aria-label={`Complete ${name}`}
                                    disabled={saving}
                                    onClick={() => finishChore(assignmentId)}
                                    className="grid size-10 shrink-0 place-items-center rounded-full text-[color:var(--dashboard-accent)] focus-visible:outline-2 focus-visible:outline-[var(--dashboard-accent)] enabled:cursor-pointer enabled:hover:bg-[var(--dashboard-accent-surface)]"
                                  >
                                    <Circle size={20} aria-hidden="true" />
                                  </button>
                                )}
                                <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                                  <div className="min-w-0 [overflow-wrap:anywhere]">
                                    <p
                                      className={`font-semibold ${completed ? "text-[color:var(--dashboard-muted)]" : ""}`}
                                    >
                                      {name}
                                    </p>
                                    <p className="text-sm text-[color:var(--dashboard-muted)]">
                                      {householdName}
                                    </p>
                                    <p className="text-sm text-[color:var(--dashboard-muted)]">
                                      {completed
                                        ? `Completed by ${assignee ?? "Unassigned"}`
                                        : assignee
                                          ? `Assigned to ${assignee}`
                                          : "Unassigned"}
                                    </p>
                                    {completed ? (
                                      completedAt && (
                                        <p className="text-sm text-[color:var(--dashboard-muted)]">
                                          Completed{" "}
                                          <time
                                            dateTime={completedAt.toISOString()}
                                          >
                                            {formatDueDate(
                                              dateInTimeZone(
                                                completedAt,
                                                timeZone,
                                              ),
                                              preferences.dateFormat,
                                            )}
                                          </time>
                                        </p>
                                      )
                                    ) : (
                                      <p
                                        className={`text-sm ${id === "overdue" ? "text-[color:var(--dashboard-danger)]" : id === "due-today" ? "text-[color:var(--dashboard-accent)]" : "text-[color:var(--dashboard-muted)]"}`}
                                      >
                                        {dueDate ? (
                                          <>
                                            {id === "overdue"
                                              ? "Overdue · "
                                              : id === "due-today"
                                                ? "Due Today · "
                                                : "Due "}
                                            <time dateTime={dueDate}>
                                              {formatDueDate(
                                                dueDate,
                                                preferences.dateFormat,
                                              )}
                                            </time>
                                          </>
                                        ) : (
                                          "No Due Date"
                                        )}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </li>
                            );
                          },
                        )}
                      </ul>
                    </section>
                  ),
                )}
              </div>
            </section>

            <div className="grid min-w-0 gap-4">
              <section
                aria-labelledby="recurring-schedule-title"
                className={`min-w-0 rounded-[1.25rem] border px-4 pt-4 pb-5 sm:px-5 ${dashboardCardColors}`}
              >
                <div className="flex min-h-8 items-center gap-4">
                  <CalendarDays
                    size={30}
                    className="shrink-0"
                    aria-hidden="true"
                  />
                  <h2
                    id="recurring-schedule-title"
                    className="min-w-0 text-[1.375rem] leading-7 font-bold tracking-[-0.025em]"
                  >
                    Recurring Schedule
                    {selectedHouseholdName && (
                      <span className="ml-1.5 text-base font-normal tracking-normal [overflow-wrap:anywhere]">
                        ({selectedHouseholdName})
                      </span>
                    )}
                  </h2>
                </div>
                {recurringSchedule.length === 0 ? (
                  <p className="mt-3 text-sm text-[color:var(--dashboard-muted)]">
                    No active recurring chores.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-[var(--dashboard-divider)] border-y border-[var(--dashboard-divider)] dark:divide-[#3b3b3b] dark:border-[#3b3b3b]">
                    {recurringSchedule.map(({ label, names }) => (
                      <li
                        key={label}
                        className="grid grid-cols-[minmax(0,35%)_minmax(0,1fr)] items-center gap-3.5 py-[5px] text-[0.9375rem] leading-5"
                      >
                        <span
                          className={`rounded-[0.7rem] px-3 py-1.5 font-bold [overflow-wrap:anywhere] text-[color:var(--dashboard-highlight-text)] dark:text-[#f5faee] ${dashboardGreenSurface}`}
                        >
                          {label}
                        </span>
                        <span className="[overflow-wrap:anywhere]">
                          {names.join(", ")}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section
                aria-labelledby="recent-completions-title"
                className={`min-w-0 rounded-[1.25rem] border px-4 py-4 ${dashboardCardColors}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <h2
                    id="recent-completions-title"
                    className="flex min-w-0 items-center gap-3 text-xl leading-tight font-bold tracking-tight"
                  >
                    <CircleCheck
                      size={28}
                      className="shrink-0 text-[color:var(--dashboard-accent)]"
                      aria-hidden="true"
                    />
                    Recent Completions
                  </h2>
                  <span className="text-sm text-[color:var(--dashboard-muted)]">
                    This week ({completionsThisWeek})
                  </span>
                </div>
                {completedChores.length === 0 ? (
                  <p className="mt-3 text-sm text-[color:var(--dashboard-muted)]">
                    No completed chores.
                  </p>
                ) : (
                  <ul className="mt-4 border-y border-[var(--dashboard-divider)] dark:border-[#3b3b3b]">
                    {completedChores
                      .slice(0, 3)
                      .map(
                        ({
                          assignmentId,
                          name,
                          completedAt,
                          timeZone,
                          today,
                        }) => {
                          const day = completedAt
                            ? dateInTimeZone(completedAt, timeZone)
                            : null;
                          const fullDate = day
                            ? formatDueDate(day, preferences.dateFormat)
                            : null;
                          const daysAgo =
                            day && today
                              ? (Date.parse(today) - Date.parse(day)) /
                                86_400_000
                              : Infinity;
                          return (
                            <li
                              key={assignmentId}
                              className="grid grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-3"
                            >
                              <span className="grid size-5 place-items-center rounded-full bg-[var(--dashboard-accent)] text-[color:var(--dashboard-background)] dark:bg-[#a7ff36]">
                                <Check
                                  size={14}
                                  strokeWidth={3}
                                  aria-hidden="true"
                                />
                              </span>
                              <div className="flex min-h-11 min-w-0 items-center gap-2 border-b border-[var(--dashboard-divider)] py-2 text-sm dark:border-[#3b3b3b] [li:last-child>&]:border-b-0">
                                <span className="min-w-0 flex-1 [overflow-wrap:anywhere] line-through">
                                  {name}
                                </span>
                                {day && fullDate && (
                                  <time
                                    dateTime={day}
                                    title={fullDate}
                                    className="ml-auto shrink-0 text-right text-[color:var(--dashboard-secondary)]"
                                  >
                                    {daysAgo >= 0 && daysAgo < 7
                                      ? completionWeekday.format(new Date(day))
                                      : fullDate}
                                  </time>
                                )}
                              </div>
                            </li>
                          );
                        },
                      )}
                  </ul>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAssignmentView("completed");
                    document.getElementById("chores-title")?.focus();
                  }}
                  className="mt-4 inline-flex min-h-10 items-center gap-2 text-base font-medium text-[color:var(--dashboard-accent)] hover:underline focus-visible:outline-2"
                >
                  View all completions{" "}
                  <ArrowRight size={20} aria-hidden="true" />
                </button>
              </section>
            </div>

            <div className="grid min-w-0 gap-4">
              <section
                aria-labelledby="households-title"
                className={`rounded-2xl border p-4 ${dashboardCardColors}`}
              >
                <h2
                  id="households-title"
                  tabIndex={-1}
                  className="scroll-mt-4 text-xl font-semibold tracking-tight"
                >
                  My Households
                </h2>
                {households.length === 0 && (
                  <p className="mt-1 text-sm text-[color:var(--dashboard-secondary)]">
                    You Haven’t Joined a Household Yet.
                  </p>
                )}
                <ul className="space-y-2 not-empty:mt-3">
                  {households.map(({ id, name, role }) => (
                    <li key={id}>
                      <a
                        href={`/households/${id}`}
                        className="flex w-full items-center gap-3 rounded-xl p-2 hover:bg-[var(--dashboard-background)] focus-visible:outline-2 focus-visible:outline-[var(--dashboard-accent)]"
                      >
                        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--dashboard-accent-surface)] text-[color:var(--dashboard-accent)]">
                          <House size={19} aria-hidden="true" />
                        </span>
                        <span>
                          <span className="block font-semibold [overflow-wrap:anywhere]">
                            {name}
                          </span>
                          <span className="block text-sm text-[color:var(--dashboard-muted)]">
                            {role === "admin" ? "Admin" : "Member"}
                          </span>
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-2">
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-controls="household-dialog"
                    onClick={() => {
                      setHouseholdMessage("");
                      setHouseholdMode("create");
                    }}
                    className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#d8fc43] px-3 py-2 text-sm font-semibold text-[#161c10] hover:brightness-90 focus-visible:outline-2"
                  >
                    <Plus size={18} aria-hidden="true" />
                    Create Household
                  </button>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-controls="household-dialog"
                    onClick={() => {
                      setHouseholdMessage("");
                      setHouseholdMode("join");
                    }}
                    className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--dashboard-muted)] bg-transparent px-3 py-2 text-sm font-semibold text-[color:var(--dashboard-foreground)] hover:brightness-90 focus-visible:outline-2"
                  >
                    <Users size={18} aria-hidden="true" />
                    Join Household
                  </button>
                </div>
                <dialog
                  ref={householdDialog}
                  id="household-dialog"
                  aria-labelledby="household-dialog-title"
                  onClose={() => setHouseholdMode(null)}
                  className={dialogPanel}
                >
                  {householdMode && (
                    <>
                      <div className={dialogHeader}>
                        <div className="flex min-w-0 items-center gap-4">
                          <span className={dialogIcon}>
                            {householdMode === "create" ? (
                              <Plus size={25} aria-hidden="true" />
                            ) : (
                              <Users size={23} aria-hidden="true" />
                            )}
                          </span>
                          <h2
                            id="household-dialog-title"
                            className={dialogTitle}
                          >
                            {householdMode === "create"
                              ? "Create Household"
                              : "Join Household"}
                          </h2>
                        </div>
                        <button
                          type="button"
                          aria-label="Close"
                          onClick={() => setHouseholdMode(null)}
                          className="shrink-0 cursor-pointer rounded-full border border-[var(--dashboard-control-border)] bg-[var(--dashboard-surface)] p-2 hover:bg-[var(--dashboard-accent-surface)] focus-visible:outline-2"
                        >
                          <X size={20} aria-hidden="true" />
                        </button>
                      </div>
                      <HouseholdForm
                        key={householdMode}
                        mode={householdMode}
                        inviteCode={inviteCode}
                        onSuccess={(message) => {
                          setHouseholdMode(null);
                          setHouseholdMessage(message);
                        }}
                      />
                    </>
                  )}
                </dialog>
                {householdMessage && (
                  <p
                    role="status"
                    className="mt-3 text-sm [overflow-wrap:anywhere]"
                  >
                    {householdMessage}
                  </p>
                )}
              </section>

              <section
                aria-labelledby="swaps-title"
                className={`flex items-start gap-3 rounded-2xl border border-[var(--dashboard-notice-border)] p-4 sm:p-5 ${dashboardGreenSurface}`}
              >
                <MoveHorizontal
                  className="mt-0.5 shrink-0 text-[color:var(--dashboard-accent)]"
                  size={21}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <h2 id="swaps-title" className="font-semibold">
                    Chore Swaps
                  </h2>
                  <p className="mt-0.5 text-sm text-[color:var(--dashboard-muted)]">
                    {pendingSwaps === 0
                      ? "No Pending Swap Requests."
                      : `${pendingSwaps} Pending ${pendingSwaps === 1 ? "Request" : "Requests"}.`}
                  </p>
                  {incomingSwaps.length > 0 && (
                    <ul
                      aria-label="Incoming swap requests"
                      className="mt-2 divide-y divide-[var(--dashboard-divider)]"
                    >
                      {incomingSwaps.map((swap) => (
                        <IncomingSwap
                          key={swap.id}
                          householdId={swap.householdId}
                          swap={swap}
                        />
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
