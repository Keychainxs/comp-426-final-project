"use server";

import { revalidatePath } from "next/cache";
import {
  AccessError,
  requestSwap,
  respondToSwap,
} from "@/server/db/household-permissions";
import { requireUser } from "@/utils/supabase/auth";

export type SwapActionResult = { ok: boolean; message: string };

const isId = (n: unknown): n is number =>
  Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 2_147_483_647;

function refresh(householdId: number) {
  revalidatePath(`/households/${householdId}`);
  revalidatePath("/");
}

function failure(error: unknown): SwapActionResult {
  if (error instanceof AccessError)
    return { ok: false, message: error.message };
  console.error(error);
  return { ok: false, message: "Something went wrong. Please try again." };
}

/** Offer one of your chores in exchange for a housemate's chore. */
export async function requestChoreSwap(
  householdId: number,
  offeredAssignmentId: number,
  wantedAssignmentId: number,
): Promise<SwapActionResult> {
  const user = await requireUser();
  if (![householdId, offeredAssignmentId, wantedAssignmentId].every(isId)) {
    return { ok: false, message: "Pick one of your chores to offer." };
  }

  try {
    await requestSwap(user.id, {
      requesterAssignmentId: offeredAssignmentId,
      recipientAssignmentId: wantedAssignmentId,
    });
  } catch (error) {
    return failure(error);
  }
  refresh(householdId);
  return { ok: true, message: "Swap requested." };
}

/** Accept or decline a swap request sent to you. */
export async function answerChoreSwap(
  householdId: number,
  swapId: number,
  status: "accepted" | "declined",
): Promise<SwapActionResult> {
  const user = await requireUser();
  if (!isId(householdId) || !isId(swapId)) {
    return { ok: false, message: "Swap request not found." };
  }
  if (status !== "accepted" && status !== "declined") {
    return { ok: false, message: "Choose accept or decline." };
  }

  try {
    await respondToSwap(user.id, { swapId, status });
  } catch (error) {
    return failure(error);
  }
  refresh(householdId);
  return {
    ok: true,
    message: status === "accepted" ? "Swap accepted." : "Swap declined.",
  };
}
