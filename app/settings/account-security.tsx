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
          <div className="col-start-1 row-start-1 space-y-3">
            <p className="text-sm">
              You Sign In With Google, So There Is No Password to Change Here.
              Manage Your Password and Two-Step Verification in Your Google
              Account.
            </p>
            <a
              className={buttonVariants()}
              href={googleSecurityUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open Google Account Security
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
