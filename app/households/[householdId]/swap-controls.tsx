"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { answerChoreSwap, requestChoreSwap } from "./swap-actions";

const mutedClass = "text-sm text-[color:var(--dashboard-muted)]";
const dateFormatter = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});
const formatDue = (date: string | null) =>
  date ? `due ${dateFormatter.format(new Date(date))}` : "no due date";

export type OwnAssignment = {
  id: number;
  name: string;
  dueDate: string | null;
};

export type SwapRequest = {
  id: number;
  status: "pending" | "accepted" | "declined";
  requesterId: string;
  recipientId: string;
  requesterName: string;
  recipientName: string;
  offeredChore: string;
  offeredDueDate: string;
  wantedChore: string;
  wantedDueDate: string;
};

/** Shown on a housemate's open chore: offer one of yours in exchange. */
export function RequestSwapForm({
  householdId,
  wantedAssignmentId,
  wantedChore,
  ownAssignments,
}: {
  householdId: number;
  wantedAssignmentId: number;
  wantedChore: string;
  ownAssignments: OwnAssignment[];
}) {
  const [open, setOpen] = useState(false);
  const [offered, setOffered] = useState(String(ownAssignments[0]?.id ?? ""));
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const selectId = `swap-offer-${wantedAssignmentId}`;

  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
      >
        Request swap
      </Button>
    );
  }

  return (
    <form
      className="flex w-full flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        setMessage("");
        startTransition(async () => {
          const result = await requestChoreSwap(
            householdId,
            Number(offered),
            wantedAssignmentId,
          );
          setMessage(result.message);
          if (result.ok) setOpen(false);
        });
      }}
    >
      <label htmlFor={selectId} className={`${mutedClass} w-full`}>
        Offer one of your chores for {wantedChore}:
      </label>
      <select
        id={selectId}
        value={offered}
        onChange={(event) => setOffered(event.target.value)}
        className="h-8 min-w-0 flex-1 rounded-md border border-[var(--dashboard-border)] bg-[var(--dashboard-inset)] px-2 text-sm"
      >
        {ownAssignments.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name} ({formatDue(a.dueDate)})
          </option>
        ))}
      </select>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Sending…" : "Send request"}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setOpen(false)}
        disabled={pending}
      >
        Cancel
      </Button>
      <p role="status" className="w-full text-sm not-empty:mt-1">
        {message}
      </p>
    </form>
  );
}

/** Incoming and outgoing swap requests for this household. */
export function SwapRequests({
  householdId,
  viewerId,
  swaps,
}: {
  householdId: number;
  viewerId: string;
  swaps: SwapRequest[];
}) {
  const incoming = swaps.filter(
    (s) => s.status === "pending" && s.recipientId === viewerId,
  );
  const outgoing = swaps.filter(
    (s) => s.status === "pending" && s.requesterId === viewerId,
  );
  const answered = swaps.filter((s) => s.status !== "pending").slice(0, 5);

  if (swaps.length === 0) {
    return (
      <p
        className={`mt-3 rounded-xl bg-[var(--dashboard-inset)] p-4 ${mutedClass}`}
      >
        No swap requests yet. Use “Request swap” on a housemate’s chore to trade
        one of yours.
      </p>
    );
  }

  return (
    <div className="mt-2 space-y-4">
      {incoming.length > 0 && (
        <SwapGroup title="Waiting for you">
          {incoming.map((s) => (
            <IncomingSwap key={s.id} householdId={householdId} swap={s} />
          ))}
        </SwapGroup>
      )}
      {outgoing.length > 0 && (
        <SwapGroup title="Your requests">
          {outgoing.map((s) => (
            <li key={s.id} className="py-3">
              <p>
                You offered <strong>{s.offeredChore}</strong> to{" "}
                {s.recipientName} for <strong>{s.wantedChore}</strong>.
              </p>
              <p className={mutedClass}>Waiting for {s.recipientName}.</p>
            </li>
          ))}
        </SwapGroup>
      )}
      {answered.length > 0 && (
        <SwapGroup title="Recent">
          {answered.map((s) => {
            const mine = s.requesterId === viewerId;
            const other = mine ? s.recipientName : s.requesterName;
            return (
              <li key={s.id} className="py-3">
                <p>
                  {s.offeredChore} ↔ {s.wantedChore}
                </p>
                <p className={mutedClass}>
                  {s.status === "accepted" ? "Accepted" : "Declined"}
                  {mine ? ` by ${other}` : ` (from ${other})`}
                </p>
              </li>
            );
          })}
        </SwapGroup>
      )}
    </div>
  );
}

function SwapGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="divide-y divide-[var(--dashboard-divider)]">{children}</ul>
    </div>
  );
}

function IncomingSwap({
  householdId,
  swap,
}: {
  householdId: number;
  swap: SwapRequest;
}) {
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function answer(status: "accepted" | "declined") {
    setMessage("");
    startTransition(async () => {
      const result = await answerChoreSwap(householdId, swap.id, status);
      setMessage(result.message);
    });
  }

  return (
    <li className="py-3">
      <p>
        {swap.requesterName} wants to give you{" "}
        <strong>{swap.offeredChore}</strong> ({formatDue(swap.offeredDueDate)})
        in exchange for your <strong>{swap.wantedChore}</strong> (
        {formatDue(swap.wantedDueDate)}).
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={pending}
          onClick={() => answer("accepted")}
        >
          Accept
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => answer("declined")}
        >
          Decline
        </Button>
      </div>
      <p role="status" className="text-sm not-empty:mt-2">
        {message}
      </p>
    </li>
  );
}
