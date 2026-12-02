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
    if (!window.confirm(`Remove ${memberName} from this household?`)) return;

    setError("");
    startTransition(async () => {
      try {
        setError((await removeMember(householdId, memberId)) ?? "");
      } catch {
        setError("Could not remove the member. Try again.");
      }
    });
  }

  return (
    <div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label={`Remove member: ${memberName}`}
        disabled={pending}
        onClick={confirmRemoval}
      >
        {pending ? "Removing…" : "Remove member"}
      </Button>
      {error && (
        <p role="alert" className="text-destructive mt-2 text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
