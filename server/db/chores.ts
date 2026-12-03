import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  AccessError,
  requireChoreRole,
  requireRole,
  withHouseholdAccess,
} from "@/server/db/household-permissions";
import { choresTable as chores } from "@/server/db/schema";
import { ChoreUpdate, NewChore } from "@/server/models/inputs";

// The route supplies the identity. Rotation has its own admin-only editor.
const createInput = NewChore.omit({
  householdId: true,
  rotationOrder: true,
}).strict();
const updateInput = ChoreUpdate.omit({ choreId: true, rotationOrder: true })
  .strict()
  .refine(
    (input) => Object.values(input).some((value) => value !== undefined),
    {
      message: "Provide at least one chore field to update.",
    },
  );

function validate<S extends z.ZodTypeAny>(
  schema: S,
  input: unknown,
): z.output<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const field = issue.path.join(".");
  throw new AccessError(
    "BAD_REQUEST",
    field ? `${field}: ${issue.message}` : issue.message,
  );
}

export function createChore(
  userId: string,
  householdId: number,
  input: unknown,
) {
  return withHouseholdAccess(userId, async (tx) => {
    await requireRole(tx, userId, householdId, "member");
    const values = validate(createInput, input);
    const [created] = await tx
      .insert(
        chores,
        "householdId",
        "name",
        "description",
        "recurrence",
        "nextDueDate",
        "pointValue",
      )
      .values({ householdId, ...values })
      .returning({ id: chores.id });
    return created;
  });
}

export function updateChore(userId: string, choreId: number, input: unknown) {
  return withHouseholdAccess(userId, async (tx) => {
    await requireChoreRole(tx, userId, choreId, "member");
    const changes = validate(updateInput, input);
    const [updated] = await tx
      .update(chores)
      .set(changes)
      .where(eq(chores.id, choreId))
      .returning({ id: chores.id });
    if (!updated) throw new AccessError("NOT_FOUND", "Chore not found.");
    return updated;
  });
}

export function deleteChore(userId: string, choreId: number) {
  return withHouseholdAccess(userId, async (tx) => {
    await requireChoreRole(tx, userId, choreId, "admin");
    const [deleted] = await tx
      .delete(chores)
      .where(eq(chores.id, choreId))
      .returning({ id: chores.id });
    if (!deleted) throw new AccessError("NOT_FOUND", "Chore not found.");
    return deleted;
  });
}
