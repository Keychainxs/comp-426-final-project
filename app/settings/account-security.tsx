import { ExternalLink, ShieldCheck } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { PasswordForm } from "./settings-forms";

const panelClass =
  "min-w-0 space-y-3 rounded-2xl border border-[var(--dashboard-panel-border)] bg-[var(--dashboard-panel)] p-5 sm:p-6";
const helpLinkClass =
  "font-medium text-[color:var(--dashboard-accent)] underline";
const googleSecurityUrl = "https://myaccount.google.com/security";

/** The Account Security box on the settings page. */
export function AccountSecurity({
  email,
  providers,
  loadFailed,
}: {
  email: string | null;
  providers: string[];
  loadFailed: boolean;
}) {
  const hasPassword = providers.includes("email");
  const hasGoogle = providers.includes("google");

  return (
    <section aria-labelledby="security-title" className={panelClass}>
      <h2 id="security-title" className="text-xl font-semibold">
        Account Security
      </h2>
      {email && <p className="text-sm [overflow-wrap:anywhere]">{email}</p>}
      {hasGoogle && (
        <p className="text-sm">
          Google Sign-In
          {hasPassword && (
            <>
              {" · "}
              <a className={helpLinkClass} href={googleSecurityUrl}>
                Manage Google Account Security
              </a>
            </>
          )}
        </p>
      )}
      {hasPassword && (
        <>
          <p className="text-sm">Email and Password</p>
          <PasswordForm />
        </>
      )}
      {hasGoogle && !hasPassword && (
        // Google-only accounts have no password to change here. An invisible
        // copy of the password form shares the same grid cell, so this box is
        // exactly as tall as the email and password version.
        <div className="grid">
          <div className="col-start-1 row-start-1 flex flex-col justify-between gap-3">
            <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--dashboard-border)] bg-[var(--dashboard-inset)] p-5 text-center">
              <ShieldCheck
                size={28}
                aria-hidden="true"
                className="text-[color:var(--dashboard-accent)]"
              />
              <p className="font-medium">Your Password Is Managed by Google</p>
              <p className="max-w-xs text-sm text-[color:var(--dashboard-muted)]">
                Change your password and two-step verification in your Google
                account.
              </p>
            </div>
            <a
              className={`${buttonVariants()} self-start`}
              href={googleSecurityUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open Google Account Security
              <ExternalLink aria-hidden="true" />
            </a>
          </div>
          <div
            aria-hidden="true"
            inert
            className="invisible col-start-1 row-start-1"
          >
            <PasswordForm />
          </div>
        </div>
      )}
      {loadFailed && (
        <p role="alert" className="text-sm">
          Could Not Load Your Sign-In Methods. Refresh the Page to Try Again.
        </p>
      )}
    </section>
  );
}
