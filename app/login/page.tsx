/**
 * This is the login page of the application, allowing users to log in.
 *
 * @author Kishan <kiv@unc.edu>
 * @license MIT
 */

"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AuthField,
  AuthLayout,
  authInput,
  authLink,
  authPrimaryButton,
} from "@/components/auth-layout";
import { createSupabaseComponentClient } from "@/utils/supabase/clients/component";
import { api } from "@/utils/trpc/api";
import { ArrowRight, Lock, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { householdInvitePath } from "@/utils/household-invites";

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
    <AuthLayout
      badge="Welcome Back"
      title="Good To See You Again."
      subtitle="Pick Up Where You Left Off. Your Chores and Households Are Waiting."
      heading="Log In."
      switchLink={
        <>
          Don&apos;t Have an Account?{" "}
          <Link href={`/signup${inviteQuery}`} className={authLink}>
            Sign Up Here!
          </Link>
        </>
      }
    >
      <div className="space-y-5">
        <AuthField htmlFor="email" label="Email" icon={Mail}>
          <Input
            id="email"
            className={authInput}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="m@example.com"
            required
          />
        </AuthField>
        <AuthField htmlFor="password" label="Password" icon={Lock}>
          <Input
            id="password"
            className={authInput}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </AuthField>
        <Button className={authPrimaryButton} onClick={logIn}>
          Log In
          <ArrowRight aria-hidden="true" className="transition-transform motion-safe:group-hover:translate-x-0.5" />
        </Button>
        <div className="flex items-center gap-3 text-xs tracking-wider text-[color:var(--dashboard-muted)] uppercase">
          <span aria-hidden="true" className="h-px flex-1 bg-[var(--dashboard-divider)]" />
          or
          <span aria-hidden="true" className="h-px flex-1 bg-[var(--dashboard-divider)]" />
        </div>
        <Button
          variant="outline"
          className="h-12 w-full rounded-xl border-[var(--dashboard-control-border)] bg-transparent text-[color:var(--dashboard-foreground)] shadow-none hover:bg-[var(--dashboard-neutral)] hover:text-[color:var(--dashboard-foreground)] focus-visible:ring-2 focus-visible:ring-[var(--dashboard-accent)]"
          onClick={signInWithGoogle}
        >
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#4285F4" d="M43.61 24.46c0-1.36-.12-2.66-.35-3.92H24v7.42h11a9.4 9.4 0 0 1-4.08 6.18v5.12h6.6c3.86-3.56 6.09-8.8 6.09-14.8Z" />
            <path fill="#34A853" d="M24 44c5.51 0 10.13-1.83 13.52-4.94l-6.6-5.12c-1.83 1.23-4.17 1.98-6.92 1.98-5.33 0-9.85-3.6-11.47-8.46H5.72v5.28A20.42 20.42 0 0 0 24 44Z" />
            <path fill="#FBBC05" d="M12.53 27.46a12.1 12.1 0 0 1 0-7.72v-5.28H5.72a20 20 0 0 0 0 18.28l6.81-5.28Z" />
            <path fill="#EA4335" d="M24 11.28c3.01 0 5.71 1.03 7.84 3.1l5.88-5.88C34.16 5.18 29.51 3.2 24 3.2a20.42 20.42 0 0 0-18.28 11.26l6.81 5.28c1.62-4.86 6.14-8.46 11.47-8.46Z" />
          </svg>
          Continue with Google
        </Button>
      </div>
    </AuthLayout>
  );
}
