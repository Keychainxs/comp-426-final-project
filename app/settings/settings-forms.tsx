"use client";

import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  choreFilters,
  dateFormats,
  parsePersonalPreferences,
} from "@/utils/personal-preferences";
import {
  changePassword,
  savePersonalPreferences,
  saveProfile,
  type SettingsResult,
} from "./actions";

type SettingsAction = (
  state: SettingsResult,
  form: FormData,
) => Promise<SettingsResult>;

const selectClass =
  "h-9 w-full rounded-md border border-input bg-white px-3 text-sm dark:bg-background";

function SettingsForm({
  action,
  label,
  children,
}: {
  action: SettingsAction;
  label: string;
  children: ReactNode;
}) {
  const [result, submit, pending] = useActionState(action, {
    message: "",
    ok: false,
  });

  return (
    <form action={submit} className="space-y-3" aria-busy={pending}>
      <fieldset disabled={pending} className="space-y-3">
        {children}
      </fieldset>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : label}
      </Button>
      {result.message && (
        <p className="text-sm" role={result.ok ? "status" : "alert"}>
          {result.message}
        </p>
      )}
    </form>
  );
}

export function ProfileForm({
  name,
  handle,
}: {
  name: string;
  handle: string;
}) {
  return (
    <SettingsForm action={saveProfile} label="Save Profile">
      <div className="space-y-1">
        <Label htmlFor="profile-name">Display Name</Label>
        <Input
          className="bg-white dark:bg-transparent"
          id="profile-name"
          name="name"
          autoComplete="name"
          defaultValue={name}
          maxLength={100}
          required
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="profile-handle">Handle</Label>
        <Input
          className="bg-white dark:bg-transparent"
          id="profile-handle"
          name="handle"
          autoComplete="nickname"
          defaultValue={handle}
          maxLength={100}
          required
        />
      </div>
    </SettingsForm>
  );
}

export function PreferencesForm({
  preferences,
  households,
}: {
  preferences: ReturnType<typeof parsePersonalPreferences>;
  households: { id: number; name: string }[];
}) {
  return (
    <SettingsForm action={savePersonalPreferences} label="Save Preferences">
      <div className="space-y-1">
        <Label htmlFor="default-household">Default Household</Label>
        <select
          id="default-household"
          name="householdId"
          className={selectClass}
          defaultValue={preferences.householdId}
        >
          <option value="">All Households</option>
          {households.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="default-chores">Default Chore Filter</Label>
        <select
          id="default-chores"
          name="choreFilter"
          className={selectClass}
          defaultValue={preferences.choreFilter}
        >
          {Object.entries(choreFilters).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="date-format">Date Format</Label>
        <select
          id="date-format"
          name="dateFormat"
          className={selectClass}
          defaultValue={preferences.dateFormat}
        >
          {Object.entries(dateFormats).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <p className="text-sm text-[color:var(--dashboard-muted)]">
        Applies on This Browser.
      </p>
    </SettingsForm>
  );
}

export function PasswordForm() {
  return (
    <SettingsForm action={changePassword} label="Change Password">
      <div className="space-y-1">
        <Label htmlFor="current-password">Current Password</Label>
        <Input
          className="bg-white dark:bg-transparent"
          id="current-password"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="new-password">New Password</Label>
        <Input
          className="bg-white dark:bg-transparent"
          id="new-password"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="confirm-password">Confirm New Password</Label>
        <Input
          className="bg-white dark:bg-transparent"
          id="confirm-password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </div>
    </SettingsForm>
  );
}
