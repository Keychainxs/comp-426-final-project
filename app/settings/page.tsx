import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { db } from "@/server/db";
import { listHouseholds } from "@/server/db/households";
import { loadPersonalPreferences } from "@/server/personal-preferences";
import { requireUser } from "@/utils/supabase/auth";
import { createSupabaseServerClient } from "@/utils/supabase/clients/server";
import { AppearanceControl } from "./appearance-control";
import { PasswordForm, PreferencesForm, ProfileForm } from "./settings-forms";

const panelClass =
  "min-w-0 space-y-3 rounded-2xl border border-[var(--dashboard-panel-border)] bg-[var(--dashboard-panel)] p-5 sm:p-6";
const headingClass = "text-xl font-semibold";
const helpLinkClass =
  "font-medium text-[color:var(--dashboard-accent)] underline";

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
      <div className="mx-auto max-w-5xl space-y-5">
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
              <ProfileForm
                name={profile?.name ?? ""}
                handle={profile?.handle ?? ""}
              />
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
            <section aria-labelledby="appearance-title" className={panelClass}>
              <h2 id="appearance-title" className={headingClass}>
                Appearance
              </h2>
              <AppearanceControl />
            </section>
            <section aria-labelledby="security-title" className={panelClass}>
              <h2 id="security-title" className={headingClass}>
                Account Security
              </h2>
              {authUser?.email && (
                <p className="text-sm [overflow-wrap:anywhere]">
                  {authUser.email}
                </p>
              )}
              {providers.has("google") && (
                <p className="text-sm">
                  Google Sign-In ·{" "}
                  <a
                    className={helpLinkClass}
                    href="https://myaccount.google.com/security"
                  >
                    Manage Google Account Security
                  </a>
                </p>
              )}
              {providers.has("email") && (
                <>
                  <p className="text-sm">Email and Password</p>
                  <PasswordForm />
                </>
              )}
              {!authUser && (
                <p role="alert" className="text-sm">
                  Could Not Load Your Sign-In Methods. Refresh the Page to Try
                  Again.
                </p>
              )}
            </section>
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
    </main>
  );
}
