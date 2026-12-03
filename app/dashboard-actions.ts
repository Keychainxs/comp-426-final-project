"use server";

import { revalidatePath } from "next/cache";
import {
  completeAssignment,
  reassignOpenAssignment,
} from "@/server/db/dashboard";
import { requireUser } from "@/utils/supabase/auth";

export async function markChoreComplete(id: number) {
  const user = await requireUser();
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) return false;

  const updated = await completeAssignment(user.id, id);
  if (updated) revalidatePath("/");
  return updated;
}

export async function assignChore(assignmentId: number, assigneeId: string) {
  const user = await requireUser();
  if (
    !Number.isInteger(assignmentId) ||
    assignmentId < 1 ||
    assignmentId > 2_147_483_647 ||
    typeof assigneeId !== "string" ||
    !assigneeId.trim() ||
    assigneeId.includes("\0")
  ) {
    return false;
  }

  const updated = await reassignOpenAssignment(
    user.id,
    assignmentId,
    assigneeId,
  );
  if (updated) revalidatePath("/");
  return updated;
}
