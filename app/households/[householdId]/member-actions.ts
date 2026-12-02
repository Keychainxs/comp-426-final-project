"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { removeHouseholdMember } from "@/server/db/households";
import { requireUser } from "@/utils/supabase/auth";

export async function removeMember(householdId: number, memberId: string) {
  const user = await requireUser();
  if (
    !Number.isInteger(householdId) ||
    householdId < 1 ||
    householdId > 2_147_483_647 ||
    typeof memberId !== "string" ||
    !memberId ||
    memberId.includes("\0")
  ) {
    return "Invalid Household or Member.";
  }

  const result = await removeHouseholdMember(user.id, householdId, memberId);
  if (result === "forbidden")
    return "Only Household Admins Can Remove Members.";
  if (result === "last-admin")
    return "The Last Admin Cannot Leave the Household.";

  revalidatePath(`/households/${householdId}`);
  revalidatePath("/");
  if (user.id === memberId) redirect("/#households-title");
}
