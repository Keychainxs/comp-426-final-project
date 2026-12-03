"use server";

import { revalidatePath } from "next/cache";
import { AccessError, setAway } from "@/server/db/household-permissions";
import { requireUser } from "@/utils/supabase/auth";

/** Marks the signed-in user away (or back) in one household. */
export async function setAwayStatus(
  householdId: number,
  isAway: boolean,
): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  if (
    !Number.isInteger(householdId) ||
    householdId < 1 ||
    householdId > 2_147_483_647 ||
    typeof isAway !== "boolean"
  ) {
    return { ok: false, message: "Household not found." };
  }

  try {
    await setAway(user.id, householdId, isAway);
  } catch (error) {
    if (error instanceof AccessError) {
      return { ok: false, message: error.message };
    }
    console.error(error);
    return { ok: false, message: "Something went wrong. Please try again." };
  }

  revalidatePath(`/households/${householdId}`);
  revalidatePath("/");
  return {
    ok: true,
    message: isAway ? "You're marked away." : "Welcome back.",
  };
}
