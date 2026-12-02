import { cookies } from "next/headers";
import { parsePersonalPreferences } from "@/utils/personal-preferences";

export function preferencesCookieName(userId: string) {
  return `personal-preferences-${userId}`;
}

export async function loadPersonalPreferences(userId: string) {
  const value = (await cookies()).get(preferencesCookieName(userId))?.value;
  const [householdId, choreFilter, dateFormat] = value?.split("|") ?? [];
  return parsePersonalPreferences(householdId, choreFilter, dateFormat);
}
