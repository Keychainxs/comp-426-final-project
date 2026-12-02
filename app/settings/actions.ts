"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { db } from "@/server/db";
import { listHouseholds } from "@/server/db/households";
import { profilesTable } from "@/server/db/schema";
import { preferencesCookieName } from "@/server/personal-preferences";
import { parsePersonalPreferences } from "@/utils/personal-preferences";
import { requireUser } from "@/utils/supabase/auth";
import { createSupabaseServerClient } from "@/utils/supabase/clients/server";

export type SettingsResult = { message: string; ok: boolean };

export async function saveProfile(
  _previous: SettingsResult,
  form: FormData,
): Promise<SettingsResult> {
  const { id } = await requireUser();
  const displayName = form.get("name");
  const displayHandle = form.get("handle");
  const name = typeof displayName === "string" ? displayName.trim() : "";
  const handle = typeof displayHandle === "string" ? displayHandle.trim() : "";

  if (!name || name.length > 100 || name.includes("\0")) {
    return {
      message: "Enter a Display Name Between 1 and 100 Characters.",
      ok: false,
    };
  }
  if (!handle || handle.length > 100 || handle.includes("\0")) {
    return {
      message: "Enter a Handle Between 1 and 100 Characters.",
      ok: false,
    };
  }

  try {
    await db
      .insert(profilesTable)
      .values({ id, name, handle })
      .onConflictDoUpdate({ target: profilesTable.id, set: { name, handle } });
  } catch {
    return {
      message: "Could Not Save Your Profile. Please Try Again.",
      ok: false,
    };
  }

  revalidatePath("/");
  revalidatePath("/settings");
  revalidatePath("/households/[householdId]", "page");
  return { message: "Profile Saved.", ok: true };
}

export async function savePersonalPreferences(
  _previous: SettingsResult,
  form: FormData,
): Promise<SettingsResult> {
  const { id } = await requireUser();
  const preferences = parsePersonalPreferences(
    form.get("householdId"),
    form.get("choreFilter"),
    form.get("dateFormat"),
  );
  if (preferences.householdId) {
    const households = await listHouseholds(id);
    if (!households.some(({ id }) => String(id) === preferences.householdId)) {
      return { message: "Choose a Household You Belong to.", ok: false };
    }
  }

  (await cookies()).set(
    preferencesCookieName(id),
    [
      preferences.householdId,
      preferences.choreFilter,
      preferences.dateFormat,
    ].join("|"),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    },
  );
  revalidatePath("/");
  return { message: "Preferences Saved on This Browser.", ok: true };
}

export async function changePassword(
  _previous: SettingsResult,
  form: FormData,
): Promise<SettingsResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) {
    return { message: "Sign In Again to Change Your Password.", ok: false };
  }
  if (!user.identities?.some(({ provider }) => provider === "email")) {
    return {
      message: "Manage Your Password with Your Sign-In Provider.",
      ok: false,
    };
  }

  const current = form.get("currentPassword");
  const password = form.get("newPassword");
  if (
    typeof current !== "string" ||
    !current ||
    typeof password !== "string" ||
    password.length < 8 ||
    new TextEncoder().encode(password).length > 72
  ) {
    return {
      message:
        "Enter Your Current Password and a New Password Between 8 Characters and 72 Bytes.",
      ok: false,
    };
  }
  if (password !== form.get("confirmPassword")) {
    return { message: "The New Passwords Do Not Match.", ok: false };
  }

  if (!user.email) {
    return {
      message: "Could Not Verify Your Current Password.",
      ok: false,
    };
  }
  const { error: verificationError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: current,
  });
  if (verificationError) {
    return { message: "Your Current Password Is Incorrect.", ok: false };
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error?.code === "reauthentication_needed") {
    return {
      message: "Sign Out and Sign In Again Before Changing Your Password.",
      ok: false,
    };
  }
  if (error) return { message: error.message, ok: false };

  return { message: "Password Changed.", ok: true };
}
