import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ListChecks } from "lucide-react";
import { HouseholdSidebarLink } from "@/components/household-sidebar-link";
import { PersonalSettingsLink } from "@/components/personal-settings-link";
import { db } from "@/server/db";
import { listHouseholds } from "@/server/db/households";
import { loadPersonalPreferences } from "@/server/personal-preferences";
import { requireUser } from "@/utils/supabase/auth";
import { createSupabaseServerClient } from "@/utils/supabase/clients/server";
import { AccountSecurity } from "./account-security";
import { AppearanceControl } from "./appearance-control";
import { PreferencesForm, ProfileForm } from "./settings-forms";

const panelClass =
  "min-w-0 space-y-3 rounded-2xl border border-[var(--dashboard-panel-border)] bg-[var(--dashboard-panel)] p-5 sm:p-6";
const headingClass = "text-xl font-semibold";
const helpLinkClass =
  "font-medium text-[color:var(--dashboard-accent)] underline";

export const metadata: Metadata = { title: "Settings" };

export default async function PersonalSettingsPage() {
  const { id } = await requireUser();
  const supabase = await createSupabaseServerClient();
  const [profile, households, preferences, account] = await Promise.all([
    db.query.profilesTable.findFirst({ where: { id } }),
    listHouseholds(id),
    loadPersonalPreferences(id),
    supabase.auth.getUser(),
  ]);
  const authUser = account.error ? null : account.data.user;
  const providers = new Set(
    authUser?.identities?.map(({ provider }) => provider),
  );
  const householdOptions = households.map(({ id, name }) => ({ id, name }));
  if (
    !householdOptions.some(({ id }) => String(id) === preferences.householdId)
  ) {
    preferences.householdId = "";
  }

  return (
    <main className="chore-dashboard min-h-full rounded-t-[1.75rem] bg-[var(--dashboard-background)] px-4 py-6 text-[color:var(--dashboard-foreground)] sm:px-8 sm:py-10">
      <div className="grid min-w-0 gap-6 lg:min-h-[max(40rem,calc(100dvh-9rem))] lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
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
          <HouseholdSidebarLink households={households} />
          <PersonalSettingsLink active />
        </nav>

        <div className="mx-auto w-full max-w-5xl min-w-0 space-y-5">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[color:var(--dashboard-accent)]"
          >
            <ArrowLeft size={18} aria-hidden="true" /> Back to Dashboard
          </Link>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Settings
          </h1>
          <div className="grid items-start gap-4 md:grid-cols-2 md:items-stretch">
            <div className="grid gap-4">
              <section aria-labelledby="profile-title" className={panelClass}>
                <h2 id="profile-title" className={headingClass}>
                  Profile
                </h2>
                <ProfileForm name={profile?.name ?? ""} />
              </section>
              <section
                aria-labelledby="dashboard-defaults-title"
                className={panelClass}
              >
                <h2 id="dashboard-defaults-title" className={headingClass}>
                  Dashboard Defaults
                </h2>
                <PreferencesForm
                  preferences={preferences}
                  households={householdOptions}
                />
              </section>
            </div>
            <div className="grid gap-4 md:grid-rows-[1fr_auto]">
              <section
                aria-labelledby="appearance-title"
                className={panelClass}
              >
                <h2 id="appearance-title" className={headingClass}>
                  Appearance
                </h2>
                <AppearanceControl />
              </section>
              <AccountSecurity
                email={authUser?.email ?? null}
                providers={[...providers]}
                loadFailed={!authUser}
              />
            </div>
          </div>
          <section aria-labelledby="help-title" className={panelClass}>
            <h2 id="help-title" className={headingClass}>
              Help
            </h2>
            <details className="space-y-2">
              <summary className="cursor-pointer font-medium">
                How Do I Mark a Chore Complete?
              </summary>
              <p className="text-sm">
                Go to{" "}
                <Link className={helpLinkClass} href="/#chores-title">
                  My Chores
                </Link>{" "}
                and Select the Circle Next to a Chore.
              </p>
            </details>
            <details className="space-y-2">
              <summary className="cursor-pointer font-medium">
                Where Can I See Pending Swaps?
              </summary>
              <p className="text-sm">
                Open{" "}
                <Link className={helpLinkClass} href="/#swaps-title">
                  Chore Swaps
                </Link>{" "}
                on the Dashboard to See Your Pending Request Count.
              </p>
            </details>
            <details className="space-y-2">
              <summary className="cursor-pointer font-medium">
                How Do I Join a Household?
              </summary>
              <p className="text-sm">
                Open an Invite Link from a Household Admin, or Go to{" "}
                <Link className={helpLinkClass} href="/#households-title">
                  My Households
                </Link>
                , Select Join Household, and Paste the Invite Code.
              </p>
            </details>
          </section>
        </div>
      </div>
    </main>
  );
}
