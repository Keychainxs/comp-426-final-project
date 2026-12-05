"use server";

import { revalidatePath } from "next/cache";
import {
  AccessError,
  updateAssignment,
  updateChore,
} from "@/server/db/household-permissions";
import { runChoreScheduler } from "@/server/db/scheduler";
import { requireUser } from "@/utils/supabase/auth";

export type AdminActionResult = { ok: boolean; message: string };

const isId = (n: unknown): n is number =>
  Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 2_147_483_647;

function failure(error: unknown): AdminActionResult {
  if (error instanceof AccessError)
    return { ok: false, message: error.message };
  console.error(error);
  return { ok: false, message: "Something went wrong. Please try again." };
}

/** Admins only: save who is in a chore's rotation, in turn order. */
export async function saveRotation(
  householdId: number,
  choreId: number,
  rotationOrder: string[],
): Promise<AdminActionResult> {
  const user = await requireUser();
  if (
    !isId(householdId) ||
    !isId(choreId) ||
    !Array.isArray(rotationOrder) ||
    !rotationOrder.every((id) => typeof id === "string" && id.length > 0)
  ) {
    return { ok: false, message: "Chore not found." };
  }

  try {
    await updateChore(user.id, { choreId, rotationOrder });
  } catch (error) {
    return failure(error);
  }
  try {
    await runChoreScheduler({ choreIds: [choreId], fillVacancies: true });
  } catch (error) {
    console.error("Could not schedule chore after saving rotation", error);
    return {
      ok: true,
      message: "Rotation saved. Save again to retry automatic assignment.",
    };
  } finally {
    revalidatePath(`/households/${householdId}`);
    revalidatePath("/");
  }
  return { ok: true, message: "Rotation saved." };
}

/** Admins only: give an incomplete chore to another member. */
export async function reassignChore(
  householdId: number,
  assignmentId: number,
  memberId: string,
): Promise<AdminActionResult> {
  const user = await requireUser();
  if (!isId(householdId) || !isId(assignmentId) || !memberId) {
    return { ok: false, message: "Chore not found." };
  }

  try {
    await updateAssignment(user.id, { assignmentId, assignedTo: memberId });
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/households/${householdId}`);
  revalidatePath("/");
  return { ok: true, message: "Chore reassigned." };
}
