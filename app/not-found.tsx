/**
 * Shown for unknown URLs, and for households that don't exist or that the
 * signed-in user doesn't belong to (the household page calls `notFound()`).
 */

import { SearchX } from "lucide-react";
import Link from "next/link";
import { StatusPage } from "@/components/status-page";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "Page Not Found" };

export default function NotFound() {
  return (
    <StatusPage
      icon={SearchX}
      title="Page Not Found"
      message="This Page Doesn't Exist, or You Don't Have Access to It. If It's a Household, Ask an Admin for an Invite."
    >
      <Link href="/" className={buttonVariants()}>
        Back to Dashboard
      </Link>
    </StatusPage>
  );
}
