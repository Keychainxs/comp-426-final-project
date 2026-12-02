import Link from "next/link";
import { Settings } from "lucide-react";

export function PersonalSettingsLink() {
  return (
    <Link
      href="/settings"
      className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-[color:var(--dashboard-secondary)] hover:bg-[var(--dashboard-surface)] hover:text-[color:var(--dashboard-foreground)] focus-visible:outline-2 lg:w-full"
    >
      <Settings size={19} aria-hidden="true" /> Settings
    </Link>
  );
}
