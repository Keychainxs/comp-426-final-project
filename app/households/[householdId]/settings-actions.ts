"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deleteHousehold } from "@/server/db/households";
import { requireUser } from "@/utils/supabase/auth";

export async function confirmHouseholdDeletion(
  householdId: number,
  _previousError: string,
  formData: FormData,
): Promise<string> {
  const user = await requireUser();
  if (
    !Number.isInteger(householdId) ||
    householdId < 1 ||
    householdId > 2_147_483_647
  ) {
    return "Invalid household.";
  }

  const confirmation = formData.get("householdName");
  if (typeof confirmation !== "string") {
    return "Type the household name to confirm.";
  }

  let result;
  try {
    result = await deleteHousehold(user.id, householdId, confirmation);
  } catch {
    return "Could not delete the household. Please try again.";
  }

  if (result === "forbidden") {
    return "This household is unavailable or you no longer have admin access.";
  }
  if (result === "name-mismatch") {
    return "The name did not match. Close settings and reload the household before trying again.";
  }

  revalidatePath(`/households/${householdId}`);
  revalidatePath("/");
  redirect("/#households-title");
}
