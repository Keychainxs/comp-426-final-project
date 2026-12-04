/**
 * This is the signup page of the application, allowing users to register.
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
import { ArrowRight, AtSign, Lock, Mail, User } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { householdInvitePath } from "@/utils/household-invites";

export default function SignUpPage() {
  return (
    <Suspense>
      <SignUpPageContent />
    </Suspense>
  );
}

function SignUpPageContent() {
  const invite = useSearchParams().get("invite");
  const inviteQuery = invite ? `?${new URLSearchParams({ invite })}` : "";
  // Create necessary hooks for clients and providers.
  const router = useRouter();
  const supabase = createSupabaseComponentClient();
  const apiUtils = api.useUtils();

  // Create states for each field in the form.
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [password, setPassword] = useState("");

  // Creates the mutation function that, when called, calls the tRPC
  // API endpoint for handling a new user sign up.
  const { mutate: handleNewUser } = api.profiles.handleNewUser.useMutation();

  // Signs the user up, alerting on error. On success, creates the matching
  // row in the `profiles` table, refreshes cached queries and goes home.
  const signUp = async () => {
    const { error } = await supabase.auth.signUp({
      email: email,
      password: password,
    });

    if (error) {
      window.alert(error.message);
      return;
    }

    handleNewUser(
      { name: name, handle: handle },
      {
        onSuccess: () => {
          apiUtils.invalidate();
          router.push(invite ? householdInvitePath(invite) : "/");
          router.refresh();
        },

        onError: (err) => {
          window.alert(err.message);
        },
      },
    );
  };

  return (
    <AuthLayout
      badge="Get Started"
      title="Your Home, Organized."
      subtitle="Create Households, Split Chores, and Keep Everyone on Schedule."
      heading="Create Your Account."
      switchLink={
        <>
          Already Have an Account?{" "}
          <Link href={`/login${inviteQuery}`} className={authLink}>
            Log In Here!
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
        <AuthField htmlFor="name" label="Name" icon={User}>
          <Input
            id="name"
            className={authInput}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Sample Name"
            required
          />
        </AuthField>
        <AuthField htmlFor="handle" label="Handle" icon={AtSign}>
          <Input
            id="handle"
            className={authInput}
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            placeholder="ramses"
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
        <Button className={authPrimaryButton} onClick={signUp}>
          Sign Up
          <ArrowRight aria-hidden="true" className="transition-transform motion-safe:group-hover:translate-x-0.5" />
        </Button>
      </div>
    </AuthLayout>
  );
}
