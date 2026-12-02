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
    return "Invalid household or member.";
  }

  const result = await removeHouseholdMember(user.id, householdId, memberId);
  if (result === "forbidden")
    return "Only household admins can remove members.";
  if (result === "last-admin")
    return "The last admin cannot leave the household.";

  revalidatePath(`/households/${householdId}`);
  revalidatePath("/");
  if (user.id === memberId) redirect("/#households-title");
}
