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
import HomePage from "./home-page";
import { requireUser } from "@/utils/supabase/auth";

export default async function Page() {
  const user = await requireUser();
  const dashboard = await loadDashboard(user.id);
  return (
    <HomePage {...dashboard} today={new Date().toISOString().slice(0, 10)} />
  );
}
