/**
 * This is the login page of the application, allowing users to log in.
 *
 * @author Kishan <kiv@unc.edu>
 * @license MIT
 */

"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createSupabaseComponentClient } from "@/utils/supabase/clients/component";
import { api } from "@/utils/trpc/api";
import { Box } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { householdInvitePath } from "@/utils/household-invites";
import { APP_NAME } from "@/utils/config";

export default function LoginPage() {
  return (
    <Suspense>
      <LoginPageContent />
    </Suspense>
  );
}

function LoginPageContent() {
  const invite = useSearchParams().get("invite");
  const inviteQuery = invite ? `?${new URLSearchParams({ invite })}` : "";
  // Create necessary hooks for clients and providers.
  const router = useRouter();
  const supabase = createSupabaseComponentClient();
  const apiUtils = api.useUtils();

  // Create states for each field in the form.
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Signs the user in, alerting on error. On success, refreshes all cached
  // queries (so the header shows the new user) and goes to the home page.
  const logIn = async () => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email,
      password: password,
    });

    if (error) {
      window.alert(error.message);
      return;
    }

    await apiUtils.invalidate();
    router.push(invite ? householdInvitePath(invite) : "/");
    router.refresh();
  };

  const signInWithGoogle = async () => {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${window.location.origin}/auth/callback${inviteQuery}` },
  });
  if (error) window.alert(error.message);
};

  return (
    <div className="bg-background flex min-h-[calc(100svh-164px)] flex-col items-center justify-center gap-6 p-6 md:p-10">
      <div className="w-full max-w-sm">
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-6">
            <div className="flex flex-col items-center gap-2">
              <a
                href="#"
                className="flex flex-col items-center gap-2 font-medium"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-md">
                  <Box className="size-6" />
                </div>
              </a>
              <h1 className="text-xl font-bold">Log In to {APP_NAME}</h1>
              <div className="text-center text-sm">
                Don&apos;t Have an Account?{" "}
                <Link href={`/signup${inviteQuery}`} className="underline underline-offset-4">
                  Sign Up Here!
                </Link>
              </div>
            </div>
            <div className="flex flex-col gap-6">
              <div className="grid gap-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="m@example.com"
                  required
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="email">Password</Label>
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              <Button className="w-full" onClick={logIn}>
                Login
              </Button>

              <Button variant="outline" className="w-full" onClick={signInWithGoogle}>
                Continue with Google
              </Button>

            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
