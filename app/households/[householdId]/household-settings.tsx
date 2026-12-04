"use client";

import { ChevronDown, Settings } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { Button, pastelDestructiveButton } from "@/components/ui/button";
import {
  dialogActions,
  dialogBody,
  dialogButton,
  dialogHeader,
  dialogIcon,
  dialogInput,
  dialogPanel,
  dialogPrimaryButton,
  dialogTitle,
} from "@/components/ui/dialog-styles";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  householdTimeZoneLabel,
  householdTimeZones,
} from "@/utils/household-dates";
import { HouseholdInvite } from "./household-invite";
import {
  confirmHouseholdDeletion,
  confirmLeaveHousehold,
  resetInviteLink,
  saveHouseholdName,
  saveHouseholdMemberRole,
  saveHouseholdTimeZone,
} from "./settings-actions";

type HouseholdMember = { id: string; name: string; role: "admin" | "member" };
type RoleChange = { member: HouseholdMember; role: HouseholdMember["role"] };

function roleLabel(role: HouseholdMember["role"]) {
  return role === "admin" ? "Admin" : "Member";
}

export function HouseholdSettings({
  householdId,
  name,
  isAdmin,
  inviteCode,
  timeZone,
  canLeave,
  members,
}: {
  householdId: number;
  name: string;
  isAdmin: boolean;
  inviteCode: string | null;
  timeZone: string;
  canLeave: boolean;
  members: HouseholdMember[];
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [membersOpen, setMembersOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<
    "delete" | "leave" | "reset" | RoleChange | null
  >(null);

  const roleChange =
    confirmation && typeof confirmation === "object" ? confirmation : null;
  const adminCount = members.filter(({ role }) => role === "admin").length;

  function openSettings() {
    const box = dialog.current;
    if (!box || box.open) return;

    box.style.height = "";
    box.showModal();
    // Keep the dialog at its opening height when the member list expands.
    box.style.height = `${box.offsetHeight}px`;
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={openSettings}
        className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-[color:var(--dashboard-secondary)] hover:bg-[var(--dashboard-surface)] hover:text-[color:var(--dashboard-foreground)] focus-visible:outline-2"
      >
        <Settings size={19} aria-hidden="true" /> Household Settings
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="household-settings-title"
        aria-describedby={
          confirmation === "delete" ? "delete-household-description" : undefined
        }
        onClose={() => {
          setConfirmation(null);
          setMembersOpen(false);
        }}
        className={dialogPanel}
      >
        <div className={dialogHeader}>
          <div className="flex min-w-0 items-center gap-4">
            <span className={dialogIcon}>
              <Settings size={23} aria-hidden="true" />
            </span>
            <h2 id="household-settings-title" className={dialogTitle}>
              {confirmation === "delete"
                ? `Delete ${name}?`
                : confirmation === "leave"
                  ? `Leave ${name}?`
                  : confirmation === "reset"
                    ? "Reset Invite Link?"
                    : roleChange
                      ? `Change ${roleChange.member.name}’s Role?`
                      : "Household Settings"}
            </h2>
          </div>
        </div>
        <div className={`space-y-5 [overflow-wrap:anywhere] ${dialogBody}`}>
          {isAdmin && confirmation === "delete" ? (
            <DeleteConfirmation
              householdId={householdId}
              name={name}
              onCancel={() => setConfirmation(null)}
            />
          ) : roleChange ? (
            <SettingsConfirmation
              key={roleChange.member.id}
              action={() =>
                saveHouseholdMemberRole(
                  householdId,
                  roleChange.member.id,
                  roleChange.role,
                )
              }
              description={`${roleChange.member.name} Will Become a Household ${roleLabel(roleChange.role)}.`}
              label={`Confirm ${roleLabel(roleChange.role)} Role`}
              destructive={false}
              onComplete={() => setConfirmation(null)}
            />
          ) : confirmation === "leave" || confirmation === "reset" ? (
            <SettingsConfirmation
              key={confirmation}
              action={() =>
                confirmation === "leave"
                  ? confirmLeaveHousehold(householdId)
                  : resetInviteLink(householdId)
              }
              description={
                confirmation === "leave"
                  ? "You’ll Lose Access to This Household and Will Need an Invite to Rejoin."
                  : "The Current Invite Link and Code Will Stop Working."
              }
              label={
                confirmation === "leave" ? "Leave Household" : "Reset Invite Link"
              }
              destructive={confirmation === "leave"}
              onComplete={() => setConfirmation(null)}
            />
          ) : (
            <>
              <section className="space-y-1">
                <h3 className="font-semibold">General</h3>
                {isAdmin ? (
                  <RenameHouseholdForm
                    key={name}
                    householdId={householdId}
                    name={name}
                  />
                ) : (
                  <dl>
                    <dt className="text-sm text-[color:var(--dashboard-muted)]">
                      Household Name
                    </dt>
                    <dd>{name}</dd>
                  </dl>
                )}
              </section>
              <section className="space-y-1">
                {isAdmin ? (
                  <TimeZoneForm
                    key={timeZone}
                    householdId={householdId}
                    timeZone={timeZone}
                  />
                ) : (
                  <dl>
                    <dt className="text-sm text-[color:var(--dashboard-muted)]">
                      Time Zone
                    </dt>
                    <dd>{householdTimeZoneLabel(timeZone)}</dd>
                  </dl>
                )}
              </section>
              <details
                className="group space-y-1"
                open={membersOpen}
                onToggle={(event) => setMembersOpen(event.currentTarget.open)}
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg font-semibold text-[color:var(--dashboard-accent)] focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
                  Members
                  <ChevronDown
                    size={16}
                    className="group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <ul className="divide-y divide-[var(--dashboard-divider)]">
                  {members.map((member) => {
                    const role = member.role === "admin" ? "member" : "admin";
                    const isLastAdmin =
                      member.role === "admin" && adminCount === 1;
                    return (
                      <li
                        key={member.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2"
                      >
                        <div className="min-w-0">
                          <p className="font-medium">{member.name}</p>
                          <p className="text-sm text-[color:var(--dashboard-muted)]">
                            {roleLabel(member.role)}
                          </p>
                        </div>
                        {isAdmin && !isLastAdmin && (
                          <Button
                            className={dialogButton}
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setConfirmation({ member, role })}
                            aria-label={`Make ${member.name} ${roleLabel(role)}`}
                          >
                            {role === "admin" ? "Make Admin" : "Make Member"}
                          </Button>
                        )}
                        {isAdmin && isLastAdmin && (
                          <span className="text-sm text-[color:var(--dashboard-muted)]">
                            Only Admin
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </details>
              {isAdmin && inviteCode !== null && (
                <section>
                  <h3 className="font-semibold">Invites</h3>
                  <HouseholdInvite
                    key={inviteCode}
                    code={inviteCode}
                    buttonClassName={dialogButton}
                  />
                  <Button
                    className={`mt-3 ${dialogButton}`}
                    type="button"
                    variant="outline"
                    onClick={() => setConfirmation("reset")}
                  >
                    Reset Invite Link
                  </Button>
                </section>
              )}
              <div className={dialogActions}>
                <Button
                  className={dialogButton}
                  type="button"
                  variant="outline"
                  onClick={() => dialog.current?.close()}
                >
                  Close
                </Button>
                {canLeave && (
                  <Button
                    className={`${dialogButton} ${pastelDestructiveButton}`}
                    type="button"
                    variant="destructive"
                    onClick={() => setConfirmation("leave")}
                  >
                    Leave Household
                  </Button>
                )}
                {isAdmin && (
                  <Button
                    className={`${dialogButton} ${pastelDestructiveButton}`}
                    type="button"
                    variant="destructive"
                    onClick={() => setConfirmation("delete")}
                  >
                    Delete Household
                  </Button>
                )}
              </div>
              {!canLeave && (
                <p className="text-sm text-[color:var(--dashboard-muted)]">
                  The Last Admin Cannot Leave the Household.
                </p>
              )}
            </>
          )}
        </div>
      </dialog>
    </>
  );
}

function RenameHouseholdForm({
  householdId,
  name,
}: {
  householdId: number;
  name: string;
}) {
  const [draft, setDraft] = useState(name);
  const [error, submit, pending] = useActionState(
    saveHouseholdName.bind(null, householdId),
    "",
  );
  const trimmedName = draft.trim();

  return (
    <form action={submit} className="space-y-2" aria-busy={pending}>
      <Label htmlFor="rename-household-name">Household Name</Label>
      <Input
        className={dialogInput}
        id="rename-household-name"
        name="householdName"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        maxLength={100}
        readOnly={pending}
        required
      />
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <Button
        className={`${dialogButton} ${dialogPrimaryButton}`}
        type="submit"
        disabled={pending || !trimmedName || trimmedName === name}
      >
        {pending ? "Saving…" : "Save Name"}
      </Button>
    </form>
  );
}

function TimeZoneForm({
  householdId,
  timeZone,
}: {
  householdId: number;
  timeZone: string;
}) {
  const [draft, setDraft] = useState(timeZone);
  const [error, submit, pending] = useActionState(
    saveHouseholdTimeZone.bind(null, householdId),
    "",
  );

  return (
    <form action={submit} className="space-y-2" aria-busy={pending}>
      <Label htmlFor="household-time-zone">Time Zone</Label>
      <select
        id="household-time-zone"
        name="timeZone"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        disabled={pending}
        className={`border-input border text-sm ${dialogInput}`}
      >
        {!householdTimeZones.some(([value]) => value === timeZone) && (
          <option value={timeZone}>{householdTimeZoneLabel(timeZone)}</option>
        )}
        {householdTimeZones.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <Button
        className={`${dialogButton} ${dialogPrimaryButton}`}
        type="submit"
        disabled={pending || draft === timeZone}
      >
        {pending ? "Saving…" : "Save Time Zone"}
      </Button>
    </form>
  );
}

function SettingsConfirmation({
  action,
  description,
  label,
  destructive,
  onComplete,
}: {
  action: () => Promise<string>;
  description: string;
  label: string;
  destructive: boolean;
  onComplete: () => void;
}) {
  const [error, submit, pending] = useActionState(async () => {
    const result = await action();
    if (!result) onComplete();
    return result;
  }, "");

  return (
    <form action={submit} className="space-y-4" aria-busy={pending}>
      <p className="text-sm">{description}</p>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <div className={dialogActions}>
        <Button
          className={dialogButton}
          type="button"
          variant="outline"
          onClick={onComplete}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button
          className={
            `${dialogButton} ${destructive ? pastelDestructiveButton : dialogPrimaryButton}`
          }
          type="submit"
          variant={destructive ? "destructive" : "default"}
          disabled={pending}
        >
          {pending ? "Working…" : label}
        </Button>
      </div>
    </form>
  );
}

function DeleteConfirmation({
  householdId,
  name,
  onCancel,
}: {
  householdId: number;
  name: string;
  onCancel: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  const [confirmation, setConfirmation] = useState("");
  const [error, submit, pending] = useActionState(
    confirmHouseholdDeletion.bind(null, householdId),
    "",
  );

  return (
    <form action={submit} className="space-y-4" aria-busy={pending}>
      <p id="delete-household-description" className="text-sm">
        Deleting This Household Permanently Removes Its Chores, Assignments,
        Swap Requests, Memberships, and Invite Access.
      </p>
      <div className="space-y-2">
        <Label htmlFor="delete-household-name">
          Type the Household Name to Confirm
        </Label>
        <Input
          className={dialogInput}
          id="delete-household-name"
          ref={input}
          name="householdName"
          autoComplete="off"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          readOnly={pending}
          required
        />
      </div>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <div className={dialogActions}>
        <Button
          className={dialogButton}
          type="button"
          variant="outline"
          disabled={pending}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          className={`${dialogButton} ${pastelDestructiveButton}`}
          type="submit"
          variant="destructive"
          disabled={pending || confirmation !== name}
        >
          {pending ? "Deleting…" : "Delete Household"}
        </Button>
      </div>
    </form>
  );
}
