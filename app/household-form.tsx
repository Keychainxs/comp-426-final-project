"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  dialogBody,
  dialogButton,
  dialogInput,
  dialogPrimaryButton,
} from "@/components/ui/dialog-styles";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function HouseholdForm({
  mode,
  inviteCode,
  onSuccess,
}: {
  mode: "create" | "join";
  inviteCode: string;
  onSuccess: (message: string) => void;
}) {
  const router = useRouter();
  const creating = mode === "create";
  const [value, setValue] = useState(creating ? "" : inviteCode);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");

    try {
      const response = await fetch(
        creating ? "/api/households" : "/api/households/join",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            creating ? { name: value } : { inviteCode: value },
          ),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        setError(result.error);
        return;
      }

      onSuccess(
        creating
          ? `Created ${result.name}. Use Copy Invite Link to Share It.`
          : result.alreadyMember
            ? `You Already Belong to ${result.household.name}.`
            : `Joined ${result.household.name}.`,
      );
      router.refresh();
    } catch {
      setError(
        creating
          ? "Couldn’t Create the Household. Please Try Again."
          : "Couldn’t Join the Household. Please Try Again.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className={`grid gap-3 ${dialogBody}`}>
      <Label htmlFor="household-input">
        {creating ? "Household Name" : "Invite Link or Code"}
      </Label>
      <Input
        id="household-input"
        autoFocus
        className={dialogInput}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        maxLength={creating ? 100 : undefined}
        autoCapitalize={creating ? "sentences" : "none"}
        spellCheck={creating}
        disabled={pending}
        required
      />
      {error && (
        <p
          role="alert"
          className="text-sm text-[color:var(--dashboard-danger)]"
        >
          {error}
        </p>
      )}
      <Button
        type="submit"
        disabled={pending}
        className={`mt-2 w-full ${dialogButton} ${dialogPrimaryButton}`}
      >
        {creating
          ? pending
            ? "Creating…"
            : "Create Household"
          : pending
            ? "Joining…"
            : "Join Household"}
      </Button>
    </form>
  );
}
