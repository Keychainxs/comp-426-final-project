import Link from "next/link";
import { Settings } from "lucide-react";

export function PersonalSettingsLink({ active = false }: { active?: boolean }) {
  return (
    <Link
      href="/settings"
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold focus-visible:outline-2 lg:w-full ${
        active
          ? "bg-[var(--dashboard-accent-surface)] text-[color:var(--dashboard-accent)] hover:bg-[var(--dashboard-highlight)]"
          : "text-[color:var(--dashboard-secondary)] hover:bg-[var(--dashboard-surface)] hover:text-[color:var(--dashboard-foreground)]"
      }`}
    >
      <Settings size={19} aria-hidden="true" /> Settings
    </Link>
  );
}
