"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { setAwayStatus } from "./away-actions";

/** Lets the signed-in member mark themselves away or back. */
export function AwayToggle({
  householdId,
  isAway,
}: {
  householdId: number;
  isAway: boolean;
}) {
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function toggle() {
    setMessage("");
    startTransition(async () => {
      const result = await setAwayStatus(householdId, !isAway);
      setMessage(result.message);
    });
  }

  return (
    <div className="mt-3 rounded-xl bg-[var(--dashboard-inset)] p-3">
      {isAway && (
        <p className="mb-2 text-sm">
          You&apos;re away from this household. You&apos;ll rejoin the rotation
          when you mark yourself back.
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        aria-pressed={isAway}
        onClick={toggle}
      >
        {pending ? "Saving…" : isAway ? "I'm Back" : "Mark Me Away"}
      </Button>
      <p role="status" className="text-sm not-empty:mt-2">
        {message}
      </p>
    </div>
  );
}
