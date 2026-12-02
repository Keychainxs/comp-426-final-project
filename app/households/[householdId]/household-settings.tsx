"use client";

import { Settings } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { HouseholdInvite } from "./household-invite";
import { confirmHouseholdDeletion } from "./settings-actions";

export function HouseholdSettings({
  householdId,
  name,
  isAdmin,
  inviteCode,
}: {
  householdId: number;
  name: string;
  isAdmin: boolean;
  inviteCode: string | null;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-[color:var(--dashboard-secondary)] hover:bg-[var(--dashboard-surface)] hover:text-[color:var(--dashboard-foreground)] focus-visible:outline-2 lg:w-full"
      >
        <Settings size={19} aria-hidden="true" /> Household settings
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="household-settings-title"
        aria-describedby={
          confirming ? "delete-household-description" : undefined
        }
        onClose={() => setConfirming(false)}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg space-y-5 overflow-auto rounded-2xl border border-[var(--dashboard-border)] bg-[var(--dashboard-surface)] p-6 [overflow-wrap:anywhere] text-[color:var(--dashboard-foreground)] shadow-lg backdrop:bg-black/50"
      >
        <h2 id="household-settings-title" className="text-xl font-semibold">
          {confirming ? `Delete ${name}?` : "Household settings"}
        </h2>
        {isAdmin && confirming ? (
          <DeleteConfirmation
            householdId={householdId}
            name={name}
            onCancel={() => setConfirming(false)}
          />
        ) : (
          <>
            <section className="space-y-1">
              <h3 className="font-semibold">General</h3>
              <dl>
                <dt className="text-sm text-[color:var(--dashboard-muted)]">
                  Household name
                </dt>
                <dd>{name}</dd>
              </dl>
            </section>
            <section className="space-y-1">
              <h3 className="font-semibold">Members</h3>
              <a
                href="#members-title"
                className="text-sm text-[color:var(--dashboard-accent)] underline"
                onClick={() => dialog.current?.close()}
              >
                View members
              </a>
            </section>
            {isAdmin && inviteCode !== null && (
              <section>
                <h3 className="font-semibold">Invites</h3>
                <HouseholdInvite code={inviteCode} />
              </section>
            )}
            <div className="flex flex-wrap justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => dialog.current?.close()}
              >
                Close
              </Button>
              {isAdmin && (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => setConfirming(true)}
                >
                  Delete household
                </Button>
              )}
            </div>
          </>
        )}
      </dialog>
    </>
  );
}

function DeleteConfirmation({
  householdId,
  name,
  onCancel,
}: {
  householdId: number;
  name: string;
  onCancel: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  const [confirmation, setConfirmation] = useState("");
  const [error, submit, pending] = useActionState(
    confirmHouseholdDeletion.bind(null, householdId),
    "",
  );

  return (
    <form action={submit} className="space-y-4" aria-busy={pending}>
      <p id="delete-household-description" className="text-sm">
        Deleting this household permanently removes its chores, assignments,
        swap requests, memberships, and invite access.
      </p>
      <div className="space-y-2">
        <Label htmlFor="delete-household-name">
          Type the household name to confirm
        </Label>
        <Input
          id="delete-household-name"
          ref={input}
          name="householdName"
          autoComplete="off"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          readOnly={pending}
          required
        />
      </div>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          variant="destructive"
          disabled={pending || confirmation !== name}
        >
          {pending ? "Deleting…" : "Delete household"}
        </Button>
      </div>
    </form>
  );
}
