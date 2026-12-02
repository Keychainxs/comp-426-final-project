"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";

const modes = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
] as const;

const subscribe = () => () => {};

export function AppearanceControl() {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  return (
    <fieldset disabled={!mounted} className="grid gap-2">
      <legend className="sr-only">Color Mode</legend>
      {modes.map(({ value, label }) => (
        <label key={value} className="min-w-0">
          <input
            type="radio"
            name="color-mode"
            value={value}
            checked={mounted && theme === value}
            onChange={() => setTheme(value)}
            className="peer sr-only"
          />
          <span className="block cursor-pointer rounded-lg border border-[var(--dashboard-control-border)] px-2 py-2 text-center text-sm font-medium peer-checked:border-[var(--dashboard-accent)] peer-checked:bg-[var(--dashboard-accent-surface)] peer-checked:text-[color:var(--dashboard-accent)] peer-focus-visible:outline-2 peer-disabled:cursor-default">
            {label}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
