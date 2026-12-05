/**
 * Route for the home page (`/`).
 *
 * This is a Server Component. It runs only on the server, where it loads the
 * currently signed in user. If the user is not logged in, they are redirected
 * to the login page. Otherwise, the interactive home page (`home-page.tsx`)
 * is rendered.
 *
 * @author Kishan <kiv@unc.edu>
 * @license MIT
 */

import { loadProfileName } from "@/server/db/profiles";
import { loadDashboard } from "@/server/db/dashboard";
import { loadPersonalPreferences } from "@/server/personal-preferences";
import HomePage from "./home-page";
import type { Metadata } from "next";
import { requireUser } from "@/utils/supabase/auth";

export const metadata: Metadata = { title: "Dashboard" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string | string[] }>;
}) {
  const { invite } = await searchParams;
  const inviteCode = typeof invite === "string" ? invite : "";
  const user = await requireUser(
    inviteCode
      ? `/login?${new URLSearchParams({ invite: inviteCode })}`
      : "/login",
  );
  const [dashboard, preferences, profileName] = await Promise.all([
    loadDashboard(user.id),
    loadPersonalPreferences(user.id),
    loadProfileName(user.id),
  ]);
  return (
    <HomePage
      key={JSON.stringify([inviteCode, preferences])}
      profileName={profileName}
      initialNow={new Date().toISOString()}
      inviteCode={inviteCode}
      preferences={preferences}
      {...dashboard}
    />
  );
}
