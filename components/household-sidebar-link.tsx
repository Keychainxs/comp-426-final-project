import { ChevronDown, House } from "lucide-react";
import Link from "next/link";
import { cn } from "@/utils/cn";

export function HouseholdSidebarLink({
  households,
  currentHouseholdId,
}: {
  households: { id: number; name: string }[];
  currentHouseholdId?: number;
}) {
  const isHouseholdPage = currentHouseholdId !== undefined;
  const className = cn(
    "flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold focus-visible:outline-2 lg:w-full",
    isHouseholdPage
      ? "bg-[var(--dashboard-accent-surface)] text-[color:var(--dashboard-accent)] hover:bg-[var(--dashboard-highlight)]"
      : "text-[color:var(--dashboard-secondary)] hover:bg-[var(--dashboard-surface)] hover:text-[color:var(--dashboard-foreground)]",
  );

  if (households.length <= 1) {
    const household = households[0];
    return (
      <Link
        href={
          isHouseholdPage
            ? "#household-title"
            : household
              ? `/households/${household.id}`
              : "/#households-title"
        }
        aria-current={isHouseholdPage ? "page" : undefined}
        className={className}
      >
        <House size={19} aria-hidden="true" /> Household
      </Link>
    );
  }

  return (
    <details className="group min-w-0 open:basis-full lg:w-full lg:open:basis-auto">
      <summary
        className={cn(
          className,
          "cursor-pointer list-none [&::-webkit-details-marker]:hidden",
        )}
      >
        <House size={19} aria-hidden="true" /> Household
        <ChevronDown
          size={16}
          className="ml-auto group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <ul className="mt-1 max-h-64 space-y-1 overflow-y-auto pl-3">
        {households.map(({ id, name }) => (
          <li key={id}>
            <Link
              href={`/households/${id}`}
              aria-current={id === currentHouseholdId ? "page" : undefined}
              className="block rounded-lg px-3 py-2 text-sm [overflow-wrap:anywhere] text-[color:var(--dashboard-secondary)] hover:bg-[var(--dashboard-surface)] focus-visible:outline-2 aria-[current=page]:font-semibold aria-[current=page]:text-[color:var(--dashboard-accent)]"
            >
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
