"use server";

import { revalidatePath } from "next/cache";
import { completeAssignment } from "@/server/db/dashboard";
import { requireUser } from "@/utils/supabase/auth";

export async function markChoreComplete(id: number) {
  const user = await requireUser();
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) return false;

  const updated = await completeAssignment(user.id, id);
  if (updated) {
    revalidatePath("/");
    revalidatePath("/households/[householdId]", "page");
  }
  return updated;
}
