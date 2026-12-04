"use client";

import { ListChecks, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button, pastelDestructiveButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { choresTable } from "@/server/db/schema";
import { formatDueDate, type DateFormat } from "@/utils/personal-preferences";

import { ReassignForm, RotationEditor } from "./admin-controls";
import { RequestSwapForm, type OwnAssignment } from "./swap-controls";

type Chore = Pick<
  typeof choresTable.$inferSelect,
  | "id"
  | "name"
  | "description"
  | "recurrence"
  | "nextDueDate"
  | "pointValue"
  | "status"
>;
type ManagedChore = Chore & {
  rotationOrder: string[];
  swapTarget?: { id: number; dueDate: string | null; requested: boolean };
  overdueAssignments: { id: number; dueDate: string }[];
  latestAssignment?: {
    id: number;
    assigneeId: string | null;
    assignee: string | null;
    dueDate: string | null;
    completed: boolean;
  };
};
type Fields = Omit<Chore, "id" | "status">;
const recurrenceLabels = {
  one_time: "One time",
  daily: "Daily",
  weekly: "Weekly",
  biweekly: "Every two weeks",
  monthly: "Monthly",
} satisfies Record<Chore["recurrence"], string>;
const statusLabels = {
  active: "Active",
  paused: "Paused",
  archived: "Archived",
};

export function ChoreForm({
  chore,
  pending,
  onSave,
  onCancel,
}: {
  chore?: Chore;
  pending: boolean;
  onSave: (fields: Partial<Fields>) => void;
  onCancel: () => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fields: Fields = {
      name: String(form.get("name")).trim(),
      description: String(form.get("description")).trim(),
      recurrence: form.get("recurrence") as Fields["recurrence"],
      nextDueDate: String(form.get("nextDueDate")) || null,
      pointValue: Number(form.get("pointValue")),
    };
    // Send just the edits, so a scheduler update to the due date can survive
    // another member editing the name at the same time.
    const changes = Object.fromEntries(
      Object.entries(fields).filter(
        ([key, value]) => !chore || chore[key as keyof Fields] !== value,
      ),
    );
    if (Object.keys(changes).length) onSave(changes);
    else onCancel();
  }

  return (
    <form
      aria-label={chore ? "Edit chore" : "Add chore"}
      onSubmit={submit}
      className="my-3 rounded-xl bg-[var(--dashboard-inset)] p-4"
    >
      <fieldset
        disabled={pending}
        className="grid min-w-0 gap-3 sm:grid-cols-2"
      >
        <legend className="mb-3 font-semibold">
          {chore ? "Edit chore" : "Add chore"}
        </legend>
        <div className="grid gap-1 sm:col-span-2">
          <Label htmlFor="chore-name">Name</Label>
          <Input
            id="chore-name"
            name="name"
            defaultValue={chore?.name}
            maxLength={100}
            required
            autoFocus
          />
        </div>
        <div className="grid gap-1 sm:col-span-2">
          <Label htmlFor="chore-description">Description</Label>
          <Textarea
            id="chore-description"
            name="description"
            defaultValue={chore?.description}
            maxLength={500}
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="chore-recurrence">Recurrence</Label>
          <select
            id="chore-recurrence"
            name="recurrence"
            defaultValue={chore?.recurrence ?? "weekly"}
            className="border-input bg-background rounded-md border px-2 py-1 text-sm"
          >
            {Object.entries(recurrenceLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="chore-due">Next due date</Label>
          <Input
            id="chore-due"
            name="nextDueDate"
            type="date"
            defaultValue={chore?.nextDueDate ?? ""}
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="chore-points">Points</Label>
          <Input
            id="chore-points"
            name="pointValue"
            type="number"
            min={1}
            max={10}
            step={1}
            required
            defaultValue={chore?.pointValue ?? 1}
          />
        </div>
        <div className="flex items-end gap-2 sm:col-span-2">
          <Button type="submit" size="sm">
            Save chore
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

export function ChoreManager({
  className,
  householdId,
  chores,
  members,
  ownAssignments,
  isAdmin,
  dateFormat,
}: {
  className?: string;
  householdId: number;
  chores: ManagedChore[];
  members: { id: string; name: string; isAway: boolean }[];
  ownAssignments: OwnAssignment[];
  isAdmin: boolean;
  dateFormat: DateFormat;
}) {
  const router = useRouter();
  const [editor, setEditor] = useState<"new" | number | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function openEditor(id: typeof editor) {
    setError("");
    setEditor(id);
  }

  function mutate(
    method: "POST" | "PATCH" | "DELETE",
    id: number | null,
    data?: Partial<Fields & Pick<Chore, "status">>,
  ) {
    setError("");
    startTransition(async () => {
      try {
        const response = await fetch(
          id === null
            ? `/api/households/${householdId}/chores`
            : `/api/chores/${id}`,
          {
            method,
            ...(data && {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(data),
            }),
          },
        );
        if (!response.ok) {
          const result = await response.json();
          setError(result.error);
          return;
        }
        setEditor(null);
        router.refresh();
      } catch {
        setError("Couldn’t save the change. Please try again.");
      }
    });
  }

  return (
    <section aria-labelledby="chores-title" className={className}>
      <div className="flex shrink-0 items-center gap-2">
        <h2
          id="chores-title"
          className="flex min-h-9 items-center gap-2 text-xl font-semibold"
        >
          <ListChecks size={20} aria-hidden="true" /> Chores
        </h2>
        {isAdmin && (
          <button
            type="button"
            aria-label="Add chore"
            title="Add chore"
            disabled={pending || editor === "new"}
            onClick={() => openEditor("new")}
            className="ml-auto grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-[color:var(--dashboard-accent)] hover:brightness-125 focus-visible:outline-2 focus-visible:outline-[var(--dashboard-accent)] disabled:opacity-50"
          >
            <Plus size={20} aria-hidden="true" />
          </button>
        )}
      </div>
      <div
        role="region"
        aria-label="Chore list and controls"
        tabIndex={chores.length > 0 ? 0 : undefined}
        aria-busy={pending}
        className="mt-3 space-y-3 rounded-md focus-visible:outline-2 focus-visible:outline-[var(--dashboard-accent)] lg:min-h-0 lg:overflow-y-auto lg:pr-2"
      >
        {isAdmin && editor === "new" && (
          <ChoreForm
            pending={pending}
            onSave={(fields) => mutate("POST", null, fields)}
            onCancel={() => openEditor(null)}
          />
        )}
        {error && (
          <p
            role="alert"
            className="text-sm text-[color:var(--dashboard-danger)]"
          >
            {error}
          </p>
        )}
        {chores.length === 0 && (
          <p className="text-sm text-[color:var(--dashboard-muted)]">
            No chores in this household yet.
          </p>
        )}
        <ul
          aria-label="Household chores"
          className="divide-y divide-[var(--dashboard-divider)]"
        >
          {chores.map((chore) => (
            <li key={chore.id} className="space-y-2 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-semibold">{chore.name}</h3>
                <span className="rounded-full bg-[var(--dashboard-neutral)] px-2 py-1 text-xs">
                  {statusLabels[chore.status]}
                </span>
              </div>
              {chore.description && (
                <p className="text-sm whitespace-pre-line">
                  {chore.description}
                </p>
              )}
              <p className="text-sm text-[color:var(--dashboard-muted)]">
                {recurrenceLabels[chore.recurrence]} · {chore.pointValue}{" "}
                {chore.pointValue === 1 ? "point" : "points"}
                {chore.nextDueDate && (
                  <>
                    {" "}
                    · Next due{" "}
                    <time dateTime={chore.nextDueDate}>
                      {formatDueDate(chore.nextDueDate, dateFormat)}
                    </time>
                  </>
                )}
              </p>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[color:var(--dashboard-muted)]">
                {chore.latestAssignment ? (
                  <>
                    <span>
                      {chore.latestAssignment.assignee ?? "Unassigned"}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${chore.latestAssignment.completed ? "bg-[var(--dashboard-accent-surface)] text-[color:var(--dashboard-accent)]" : "bg-[var(--dashboard-neutral)] text-[color:var(--dashboard-foreground)]"}`}
                    >
                      {chore.latestAssignment.completed
                        ? "Completed"
                        : "Incomplete"}
                    </span>
                    {chore.latestAssignment.dueDate && (
                      <span>
                        Assignment due{" "}
                        <time dateTime={chore.latestAssignment.dueDate}>
                          {formatDueDate(
                            chore.latestAssignment.dueDate,
                            dateFormat,
                          )}
                        </time>
                      </span>
                    )}
                  </>
                ) : (
                  "No assignment yet"
                )}
              </p>
              {chore.overdueAssignments.length > 0 && (
                <ul aria-label="Your overdue assignments" className="space-y-1">
                  {chore.overdueAssignments.map(({ id, dueDate }) => (
                    <li
                      key={id}
                      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[color:var(--dashboard-danger)]"
                    >
                      <span className="rounded-full bg-[var(--dashboard-danger-surface)] px-2 py-0.5 text-xs font-semibold">
                        Overdue
                      </span>
                      <span>
                        Assigned to you · Due{" "}
                        <time dateTime={dueDate}>
                          {formatDueDate(dueDate, dateFormat)}
                        </time>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {chore.swapTarget?.requested ? (
                <p className="text-sm text-[color:var(--dashboard-muted)]">
                  Swap requested
                </p>
              ) : (
                chore.swapTarget &&
                ownAssignments.length > 0 && (
                  <RequestSwapForm
                    key={chore.swapTarget.id}
                    householdId={householdId}
                    wantedAssignmentId={chore.swapTarget.id}
                    wantedChore={chore.name}
                    wantedDueDate={chore.swapTarget.dueDate}
                    ownAssignments={ownAssignments}
                  />
                )
              )}
              {isAdmin &&
                (editor === chore.id ? (
                  <ChoreForm
                    chore={chore}
                    pending={pending}
                    onSave={(fields) => mutate("PATCH", chore.id, fields)}
                    onCancel={() => openEditor(null)}
                  />
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      onClick={() => openEditor(chore.id)}
                    >
                      Edit
                    </Button>
                    {chore.status !== "archived" && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={pending}
                          onClick={() =>
                            mutate("PATCH", chore.id, {
                              status:
                                chore.status === "active" ? "paused" : "active",
                            })
                          }
                        >
                          {chore.status === "active" ? "Pause" : "Resume"}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={pending}
                          onClick={() =>
                            mutate("PATCH", chore.id, { status: "archived" })
                          }
                        >
                          Archive
                        </Button>
                      </>
                    )}
                    <Button
                      className={pastelDestructiveButton}
                      variant="destructive"
                      size="sm"
                      disabled={pending}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Delete “${chore.name}” and its assignment history?`,
                          )
                        )
                          mutate("DELETE", chore.id);
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                ))}
              {isAdmin && (
                <div className="space-y-2">
                  {chore.status === "active" &&
                    chore.latestAssignment &&
                    chore.latestAssignment.assigneeId === null &&
                    !chore.latestAssignment.completed && (
                      <ReassignForm
                        key={`${chore.latestAssignment.id}-${chore.latestAssignment.assigneeId}`}
                        householdId={householdId}
                        assignmentId={chore.latestAssignment.id}
                        currentAssigneeId={chore.latestAssignment.assigneeId}
                        members={members}
                      />
                    )}
                  <details className="rounded-lg border border-[var(--dashboard-border)] px-3 py-2">
                    <summary className="cursor-pointer rounded-sm text-sm font-semibold text-[color:var(--dashboard-accent)] focus-visible:outline-2">
                      {chore.rotationOrder.length
                        ? "Edit rotation"
                        : "Set rotation"}
                    </summary>
                    <RotationEditor
                      householdId={householdId}
                      choreId={chore.id}
                      savedOrder={chore.rotationOrder}
                      members={members}
                    />
                  </details>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
