import { ArrowLeft, House, ListChecks, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HouseholdSidebarLink } from "@/components/household-sidebar-link";
import { PersonalSettingsLink } from "@/components/personal-settings-link";
import { listHouseholds, loadHousehold } from "@/server/db/households";
import { loadPersonalPreferences } from "@/server/personal-preferences";
import { dateInTimeZone } from "@/utils/household-dates";
import { formatDueDate } from "@/utils/personal-preferences";
import { requireUser } from "@/utils/supabase/auth";
import { HouseholdSettings } from "./household-settings";
import { RemoveMemberButton } from "./remove-member-button";

const panelClass =
  "min-w-0 rounded-2xl border border-[var(--dashboard-border)] bg-[var(--dashboard-surface)] p-4 sm:p-6";
const mutedClass = "text-sm text-[color:var(--dashboard-muted)]";

export default async function HouseholdPage({
  params,
}: {
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  const id = Number(householdId);
  if (!/^[1-9]\d*$/.test(householdId) || id > 2_147_483_647) notFound();

  const user = await requireUser();
  const [household, { dateFormat }, households] = await Promise.all([
    loadHousehold(user.id, id),
    loadPersonalPreferences(user.id),
    listHouseholds(user.id),
  ]);
  if (!household) notFound();

  const adminCount = household.members.filter(
    ({ role }) => role === "admin",
  ).length;

  return (
    <main className="chore-dashboard min-h-full rounded-t-[1.75rem] bg-[var(--dashboard-background)] px-4 py-6 text-[color:var(--dashboard-foreground)] sm:px-8 sm:py-10">
      <div className="grid min-w-0 gap-6 lg:min-h-[calc(100dvh-13rem)] lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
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
        <div className="min-w-0 space-y-6 [overflow-wrap:anywhere]">
          <div className="flex items-center justify-between gap-3">
            <Link
              href="/#households-title"
              className="inline-flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold text-[color:var(--dashboard-accent)] hover:bg-[var(--dashboard-accent-surface)] focus-visible:outline-2"
            >
              <ArrowLeft size={18} className="shrink-0" aria-hidden="true" />
              Back to My Households
            </Link>
          </div>

          <header className="rounded-[1.75rem] border border-[var(--dashboard-hero-border)] bg-linear-to-br from-[var(--dashboard-hero-start)] to-[var(--dashboard-hero-end)] p-6 sm:p-10">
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

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <section aria-labelledby="chores-title" className={panelClass}>
              <h2
                id="chores-title"
                className="flex items-center gap-2 text-xl font-semibold"
              >
                <ListChecks size={20} aria-hidden="true" /> Chores
              </h2>
              {household.chores.length === 0 ? (
                <p
                  className={`mt-3 rounded-xl bg-[var(--dashboard-inset)] p-4 ${mutedClass}`}
                >
                  No Chores in This Household Yet.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-[var(--dashboard-divider)]">
                  {household.chores.map(
                    ({
                      id,
                      assignmentId,
                      name,
                      assignee,
                      dueDate,
                      completed,
                      completedAt,
                    }) => (
                      <li
                        key={
                          assignmentId === null
                            ? `chore-${id}`
                            : `assignment-${assignmentId}`
                        }
                        className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3"
                      >
                        <div>
                          <p className="font-semibold">{name}</p>
                          <p className={mutedClass}>
                            {completed
                              ? `Completed by ${assignee ?? "Unassigned"}`
                              : assignee === null
                                ? "Unassigned"
                                : `Assigned to ${assignee}`}
                          </p>
                          {completed ? (
                            completedAt && (
                              <p className={mutedClass}>
                                Completed{" "}
                                <time dateTime={completedAt.toISOString()}>
                                  {formatDueDate(
                                    dateInTimeZone(
                                      completedAt,
                                      household.timeZone,
                                    ),
                                    dateFormat,
                                  )}
                                </time>
                              </p>
                            )
                          ) : (
                            <p className={mutedClass}>
                              {dueDate ? (
                                <>
                                  Due{" "}
                                  <time dateTime={dueDate}>
                                    {formatDueDate(dueDate, dateFormat)}
                                  </time>
                                </>
                              ) : (
                                "No Due Date"
                              )}
                            </p>
                          )}
                        </div>
                        <span
                          className={`rounded-full px-3 py-1 text-sm font-medium ${completed ? "bg-[var(--dashboard-accent-surface)] text-[color:var(--dashboard-accent)]" : "bg-[var(--dashboard-neutral)] text-[color:var(--dashboard-muted)]"}`}
                        >
                          {completed ? "Complete" : "Incomplete"}
                        </span>
                      </li>
                    ),
                  )}
                </ul>
              )}
            </section>

            <div className="grid min-w-0 gap-4">
              <section aria-labelledby="members-title" className={panelClass}>
                <h2
                  id="members-title"
                  tabIndex={-1}
                  className="flex items-center gap-2 text-xl font-semibold"
                >
                  <Users size={20} aria-hidden="true" /> Members
                </h2>
                <ul className="mt-2 divide-y divide-[var(--dashboard-divider)]">
                  {household.members.map(({ id: memberId, name, role }) => (
                    <li
                      key={memberId}
                      className="flex flex-wrap items-baseline justify-between gap-x-3 py-3"
                    >
                      <div className="min-w-0">
                        <p className="font-medium">{name}</p>
                        <p className={mutedClass}>
                          {role === "admin" ? "Admin" : "Member"}
                        </p>
                      </div>
                      {household.role === "admin" &&
                        (memberId !== user.id || adminCount > 1) && (
                          <RemoveMemberButton
                            householdId={id}
                            memberId={memberId}
                            memberName={name}
                          />
                        )}
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
