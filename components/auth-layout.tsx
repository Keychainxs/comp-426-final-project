import { House, ListChecks, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";

type AuthHeroProps = {
  badge: string;
  title: string;
  subtitle: string;
};

function AuthBadge({ children }: { children: ReactNode }) {
  return (
    <p className="inline-flex items-center gap-2 rounded-full border border-[var(--dashboard-accent)]/30 bg-[var(--dashboard-accent)]/10 px-3 py-1.5 text-sm font-semibold text-[color:var(--dashboard-accent)]">
      <House size={17} aria-hidden="true" />
      {children}
    </p>
  );
}

function AuthHero({ badge, title, subtitle }: AuthHeroProps) {
  return (
    <aside className="relative isolate hidden min-w-0 flex-col overflow-hidden rounded-[1.75rem] border border-[var(--dashboard-hero-border)] bg-[var(--dashboard-hero)] px-6 py-10 text-[color:var(--dashboard-foreground)] sm:px-10 sm:py-14 lg:flex">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_95%_45%,var(--dashboard-hero-glow),transparent_58%),linear-gradient(115deg,var(--dashboard-hero-start),var(--dashboard-hero-end))]"
      />
      <div>
        <AuthBadge>{badge}</AuthBadge>
        <h2 className="mt-6 text-5xl leading-[1.02] font-bold tracking-[-0.055em] text-balance xl:text-6xl">
          {title}
        </h2>
        <p className="mt-4 max-w-sm text-lg leading-relaxed text-[color:var(--dashboard-secondary)]">
          {subtitle}
        </p>
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none grid flex-1 place-items-center pt-8"
      >
        <div className="relative grid size-48 place-items-center rounded-full border border-[var(--dashboard-accent)]/25 xl:size-56">
          <div className="absolute inset-5 rounded-full border border-dashed border-[var(--dashboard-accent)]/30" />
          <div className="absolute inset-10 rounded-full border border-[var(--dashboard-accent)]/25" />
          <div className="relative grid size-24 rotate-12 place-items-center rounded-[1.75rem] bg-[#c8ff59] text-[#161c10] shadow-[0_0_40px_var(--dashboard-shadow)] xl:size-28">
            <ListChecks size={58} strokeWidth={1.6} aria-hidden="true" />
          </div>
        </div>
      </div>
    </aside>
  );
}

export function AuthLayout({
  badge,
  title,
  subtitle,
  heading,
  switchLink,
  children,
}: AuthHeroProps & {
  heading: string;
  switchLink: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="chore-dashboard flex min-h-[calc(100dvh-4rem)] items-center rounded-t-[1.75rem] bg-[var(--dashboard-background)] px-2 py-6 text-[color:var(--dashboard-foreground)] sm:px-8 sm:py-10">
      <div className="mx-auto grid w-full max-w-md items-stretch gap-6 lg:max-w-6xl lg:grid-cols-[1.1fr_1fr]">
        <AuthHero badge={badge} title={title} subtitle={subtitle} />
        <section
          aria-labelledby="auth-title"
          className="flex min-w-0 flex-col justify-center rounded-3xl border border-[var(--dashboard-panel-border)] bg-[var(--dashboard-surface)] p-6 lg:p-8 xl:p-10"
        >
          <header className="mb-8">
            <AuthBadge>{badge}</AuthBadge>
            <h1
              id="auth-title"
              className="mt-5 text-3xl font-bold tracking-tight"
            >
              {heading}
            </h1>
            <p className="mt-2 text-sm text-[color:var(--dashboard-muted)]">
              {switchLink}
            </p>
          </header>
          {children}
        </section>
      </div>
    </main>
  );
}

export function AuthField({
  htmlFor,
  label,
  icon: Icon,
  children,
}: {
  htmlFor: string;
  label: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <Label
        htmlFor={htmlFor}
        className="text-[color:var(--dashboard-secondary)]"
      >
        {label}
      </Label>
      <div className="group relative">
        <Icon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[color:var(--dashboard-muted)] transition-colors group-focus-within:text-[color:var(--dashboard-accent)]"
        />
        {children}
      </div>
    </div>
  );
}

export const authInput =
  "h-12 rounded-xl border-[var(--dashboard-panel-border)] bg-[var(--dashboard-inset)] pl-10 text-[color:var(--dashboard-foreground)] shadow-none placeholder:text-[color:var(--dashboard-muted)] focus-visible:border-[var(--dashboard-accent)]/50 focus-visible:ring-2 focus-visible:ring-[var(--dashboard-accent)]/40";

export const authLink =
  "rounded-sm font-medium text-[color:var(--dashboard-accent)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dashboard-accent)]";

export const authPrimaryButton =
  "group h-12 w-full rounded-xl bg-[#d8fc43] font-semibold text-[#161c10] hover:bg-[#d8fc43] hover:brightness-90 focus-visible:ring-2 focus-visible:ring-[var(--dashboard-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--dashboard-surface)] disabled:cursor-not-allowed disabled:opacity-60";
