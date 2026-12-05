import {
  ArrowLeft,
  House,
  ListChecks,
  MoveHorizontal,
  TriangleAlert,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HouseholdSidebarLink } from "@/components/household-sidebar-link";
import { PersonalSettingsLink } from "@/components/personal-settings-link";
import {
  householdName,
  listHouseholds,
  loadHousehold,
} from "@/server/db/households";
import { loadPersonalPreferences } from "@/server/personal-preferences";
import { cn } from "@/utils/cn";
import { dateInTimeZone } from "@/utils/household-dates";
import { formatDueDate } from "@/utils/personal-preferences";
import { getSignedInUser, requireUser } from "@/utils/supabase/auth";
import { AwayToggle } from "./away-toggle";
import { ChoreManager } from "./chore-manager";
import { HouseholdSettings } from "./household-settings";
import { RemoveMemberButton } from "./remove-member-button";
import { SwapRequests, type OwnAssignment } from "./swap-controls";

const panelClass =
  "min-w-0 rounded-2xl border border-[var(--dashboard-panel-border)] bg-[var(--dashboard-panel)] p-4 sm:p-6";
const mutedClass = "text-sm text-[color:var(--dashboard-muted)]";

/** The browser tab shows the household's name, for its members only. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ householdId: string }>;
}): Promise<Metadata> {
  const { householdId } = await params;
  const id = Number(householdId);
  const user = await getSignedInUser();
  if (!user || !/^[1-9]\d*$/.test(householdId) || id > 2_147_483_647) {
    return { title: "Household" };
  }
  return { title: (await householdName(user.id, id)) ?? "Household" };
}

export default async function HouseholdPage({
  params,
}: {
  params: Promise<{ householdId: string }>;
}) {
  const user = await requireUser();
  const { householdId } = await params;
  const id = Number(householdId);
  if (!/^[1-9]\d*$/.test(householdId) || id > 2_147_483_647) notFound();

  const household = await loadHousehold(user.id, id);
  if (!household) notFound();

  const [{ dateFormat }, households] = await Promise.all([
    loadPersonalPreferences(user.id),
    listHouseholds(user.id),
  ]);

  const adminCount = household.members.filter(
    ({ role }) => role === "admin",
  ).length;
  const isAdmin = household.role === "admin";
  const today = dateInTimeZone(new Date(), household.timeZone);
  const overdueAssignments: {
    assignmentId: number;
    name: string;
    assignee: string | null;
    dueDate: string;
  }[] = [];
  const unassignedAssignments: {
    assignmentId: number;
    name: string;
    dueDate: string | null;
  }[] = [];
  const yourOverdueAssignments = new Map<
    number,
    { id: number; dueDate: string }[]
  >();
  const latestAssignments = new Map<
    number,
    (typeof household.chores)[number]
  >();
  const ownAssignments: OwnAssignment[] = [];
  const swappableAssignments = new Map<
    number,
    { id: number; dueDate: string | null }
  >();
  const requestedAssignments = new Set(
    household.swaps
      .filter(
        ({ requesterId, status }) =>
          requesterId === user.id && status === "pending",
      )
      .map(({ recipientAssignmentId }) => recipientAssignmentId),
  );
  const pointsByMember = new Map<string, number>();
  // The household query returns assignments in due-date order, then by ID.
  for (const assignment of household.chores) {
    const { assignmentId, id, name, assigneeId, assignee, completed, dueDate } =
      assignment;
    if (assignmentId === null) continue;

    if (isAdmin && completed === false && assigneeId === null) {
      unassignedAssignments.push({ assignmentId, name, dueDate });
      if (assignment.status !== "active") continue;
    }
    latestAssignments.set(id, assignment);
    if (completed === false && assigneeId !== null) {
      if (assigneeId === user.id)
        ownAssignments.push({ id: assignmentId, name, dueDate });
      else swappableAssignments.set(id, { id: assignmentId, dueDate });
    }
    if (completed && assigneeId !== null) {
      pointsByMember.set(
        assigneeId,
        (pointsByMember.get(assigneeId) ?? 0) + assignment.pointValue,
      );
    }
    if (completed !== false || dueDate === null || dueDate >= today) continue;

    if (isAdmin)
      overdueAssignments.push({ assignmentId, name, assignee, dueDate });
    if (assigneeId === user.id) {
      const overdue = yourOverdueAssignments.get(id) ?? [];
      overdue.push({ id: assignmentId, dueDate });
      yourOverdueAssignments.set(id, overdue);
    }
  }
  const rankedMembers = household.members.toSorted(
    (a, b) =>
      Number(b.role === "admin") - Number(a.role === "admin") ||
      (pointsByMember.get(b.id) ?? 0) - (pointsByMember.get(a.id) ?? 0),
  );
  const chores = household.choreDefinitions.map((chore) => {
    const assignment = latestAssignments.get(chore.id);
    const swapTarget = swappableAssignments.get(chore.id);
    return {
      ...chore,
      swapTarget: swapTarget && {
        ...swapTarget,
        requested: requestedAssignments.has(swapTarget.id),
      },
      overdueAssignments: yourOverdueAssignments.get(chore.id) ?? [],
      latestAssignment:
        assignment?.assignmentId != null
          ? {
              id: assignment.assignmentId,
              assigneeId: assignment.assigneeId,
              assignee: assignment.assignee,
              dueDate: assignment.dueDate,
              completed: assignment.completed === true,
            }
          : undefined,
    };
  });

  return (
    <main className="chore-dashboard min-h-full rounded-t-[1.75rem] bg-[var(--dashboard-background)] px-4 py-6 text-[color:var(--dashboard-foreground)] sm:px-8 sm:py-10">
      <div className="grid min-w-0 gap-6 lg:h-[max(40rem,calc(100dvh-9rem))] lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
        <nav
          aria-label="Dashboard"
          className="flex flex-wrap items-start gap-2 border-b border-[var(--dashboard-border)] pb-4 lg:sticky lg:top-4 lg:flex-col lg:border-r lg:border-b-0 lg:pr-5 lg:pb-0"
        >
          <Link
            href="/#chores-title"
            className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-[color:var(--dashboard-secondary)] hover:bg-[var(--dashboard-surface)] hover:text-[color:var(--dashboard-foreground)] focus-visible:outline-2 lg:w-full"
          >
            <ListChecks size={19} aria-hidden="true" /> Chores
          </Link>
          <HouseholdSidebarLink
            households={households.map(({ id, name }) => ({ id, name }))}
            currentHouseholdId={id}
          />
          <PersonalSettingsLink />
        </nav>
        <div className="min-w-0 [overflow-wrap:anywhere] lg:flex lg:min-h-0 lg:flex-col">
          <div className="mb-6 flex shrink-0 items-center justify-between gap-3">
            <Link
              href="/#households-title"
              className="inline-flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold text-[color:var(--dashboard-accent)] hover:bg-[var(--dashboard-accent-surface)] focus-visible:outline-2"
            >
              <ArrowLeft size={18} className="shrink-0" aria-hidden="true" />
              Back to My Households
            </Link>
          </div>

          <header className="mb-6 shrink-0 rounded-[1.75rem] border border-[var(--dashboard-hero-border)] bg-linear-to-br from-[var(--dashboard-hero-start)] to-[var(--dashboard-hero-end)] p-6 sm:p-10">
            <div className="mb-4 flex items-start justify-between gap-3">
              <House
                size={28}
                className="shrink-0 text-[color:var(--dashboard-accent)]"
                aria-hidden="true"
              />
              <HouseholdSettings
                householdId={id}
                name={household.name}
                isAdmin={household.role === "admin"}
                inviteCode={household.inviteCode}
                timeZone={household.timeZone}
                canLeave={household.role !== "admin" || adminCount > 1}
                members={household.members}
              />
            </div>
            <h1
              id="household-title"
              className="text-3xl font-bold tracking-tight sm:text-5xl"
            >
              {household.name}
            </h1>
          </header>

          <div className="grid items-start gap-4 lg:[container-type:size] lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <ChoreManager
              className={`${panelClass} lg:flex lg:max-h-[100cqh] lg:flex-col`}
              householdId={id}
              chores={chores}
              ownAssignments={ownAssignments}
              members={household.members}
              isAdmin={isAdmin}
              dateFormat={dateFormat}
            />

            <div className="grid min-w-0 gap-4 lg:col-start-2 lg:row-start-1 lg:flex lg:max-h-[100cqh] lg:flex-col">
              <section
                aria-labelledby="swaps-title"
                className={`${panelClass} lg:min-h-20 lg:overflow-y-auto`}
              >
                <h2
                  id="swaps-title"
                  className="flex items-center gap-2 text-xl font-semibold"
                >
                  <MoveHorizontal size={20} aria-hidden="true" /> Chore Swaps
                </h2>
                <SwapRequests
                  householdId={id}
                  viewerId={user.id}
                  swaps={household.swaps}
                />
              </section>

              {unassignedAssignments.length > 0 && (
                <section
                  aria-labelledby="unassigned-assignments-title"
                  className={cn(
                    panelClass,
                    "border-[#e3aaa4] lg:min-h-20 lg:overflow-y-auto dark:border-[#b64c40]",
                  )}
                >
                  <h2
                    id="unassigned-assignments-title"
                    className="flex items-center gap-2 text-xl font-semibold"
                  >
                    <TriangleAlert
                      size={20}
                      className="shrink-0 text-[color:var(--dashboard-danger)]"
                      aria-hidden="true"
                    />
                    Unassigned Chores
                  </h2>
                  <ul className="mt-2 divide-y divide-[var(--dashboard-divider)]">
                    {unassignedAssignments.map(({ assignmentId, name, dueDate }) => (
                      <li key={assignmentId} className="py-2">
                        <p className="font-semibold">{name}</p>
                        <p className={mutedClass}>
                          Nobody is assigned
                          {dueDate && ` · Due ${formatDueDate(dueDate, dateFormat)}`}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {isAdmin && overdueAssignments.length > 0 && (
                <section
                  aria-labelledby="overdue-assignments-title"
                  className={cn(
                    panelClass,
                    "border-[#e3aaa4] lg:min-h-20 lg:overflow-y-auto dark:border-[#b64c40]",
                  )}
                >
                  <h2
                    id="overdue-assignments-title"
                    className="flex items-center gap-2 text-xl font-semibold"
                  >
                    <TriangleAlert
                      size={20}
                      className="shrink-0 text-[color:var(--dashboard-danger)]"
                      aria-hidden="true"
                    />
                    Overdue Assignments
                  </h2>
                  <ul className="mt-2 divide-y divide-[var(--dashboard-divider)]">
                    {overdueAssignments.map(
                      ({ assignmentId, name, assignee, dueDate }) => (
                        <li
                          key={assignmentId}
                          className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold">{name}</p>
                            <p className={mutedClass}>
                              {assignee
                                ? `Assigned to ${assignee}`
                                : "Unassigned"}
                            </p>
                          </div>
                          <p className="text-sm text-[color:var(--dashboard-danger)]">
                            Due{" "}
                            <time dateTime={dueDate}>
                              {formatDueDate(dueDate, dateFormat)}
                            </time>
                          </p>
                        </li>
                      ),
                    )}
                  </ul>
                </section>
              )}

              <section
                aria-labelledby="members-title"
                className={`${panelClass} lg:flex lg:min-h-32 lg:flex-col`}
              >
                <h2
                  id="members-title"
                  tabIndex={-1}
                  className="flex shrink-0 items-center gap-2 text-xl font-semibold"
                >
                  <Users size={20} aria-hidden="true" /> Members
                </h2>
                <AwayToggle
                  householdId={id}
                  isAway={
                    household.members.find((m) => m.id === user.id)?.isAway ??
                    false
                  }
                />
                <ul
                  aria-label="Household members"
                  tabIndex={0}
                  className="mt-2 divide-y divide-[var(--dashboard-divider)] rounded-md focus-visible:outline-2 focus-visible:outline-[var(--dashboard-accent)] lg:min-h-0 lg:overflow-y-auto lg:pr-2"
                >
                  {rankedMembers.map(({ id: memberId, name, role, isAway }) => {
                    const points = pointsByMember.get(memberId) ?? 0;
                    return (
                      <li
                        key={memberId}
                        className="flex flex-wrap items-baseline justify-between gap-x-3 py-3"
                      >
                        <div className="min-w-0">
                          <p className="font-medium">
                            {name}
                            {memberId === user.id && (
                              <span className={mutedClass}> (you)</span>
                            )}
                          </p>
                          <p className={mutedClass}>
                            {role === "admin" ? "Admin" : "Member"}
                            {isAway && " · Away"}
                          </p>
                        </div>
                        <span className="rounded-full bg-[var(--dashboard-accent-surface)] px-2.5 py-1 text-xs font-semibold text-[color:var(--dashboard-accent)] tabular-nums">
                          {points} {points === 1 ? "point" : "points"}
                        </span>
                        {household.role === "admin" &&
                          (memberId !== user.id || adminCount > 1) && (
                            <RemoveMemberButton
                              householdId={id}
                              memberId={memberId}
                              memberName={name}
                            />
                          )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
