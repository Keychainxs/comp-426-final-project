"use client";

import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { reassignChore, saveRotation } from "./admin-actions";

type Member = { id: string; name: string; isAway: boolean };

const mutedClass = "text-sm text-[color:var(--dashboard-muted)]";
const selectClass =
  "h-8 min-w-0 flex-1 rounded-md border border-[var(--dashboard-border)] bg-[var(--dashboard-inset)] px-2 text-sm";

/** Pick which members take turns on a chore, and in what order. */
export function RotationEditor({
  householdId,
  choreId,
  savedOrder,
  members,
}: {
  householdId: number;
  choreId: number;
  savedOrder: string[];
  members: Member[];
}) {
  const byId = new Map(members.map((m) => [m.id, m]));
  // People who left the household drop out of the rotation here; saving
  // removes them for good.
  const current = savedOrder.filter((id) => byId.has(id));
  const [order, setOrder] = useState(current);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  const changed =
    order.length !== savedOrder.length ||
    order.some((id, i) => id !== savedOrder[i]);
  const notInRotation = members.filter((m) => !order.includes(m.id));

  function move(index: number, by: -1 | 1) {
    setMessage("");
    setOrder((o) => {
      const next = [...o];
      [next[index], next[index + by]] = [next[index + by], next[index]];
      return next;
    });
  }

  function save() {
    setMessage("");
    startTransition(async () => {
      const result = await saveRotation(householdId, choreId, order);
      setMessage(result.message);
    });
  }

  return (
    <div className="pt-2">
      {order.length === 0 ? (
        <p className={mutedClass}>Nobody is in this rotation yet.</p>
      ) : (
        <ol className="mt-2 space-y-1">
          {order.map((id, i) => (
            <li
              key={id}
              className="flex items-center gap-2 rounded-lg bg-[var(--dashboard-inset)] px-2 py-1 text-sm"
            >
              <span className="w-5 text-[color:var(--dashboard-muted)]">
                {i + 1}.
              </span>
              <span className="flex-1">
                {byId.get(id)?.name}
                {byId.get(id)?.isAway && (
                  <span className="text-[color:var(--dashboard-muted)]">
                    {" "}
                    (away)
                  </span>
                )}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                aria-label={`Move ${byId.get(id)?.name} up`}
                disabled={i === 0 || pending}
                onClick={() => move(i, -1)}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                aria-label={`Move ${byId.get(id)?.name} down`}
                disabled={i === order.length - 1 || pending}
                onClick={() => move(i, 1)}
              >
                <ArrowDown />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                aria-label={`Remove ${byId.get(id)?.name} from the rotation`}
                disabled={pending}
                onClick={() => {
                  setMessage("");
                  setOrder((o) => o.filter((x) => x !== id));
                }}
              >
                <X />
              </Button>
            </li>
          ))}
        </ol>
      )}
      {notInRotation.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className={mutedClass}>Add:</span>
          {notInRotation.map((m) => (
            <Button
              key={m.id}
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => {
                setMessage("");
                setOrder((o) => [...o, m.id]);
              }}
            >
              + {m.name}
            </Button>
          ))}
        </div>
      )}
      <div className="mt-2 flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          disabled={pending || (!changed && order.length === 0)}
          onClick={save}
        >
          {pending ? "Saving…" : "Save rotation"}
        </Button>
        <p role="status" className="text-sm">
          {message}
        </p>
      </div>
    </div>
  );
}

/** Give an incomplete chore to another member. */
export function ReassignForm({
  householdId,
  assignmentId,
  currentAssigneeId,
  members,
}: {
  householdId: number;
  assignmentId: number;
  currentAssigneeId: string | null;
  members: Member[];
}) {
  const others = members.filter((m) => m.id !== currentAssigneeId);
  const [open, setOpen] = useState(false);
  const [memberId, setMemberId] = useState(others[0]?.id ?? "");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const selectId = `reassign-${assignmentId}`;

  if (others.length === 0) return null;
  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
      >
        {currentAssigneeId ? "Reassign" : "Assign"}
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
          const result = await reassignChore(
            householdId,
            assignmentId,
            memberId,
          );
          setMessage(result.message);
          if (result.ok) setOpen(false);
        });
      }}
    >
      <label htmlFor={selectId} className={`${mutedClass} w-full`}>
        {currentAssigneeId ? "Reassign to" : "Assign to"}
      </label>
      <select
        id={selectId}
        value={memberId}
        onChange={(event) => setMemberId(event.target.value)}
        className={selectClass}
      >
        {others.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
            {m.isAway ? " (away)" : ""}
          </option>
        ))}
      </select>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() => setOpen(false)}
      >
        Cancel
      </Button>
      <p role="status" className="w-full text-sm not-empty:mt-1">
        {message}
      </p>
    </form>
  );
}
