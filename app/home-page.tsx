"use client";

import {
  AlarmClock,
  CalendarDays,
  ChevronDown,
  Check,
  Circle,
  ClipboardList,
  House,
  ListChecks,
  MoveHorizontal,
  Plus,
  Users,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { HouseholdSidebarLink } from "@/components/household-sidebar-link";
import { PersonalSettingsLink } from "@/components/personal-settings-link";
import { dateInTimeZone } from "@/utils/household-dates";
import {
  formatDueDate,
  parsePersonalPreferences,
} from "@/utils/personal-preferences";
import {
  getAssignmentView,
  type AssignmentView,
} from "@/utils/assignment-views";
import { api } from "@/utils/trpc/api";

import type { loadDashboard } from "@/server/db/dashboard";
import { assignChore, markChoreComplete } from "./dashboard-actions";
import { HouseholdForm } from "./household-form";

type HomePageProps = Awaited<ReturnType<typeof loadDashboard>> & {
  userId: string;
  inviteCode: string;
  preferences: ReturnType<typeof parsePersonalPreferences>;
};

export default function HomePage({
  chores,
  households,
  householdMembers,
  pendingSwaps,
  userId,
  inviteCode,
  preferences,
}: HomePageProps) {
  const { data: profile } = api.profiles.getAuthedUserProfile.useQuery(
    undefined,
    { retry: false },
  );
  const [selectedHousehold, setHousehold] = useState(preferences.householdId);
  const [assignmentView, setAssignmentView] = useState<AssignmentView>(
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
  const [now, setNow] = useState<Date | null>(null);
  const firstName = profile?.name?.trim().split(/\s+/)[0];
  useEffect(() => {
    const updateNow = () => setNow(new Date());
    updateNow();
    const interval = setInterval(updateNow, 60_000);
    return () => clearInterval(interval);
  }, []);

  const todayByZone = new Map<string, string>();
  if (now) {
    for (const { timeZone } of chores) {
      if (!todayByZone.has(timeZone)) {
        todayByZone.set(timeZone, dateInTimeZone(now, timeZone));
      }
    }
  }
  const datedChores = chores.map((chore) => {
    const today = todayByZone.get(chore.timeZone) ?? null;
    return {
      ...chore,
      today,
      view: getAssignmentView(chore, today),
    };
  });
  const householdChores = datedChores.filter(
    (chore) => !household || String(chore.householdId) === household,
  );
  const overdueChores = householdChores.filter(
    ({ view }) => view === "overdue",
  );
  const upcomingChores = householdChores.filter(
    ({ view }) => view === "upcoming",
  );
  const completedChores = householdChores.filter(
    ({ view }) => view === "completed",
  );
  const unfinished = [...overdueChores, ...upcomingChores];
  const dueToday = upcomingChores.filter(
    ({ dueDate, today }) => dueDate !== null && dueDate === today,
  ).length;
  const overdue = overdueChores.length;
  const viewChores = (
    assignmentView === "overdue"
      ? overdueChores
      : assignmentView === "completed"
        ? completedChores
        : upcomingChores
  ).sort((a, b) => {
    if (assignmentView === "completed") {
      return (b.completedAt?.getTime() ?? 0) - (a.completedAt?.getTime() ?? 0);
    }
    if (a.dueDate === null) return b.dueDate === null ? 0 : 1;
    if (b.dueDate === null) return -1;
    return a.dueDate.localeCompare(b.dueDate);
  });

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

  function assignOpenChore(assignmentId: number, assigneeId: string) {
    setError("");
    startSaving(async () => {
      try {
        if (await assignChore(assignmentId, assigneeId)) return;
      } catch {
        // Keep the unassigned occurrence visible when the write fails.
      }
      setError("Couldn’t Assign This Chore. Refresh and Try Again.");
    });
  }

  return (
    <main className="chore-dashboard min-h-full rounded-t-[1.75rem] bg-[var(--dashboard-background)] px-4 py-6 text-[color:var(--dashboard-foreground)] sm:px-8 sm:py-10">
      <div className="grid min-w-0 gap-6 lg:min-h-[calc(100dvh-13rem)] lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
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

        <div className="min-w-0">
          <section
            aria-labelledby="dashboard-title"
            className="relative isolate overflow-hidden rounded-[1.75rem] border border-[var(--dashboard-hero-border)] bg-[var(--dashboard-hero)] px-6 py-10 text-[color:var(--dashboard-foreground)] sm:px-10 sm:py-14"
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

          <dl className="mt-6 grid gap-3 sm:grid-cols-3">
            {[
              {
                label: "Due Today",
                value: dueToday,
                icon: CalendarDays,
                color:
                  "bg-[var(--dashboard-highlight)] text-[color:var(--dashboard-highlight-text)]",
              },
              {
                label: "Open Assignments",
                value: unfinished.length,
                icon: ClipboardList,
                color:
                  "bg-[var(--dashboard-accent-surface)] text-[color:var(--dashboard-accent)]",
              },
              {
                label: "Overdue",
                value: overdue,
                icon: AlarmClock,
                color:
                  overdue > 0
                    ? "bg-[var(--dashboard-danger-surface)] text-[color:var(--dashboard-danger)]"
                    : "bg-[var(--dashboard-neutral)] text-[color:var(--dashboard-muted)]",
              },
            ].map(({ label, value, icon: Icon, color }) => (
              <div
                key={label}
                className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--dashboard-border)] bg-[var(--dashboard-surface)] px-5 py-4"
              >
                <span
                  className={`order-last grid size-11 shrink-0 place-items-center rounded-xl ${color}`}
                >
                  <Icon size={20} aria-hidden="true" />
                </span>
                <div>
                  <dt className="text-sm font-medium text-[color:var(--dashboard-muted)]">
                    {label}
                  </dt>
                  <dd className="mt-1 text-3xl leading-none font-semibold tracking-tight tabular-nums">
                    {value}
                  </dd>
                </div>
              </div>
            ))}
          </dl>

          <div className="mt-6 grid items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <section
              aria-labelledby="chores-title"
              className="rounded-2xl border border-[var(--dashboard-border)] bg-[var(--dashboard-surface)] p-4 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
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
                className="mt-4 flex flex-wrap gap-2"
                role="group"
                aria-label="Assignment views"
              >
                {(
                  [
                    ["overdue", "Overdue", overdueChores.length],
                    ["upcoming", "Upcoming", upcomingChores.length],
                    ["completed", "Completed", completedChores.length],
                  ] as const
                ).map(([value, label, count]) => (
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
                    <span className="rounded-full bg-black/5 px-2 py-0.5 text-xs tabular-nums dark:bg-white/10">
                      {count}
                    </span>
                  </button>
                ))}
              </div>
              {error && (
                <p
                  role="alert"
                  className="mt-3 text-sm text-[color:var(--dashboard-danger)]"
                >
                  {error}
                </p>
              )}
              {viewChores.length === 0 && (
                <div className="mt-5 flex min-h-32 items-center gap-4 rounded-xl border border-dashed border-[var(--dashboard-control-border)] bg-[var(--dashboard-inset)] px-5 py-6">
                  <ClipboardList
                    aria-hidden="true"
                    size={24}
                    className="shrink-0 text-[color:var(--dashboard-accent)]"
                  />
                  <p className="text-[color:var(--dashboard-muted)]">
                    {householdChores.length === 0
                      ? "No Chores in Your Households Yet."
                      : `No ${assignmentView} assignments.`}
                  </p>
                </div>
              )}
              <ul
                id="chore-assignment-list"
                className="mt-3 divide-y divide-[var(--dashboard-divider)]"
              >
                {viewChores.map(
                  ({
                    choreId,
                    assignmentId,
                    householdId,
                    name,
                    household: householdName,
                    assignedTo,
                    assignee,
                    dueDate,
                    completed,
                    completedAt,
                    timeZone,
                    today,
                    view,
                  }) => {
                    const canComplete =
                      !completed &&
                      assignmentId !== null &&
                      assignedTo === userId;
                    return (
                      <li
                        key={
                          assignmentId === null
                            ? `chore-${choreId}`
                            : `assignment-${assignmentId}`
                        }
                        className="flex items-center gap-3 py-3.5"
                      >
                        {completed ? (
                          <span
                            aria-label="Completed"
                            className="grid size-10 shrink-0 place-items-center rounded-full text-[color:var(--dashboard-accent)]"
                          >
                            <Check size={21} aria-hidden="true" />
                          </span>
                        ) : canComplete ? (
                          <button
                            type="button"
                            aria-label={`Complete ${name}`}
                            disabled={saving}
                            onClick={() => finishChore(assignmentId)}
                            className="grid size-10 shrink-0 place-items-center rounded-full text-[color:var(--dashboard-accent)] focus-visible:outline-2 focus-visible:outline-[var(--dashboard-accent)] enabled:cursor-pointer enabled:hover:bg-[var(--dashboard-accent-surface)]"
                          >
                            <Circle size={20} aria-hidden="true" />
                          </button>
                        ) : (
                          <span
                            aria-hidden="true"
                            className="grid size-10 shrink-0 place-items-center rounded-full text-[color:var(--dashboard-muted)]"
                          >
                            <Circle size={20} />
                          </span>
                        )}
                        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <div className="min-w-0">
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
                                  <time dateTime={completedAt.toISOString()}>
                                    {formatDueDate(
                                      dateInTimeZone(completedAt, timeZone),
                                      preferences.dateFormat,
                                    )}
                                  </time>
                                </p>
                              )
                            ) : (
                              <p className="text-sm text-[color:var(--dashboard-muted)]">
                                {dueDate ? (
                                  <>
                                    Due{" "}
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
                          {!completed &&
                            assignmentId !== null &&
                            assignedTo === null && (
                              <label className="flex items-center gap-2 text-sm text-[color:var(--dashboard-muted)]">
                                <span className="sr-only">
                                  Assign {name} to
                                </span>
                                <select
                                  aria-label={`Assign ${name} to a household member`}
                                  defaultValue=""
                                  disabled={saving}
                                  onChange={(event) => {
                                    if (event.target.value) {
                                      assignOpenChore(
                                        assignmentId,
                                        event.target.value,
                                      );
                                    }
                                  }}
                                  className="max-w-44 rounded-lg border border-[var(--dashboard-control-border)] bg-[var(--dashboard-background)] px-2 py-1.5 text-sm text-[color:var(--dashboard-control-text)] focus-visible:outline-2 focus-visible:outline-[var(--dashboard-accent)]"
                                >
                                  <option value="">Assign to…</option>
                                  {householdMembers
                                    .filter(
                                      (member) =>
                                        member.householdId === householdId,
                                    )
                                    .map((member) => (
                                      <option
                                        key={member.userId}
                                        value={member.userId}
                                      >
                                        {member.name}
                                      </option>
                                    ))}
                                </select>
                              </label>
                            )}
                          <span
                            className={`rounded-full px-2.5 py-1 text-sm font-medium ${
                              completed
                                ? "bg-[var(--dashboard-accent-surface)] text-[color:var(--dashboard-accent)]"
                                : view === "overdue"
                                  ? "bg-[var(--dashboard-danger-surface)] text-[color:var(--dashboard-danger)]"
                                  : dueDate === today
                                    ? "bg-[var(--dashboard-highlight)] text-[color:var(--dashboard-highlight-text)]"
                                    : "bg-[var(--dashboard-neutral)] text-[color:var(--dashboard-muted)]"
                            }`}
                          >
                            {completed
                              ? "Completed"
                              : view === "overdue"
                                ? "Overdue"
                                : dueDate === today
                                  ? "Due Today"
                                  : "Upcoming"}
                          </span>
                        </div>
                      </li>
                    );
                  },
                )}
              </ul>
            </section>

            <div className="grid gap-4">
              <section
                aria-labelledby="households-title"
                className="rounded-2xl border border-[var(--dashboard-border)] bg-[var(--dashboard-surface)] p-4"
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
                  className="household-dialog m-auto w-[calc(100%-2rem)] max-w-lg rounded-[1.75rem] border border-[var(--dashboard-control-border)] bg-[var(--dashboard-surface)] text-[color:var(--dashboard-foreground)] shadow-[0_24px_90px_-12px_#000b,0_0_40px_var(--dashboard-shadow)] backdrop:bg-black/75 backdrop:backdrop-blur-sm"
                >
                  {householdMode && (
                    <>
                      <div className="flex items-start justify-between gap-4 border-b border-[var(--dashboard-hero-border)] bg-[radial-gradient(ellipse_at_top_left,var(--dashboard-hero-glow),transparent_70%),linear-gradient(135deg,var(--dashboard-hero-end),var(--dashboard-hero-start))] px-5 py-6 sm:px-7">
                        <div className="flex items-center gap-4">
                          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#d8fc43] text-[#161c10] shadow-[0_0_24px_var(--dashboard-shadow)]">
                            {householdMode === "create" ? (
                              <Plus size={25} aria-hidden="true" />
                            ) : (
                              <Users size={23} aria-hidden="true" />
                            )}
                          </span>
                          <h2
                            id="household-dialog-title"
                            className="text-2xl leading-tight font-semibold tracking-tight sm:text-3xl"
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
                className="flex items-start gap-3 rounded-2xl border border-[var(--dashboard-notice-border)] bg-[var(--dashboard-notice)] p-4 sm:p-5"
              >
                <MoveHorizontal
                  className="mt-0.5 shrink-0 text-[color:var(--dashboard-accent)]"
                  size={21}
                  aria-hidden="true"
                />
                <div>
                  <h2 id="swaps-title" className="font-semibold">
                    Chore Swaps
                  </h2>
                  <p className="mt-0.5 text-sm text-[color:var(--dashboard-muted)]">
                    {pendingSwaps === 0
                      ? "No Pending Swap Requests."
                      : `${pendingSwaps} Pending ${pendingSwaps === 1 ? "Request" : "Requests"}.`}
                  </p>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
