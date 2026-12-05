import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** A centered full-page message, used by the error and not-found pages. */
export function StatusPage({
  icon: Icon,
  title,
  message,
  children,
}: {
  icon: LucideIcon;
  title: string;
  message: string;
  children: ReactNode;
}) {
  return (
    <main className="chore-dashboard flex min-h-full items-center justify-center rounded-t-[1.75rem] bg-[var(--dashboard-background)] px-4 py-16 text-[color:var(--dashboard-foreground)]">
      <div className="w-full max-w-md rounded-2xl border border-[var(--dashboard-panel-border)] bg-[var(--dashboard-panel)] p-8 text-center">
        <Icon
          size={36}
          aria-hidden="true"
          className="mx-auto text-[color:var(--dashboard-accent)]"
        />
        <h1 className="mt-4 text-2xl font-bold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-[color:var(--dashboard-muted)]">
          {message}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {children}
        </div>
      </div>
    </main>
  );
}
