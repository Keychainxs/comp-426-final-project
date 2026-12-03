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
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { api } from "@/utils/trpc/api";
import { APP_NAME } from "@/utils/config";

export default function Header() {
  // Create necessary hooks for clients and providers.
  const supabase = createSupabaseComponentClient();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        const nextUserId = session?.user.id ?? null;
        setUserId(nextUserId);
        if (!nextUserId) {
          queryClient.removeQueries({
            queryKey: getQueryKey(
              api.profiles.getAuthedUserProfile,
              undefined,
              "query",
            ),
            exact: true,
          });
        }
      },
    );

    return () => subscription.unsubscribe();
  }, [supabase]);

  // Fetch the user profile data so that it can be displayed in the header.
  const { data } = api.profiles.getAuthedUserProfile.useQuery(undefined, {
    enabled: Boolean(userId),
    retry: (failureCount, error) =>
      error.data?.code !== "UNAUTHORIZED" && failureCount < 3,
  });

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-2 px-3 pt-3">
      {/* Link on the top left. */}
      <Link href="/" className="flex items-center gap-3">
        <Box className="h-6 w-6" />
        <p className="text-lg font-bold">{APP_NAME}</p>
      </Link>
      {userId && data && (
        <div className="flex items-center gap-3">
          <ModeToggle />
          {/* Dropdown menu for the user, if it exists. */}
          <DropdownMenu>
            <DropdownMenuTrigger>
              <Avatar className="mt-1">
                <AvatarFallback>
                  {data.name!.slice(0, 2).toUpperCase()}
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
                  queryClient.removeQueries({
                    queryKey: getQueryKey(
                      api.profiles.getAuthedUserProfile,
                      undefined,
                      "query",
                    ),
                    exact: true,
                  });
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
