/**
 * Header component appearing at the top of all pages.
 *
 * @author Kishan <kiv@unc.edu>
 * @license MIT
 */

"use client";

import { Box, LogOut } from "lucide-react";
import Link from "next/link";
import { ModeToggle } from "./ui/mode-toggle";
import { Avatar, AvatarFallback } from "./ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { createSupabaseComponentClient } from "@/utils/supabase/clients/component";
import { useRouter } from "next/navigation";
import { APP_NAME } from "@/utils/config";

export default function Header({
  signedIn,
  profileName,
}: {
  signedIn: boolean;
  profileName: string | null;
}) {
  const supabase = createSupabaseComponentClient();
  const router = useRouter();

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-2 px-3 pt-3">
      {/* Link on the top left. */}
      <Link href="/" className="flex items-center gap-3">
        <Box className="h-6 w-6" />
        <p className="text-lg font-bold">{APP_NAME}</p>
      </Link>
      {signedIn && (
        <div className="flex items-center gap-3">
          <ModeToggle />
          {/* Dropdown menu for the user, if it exists. */}
          <DropdownMenu>
            <DropdownMenuTrigger aria-label="Account">
              <Avatar className="mt-1">
                <AvatarFallback>
                  {profileName?.trim().slice(0, 2).toUpperCase() || "?"}
                </AvatarFallback>
              </Avatar>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={async () => {
                  const { error } = await supabase.auth.signOut();
                  if (error) {
                    window.alert(error.message);
                    return;
                  }
                  router.push("/login");
                  router.refresh();
                }}
              >
                <LogOut /> Sign Out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </header>
  );
}
