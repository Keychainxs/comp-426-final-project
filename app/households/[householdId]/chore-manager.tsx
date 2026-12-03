"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { choresTable } from "@/server/db/schema";
import { formatDueDate, type DateFormat } from "@/utils/personal-preferences";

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
  householdId,
  chores,
  isAdmin,
  dateFormat,
}: {
  householdId: number;
  chores: Chore[];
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
    <div aria-busy={pending} className="mt-3 space-y-3">
      {isAdmin && (
        <Button
          size="sm"
          disabled={pending || editor === "new"}
          onClick={() => openEditor("new")}
        >
          Add chore
        </Button>
      )}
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
              <p className="text-sm whitespace-pre-line">{chore.description}</p>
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
            {editor === chore.id ? (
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
                {isAdmin && (
                  <Button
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
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
