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
      <p className="text-sm">
        {isAway
          ? "You're away from this household. You won't be picked for new chores until you're back. Chores you already have stay assigned to you."
          : "Going away? Mark yourself away to skip new chores in this household. Chores you already have stay assigned to you."}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-2"
        disabled={pending}
        aria-pressed={isAway}
        onClick={toggle}
      >
        {pending ? "Saving…" : isAway ? "I'm back" : "Mark me away"}
      </Button>
      <p role="status" className="text-sm not-empty:mt-2">
        {message}
      </p>
    </div>
  );
}
