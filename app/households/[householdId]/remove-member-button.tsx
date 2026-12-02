"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { removeMember } from "./member-actions";

export function RemoveMemberButton({
  householdId,
  memberId,
  memberName,
}: {
  householdId: number;
  memberId: string;
  memberName: string;
}) {
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function confirmRemoval() {
    if (!window.confirm(`Remove ${memberName} from This Household?`)) return;

    setError("");
    startTransition(async () => {
      try {
        setError((await removeMember(householdId, memberId)) ?? "");
      } catch {
        setError("Could Not Remove the Member. Try Again.");
      }
    });
  }

  return (
    <div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label={`Remove Member: ${memberName}`}
        disabled={pending}
        onClick={confirmRemoval}
      >
        {pending ? "Removing…" : "Remove Member"}
      </Button>
      {error && (
        <p role="alert" className="text-destructive mt-2 text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
