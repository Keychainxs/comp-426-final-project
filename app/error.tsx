"use client";

/**
 * Shown when a page throws while rendering, for example if the database is
 * unreachable. "Try Again" re-renders the page without a full reload.
 */

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { StatusPage } from "@/components/status-page";
import { Button, buttonVariants } from "@/components/ui/button";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StatusPage
      icon={TriangleAlert}
      title="Something Went Wrong"
      message="We Couldn't Load This Page. Try Again, or Head Back to Your Dashboard."
    >
      <Button type="button" onClick={reset}>
        Try Again
      </Button>
      <Link href="/" className={buttonVariants({ variant: "outline" })}>
        Back to Dashboard
      </Link>
    </StatusPage>
  );
}
