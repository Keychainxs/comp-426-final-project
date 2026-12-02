"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function HouseholdInvite({ code }: { code: string }) {
  const [message, setMessage] = useState("");

  async function copyInvite(kind: "code" | "link") {
    const value =
      kind === "code"
        ? code
        : new URL(
            `/?${new URLSearchParams({ invite: code })}#households-title`,
            window.location.origin,
          ).href;

    setMessage("");
    try {
      await navigator.clipboard.writeText(value);
      setMessage(`Invite ${kind} copied.`);
    } catch {
      window.prompt(`Copy this household invite ${kind}`, value);
    }
  }

  return (
    <div className="mt-3">
      <code className="block rounded-lg bg-[var(--dashboard-inset)] p-3 text-sm select-all">
        {code}
      </code>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => copyInvite("code")}
        >
          Copy invite code
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => copyInvite("link")}
        >
          Copy invite link
        </Button>
      </div>
      <p
        role="status"
        className="text-sm text-[color:var(--dashboard-muted)] not-empty:mt-2"
      >
        {message}
      </p>
    </div>
  );
}
