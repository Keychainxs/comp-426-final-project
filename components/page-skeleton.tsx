/** Pulsing placeholders shown while a page loads (see the loading.tsx files). */

const block = "animate-pulse rounded-xl bg-[var(--dashboard-inset)]";
const panel =
  "space-y-3 rounded-2xl border border-[var(--dashboard-panel-border)] bg-[var(--dashboard-panel)] p-4 sm:p-6";

function Panel({ rows }: { rows: number }) {
  return (
    <div className={panel}>
      <div className={`${block} h-6 w-40`} />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`${block} h-12`} />
      ))}
    </div>
  );
}

/** Sidebar plus panels: the layout of the dashboard and household pages. */
export function DashboardSkeleton() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading"
      className="chore-dashboard min-h-full rounded-t-[1.75rem] bg-[var(--dashboard-background)] px-4 py-6 sm:px-8 sm:py-10"
    >
      <div className="grid min-w-0 gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
        <div className="hidden space-y-3 lg:block">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className={`${block} h-9`} />
          ))}
        </div>
        <div className="space-y-6">
          <div className={`${block} h-10 w-64`} />
          <div className="grid gap-4 xl:grid-cols-2">
            <Panel rows={4} />
            <Panel rows={3} />
          </div>
        </div>
      </div>
    </main>
  );
}

/** The two-column layout of the settings page. */
export function SettingsSkeleton() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading"
      className="chore-dashboard min-h-full rounded-t-[1.75rem] bg-[var(--dashboard-background)] px-4 py-6 sm:px-8 sm:py-10"
    >
      <div className="mx-auto max-w-5xl space-y-5">
        <div className={`${block} h-10 w-40`} />
        <div className="grid gap-4 md:grid-cols-2">
          <Panel rows={3} />
          <Panel rows={4} />
        </div>
      </div>
    </main>
  );
}
