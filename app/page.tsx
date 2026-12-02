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

import { loadDashboard } from "@/server/db/dashboard";
import { loadPersonalPreferences } from "@/server/personal-preferences";
import HomePage from "./home-page";
import { requireUser } from "@/utils/supabase/auth";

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
  const [dashboard, preferences] = await Promise.all([
    loadDashboard(user.id),
    loadPersonalPreferences(user.id),
  ]);
  return (
    <HomePage
      key={JSON.stringify([inviteCode, preferences])}
      userId={user.id}
      inviteCode={inviteCode}
      preferences={preferences}
      {...dashboard}
    />
  );
}
