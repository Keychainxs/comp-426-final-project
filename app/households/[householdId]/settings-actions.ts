"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  changeHouseholdMemberRole,
  deleteHousehold,
  leaveHousehold,
  renameHousehold,
  resetHouseholdInvite,
  updateHouseholdTimeZone,
} from "@/server/db/households";
import { requireUser } from "@/utils/supabase/auth";

function isValidHouseholdId(id: number) {
  return Number.isInteger(id) && id >= 1 && id <= 2_147_483_647;
}

export async function saveHouseholdName(
  householdId: number,
  _previousError: string,
  formData: FormData,
): Promise<string> {
  const user = await requireUser();
  if (!isValidHouseholdId(householdId)) return "Invalid Household.";

  let result;
  try {
    result = await renameHousehold(
      user.id,
      householdId,
      formData.get("householdName"),
    );
  } catch {
    return "Could Not Save the Household Name. Please Try Again.";
  }

  if (result === "invalid-name") {
    return "Enter a Household Name Between 1 and 100 Characters.";
  }
  if (result === "forbidden") {
    return "This Household Is Unavailable or You No Longer Have Admin Access.";
  }

  revalidatePath(`/households/${householdId}`);
  revalidatePath("/");
  return "";
}

export async function saveHouseholdMemberRole(
  householdId: number,
  memberId: string,
  role: "admin" | "member",
) {
  const user = await requireUser();
  if (
    !isValidHouseholdId(householdId) ||
    typeof memberId !== "string" ||
    !memberId ||
    memberId.includes("\0") ||
    (role !== "admin" && role !== "member")
  ) {
    return "Invalid Household, Member, or Role.";
  }

  let result;
  try {
    result = await changeHouseholdMemberRole(
      user.id,
      householdId,
      memberId,
      role,
    );
  } catch {
    return "Could Not Change the Role. Please Try Again.";
  }

  if (result === "forbidden") return "Only Household Admins Can Change Roles.";
  if (result === "last-admin")
    return "The Household Must Have at Least One Admin.";
  if (result === "not-member")
    return "This Person Is No Longer a Household Member.";

  revalidatePath(`/households/${householdId}`);
  revalidatePath("/");
  return "";
}

export async function resetInviteLink(householdId: number) {
  const user = await requireUser();
  if (!isValidHouseholdId(householdId)) return "Invalid Household.";

  try {
    if ((await resetHouseholdInvite(user.id, householdId)) === "forbidden") {
      return "Only Household Admins Can Reset the Invite Link.";
    }
  } catch {
    return "Could Not Reset the Invite Link. Please Try Again.";
  }

  revalidatePath(`/households/${householdId}`);
  revalidatePath("/");
  return "";
}

export async function saveHouseholdTimeZone(
  householdId: number,
  _previousError: string,
  formData: FormData,
) {
  const user = await requireUser();
  if (!isValidHouseholdId(householdId)) return "Invalid Household.";

  let result;
  try {
    result = await updateHouseholdTimeZone(
      user.id,
      householdId,
      formData.get("timeZone"),
    );
  } catch {
    return "Could Not Save the Time Zone. Please Try Again.";
  }
  if (result === "invalid-time-zone") return "Enter a Valid Time Zone.";
  if (result === "forbidden")
    return "Only Household Admins Can Change the Time Zone.";

  revalidatePath(`/households/${householdId}`);
  revalidatePath("/");
  return "";
}

export async function confirmLeaveHousehold(householdId: number) {
  const user = await requireUser();
  if (!isValidHouseholdId(householdId)) return "Invalid Household.";

  let result;
  try {
    result = await leaveHousehold(user.id, householdId);
  } catch {
    return "Could Not Leave the Household. Please Try Again.";
  }
  if (result === "last-admin")
    return "The Last Admin Cannot Leave the Household.";
  if (result === "forbidden")
    return "You Are No Longer a Member of This Household.";

  revalidatePath(`/households/${householdId}`);
  revalidatePath("/");
  redirect("/#households-title");
}

export async function confirmHouseholdDeletion(
  householdId: number,
  _previousError: string,
  formData: FormData,
): Promise<string> {
  const user = await requireUser();
  if (!isValidHouseholdId(householdId)) return "Invalid Household.";

  const confirmation = formData.get("householdName");
  if (typeof confirmation !== "string") {
    return "Type the Household Name to Confirm.";
  }

  let result;
  try {
    result = await deleteHousehold(user.id, householdId, confirmation);
  } catch {
    return "Could Not Delete the Household. Please Try Again.";
  }

  if (result === "forbidden") {
    return "This Household Is Unavailable or You No Longer Have Admin Access.";
  }
  if (result === "name-mismatch") {
    return "The Name Did Not Match. Close Settings and Reload the Household Before Trying Again.";
  }

  revalidatePath(`/households/${householdId}`);
  revalidatePath("/");
  redirect("/#households-title");
}
