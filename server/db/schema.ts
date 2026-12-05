/**
 * This file defines the entire database schema (all tables).
 *
 * Relations between these tables are defined separately in `relations.ts`
 * using Drizzle's `defineRelations()` API.
 *
 * To configure the Supabase database using this schema as a guide, use the command:
 * ```
 * npx drizzle-kit push
 * ```
 *
 * @author Kishan <kiv@unc.edu>
 * @license MIT
 */

import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  integer,
  pgEnum,
  pgPolicy,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { authenticatedRole } from "drizzle-orm/supabase";

// ---------------------------------------------------------------------------
// Row Level Security
//
// Every table has RLS on. The `anon` role (signed-out users) has no policies,
// so it can read or change nothing. The policies below apply to the
// `authenticated` role, which is used both by the Supabase Data API and by
// server code running through `asUser()` in `server/db/index.ts`.
//
// The `is_household_member`, `is_household_admin`, `shares_household` and
// `assignment_household` helpers, the column grants and the triggers live in
// `supabase/access/*.sql`. Apply them with `npm run db:push`, which runs
// them around `drizzle-kit push`.
//
// NOTE: drizzle-kit does not notice when only a policy's rule changes. To
// change a rule, change it here and also update the live policy (for
// example with `alter policy` in `supabase/access/2-guards.sql`).
// ---------------------------------------------------------------------------

/** The signed-in user's profile ID (`profiles.id` is text, `auth.uid()` is a uuid). */
const uid = sql`(select auth.uid()::text)`;
const isMember = (householdId: unknown) =>
  sql`public.is_household_member(${householdId})`;
const isAdmin = (householdId: unknown) =>
  sql`public.is_household_admin(${householdId})`;

/** A member's role within a household. */
export const memberRoleEnum = pgEnum("member_role", ["admin", "member"]);

/** How often a chore repeats. */
export const choreRecurrenceEnum = pgEnum("chore_recurrence", [
  "one_time",
  "daily",
  "weekly",
  "biweekly",
  "monthly",
]);

/** Whether a chore is in use, temporarily paused, or archived. */
export const choreStatusEnum = pgEnum("chore_status", [
  "active",
  "paused",
  "archived",
]);

/** The state of a request to swap chores. */
export const swapStatusEnum = pgEnum("swap_status", [
  "pending",
  "accepted",
  "declined",
]);

/**
 * Profile writes go through the server only, since deleting a profile
 * cascades to household data.
 *
 * Defines the `profiles` database table with the following fields:
 * - `id` (text, primary key)
 * - `name` (text, required)
 * - `handle` (text, required)
 */
export const profilesTable = pgTable(
  "profiles",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    handle: text("handle").notNull(),
  },
  (t) => [
    // Users can see their own profile and the profiles of people they share a
    // household with. Profile writes go through the server only.
    pgPolicy("profiles_select_self_or_housemates", {
      for: "select",
      to: authenticatedRole,
      using: sql`${t.id} = ${uid} or public.shares_household(${t.id})`,
    }),
  ],
);

/**
 * Defines the `households` database table with the following fields:
 * - `id` (serial, primary key)
 * - `name` (text, required), e.g. "Apt 4B"
 * - `inviteCode` (text, required, unique), shared with others so they can join
 * - `timeZone` (text, default="UTC"), IANA zone for household due dates
 * - `createdBy` (text, foreign key to the `profilesTable.id` column)
 * - `createdAt` (timestamp, default=now())
 */
export const householdsTable = pgTable(
  "households",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    inviteCode: text("invite_code").notNull().unique(),
    timeZone: text("time_zone").notNull().default("UTC"),
    createdBy: text("created_by")
      .notNull()
      .references(() => profilesTable.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    // Creating and joining households happens on the server (see
    // `server/db/households.ts`), so there is no insert policy here.
    pgPolicy("households_select_members", {
      for: "select",
      to: authenticatedRole,
      using: isMember(t.id),
    }),
    pgPolicy("households_update_admins", {
      for: "update",
      to: authenticatedRole,
      using: isAdmin(t.id),
      withCheck: isAdmin(t.id),
    }),
  ],
);

/**
 * Defines the `household_members` database table with the following fields:
 * - `householdId` (integer, foreign key to the `householdsTable.id` column)
 * - `userId` (text, foreign key to the `profilesTable.id` column)
 * - `role` (member_role, default="member")
 * - `joinedAt` (timestamp, default=now())
 * - `isAway` (boolean, default=false), set by the member while they are away
 *
 * This is the join table for the many-to-many relationship between profiles
 * and households: a user can be in many households, and a household has many
 * users. The composite primary key (householdId, userId) means a user can
 * only be in the same household once.
 */
export const householdMembersTable = pgTable(
  "household_members",
  {
    householdId: integer("household_id")
      .notNull()
      .references(() => householdsTable.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => profilesTable.id, { onDelete: "cascade" }),
    role: memberRoleEnum("role").notNull().default("member"),
    joinedAt: timestamp("joined_at").notNull().defaultNow(),
    isAway: boolean("is_away").notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.householdId, t.userId] }),
    pgPolicy("household_members_select_members", {
      for: "select",
      to: authenticatedRole,
      using: isMember(t.householdId),
    }),
    // Members can update their own row. A column grant limits this to
    // `is_away`, so members cannot change their own role.
    pgPolicy("household_members_update_self", {
      for: "update",
      to: authenticatedRole,
      using: sql`${t.userId} = ${uid}`,
      withCheck: sql`${t.userId} = ${uid}`,
    }),
    // Admins can remove other members (not themselves).
    pgPolicy("household_members_delete_admins", {
      for: "delete",
      to: authenticatedRole,
      using: sql`${isAdmin(t.householdId)} and ${t.userId} <> ${uid}`,
    }),
  ],
);

/**
 * Defines the `chores` database table with the following fields:
 * - `id` (serial, primary key)
 * - `householdId` (integer, foreign key to the `householdsTable.id` column)
 * - `name` (text, required)
 * - `description` (text, required)
 * - `pointValue` (integer, default=1), effort points showing how demanding the chore is
 * - `recurrence` (chore_recurrence, default="weekly")
 * - `nextDueDate` (date, optional)
 * - `status` (chore_status, default="active")
 * - `rotationOrder` (text[], default=[]), profile IDs in rotation order
 * - `lastAssignedTo` (text, optional, foreign key to the `profilesTable.id` column)
 *
 * NOTE: Postgres cannot put a foreign key on an array, so the IDs inside
 * `rotationOrder` are checked by the RLS write policy (every ID must be a
 * member of the household), a check constraint (no duplicates), and again
 * by the API procedures that write them.
 */
export const choresTable = pgTable(
  "chores",
  {
    id: serial("id").primaryKey(),
    householdId: integer("household_id")
      .notNull()
      .references(() => householdsTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull(),
    pointValue: integer("point_value").notNull().default(1),
    recurrence: choreRecurrenceEnum("recurrence").notNull().default("weekly"),
    nextDueDate: date("next_due_date"),
    status: choreStatusEnum("status").notNull().default("active"),
    rotationOrder: text("rotation_order")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    lastAssignedTo: text("last_assigned_to").references(
      () => profilesTable.id,
      {
        onDelete: "set null",
      },
    ),
  },
  (t) => {
    const validRotation = sql`${t.rotationOrder} <@ array(select m.user_id from public.household_members m where m.household_id = ${t.householdId})`;
    return [
      check(
        "chores_rotation_order_no_duplicates",
        sql`public.array_has_no_duplicates(${t.rotationOrder})`,
      ),
      pgPolicy("chores_select_members", {
        for: "select",
        to: authenticatedRole,
        using: isMember(t.householdId),
      }),
      // Keep the deployed policy names for in-place upgrades in 2-guards.sql.
      // Column grants and the rotation trigger protect non-management fields.
      pgPolicy("chores_insert_admins", {
        for: "insert",
        to: authenticatedRole,
        withCheck: sql`${isAdmin(t.householdId)} and ${validRotation} and ${t.lastAssignedTo} is null`,
      }),
      pgPolicy("chores_update_admins", {
        for: "update",
        to: authenticatedRole,
        using: isAdmin(t.householdId),
        withCheck: sql`${isAdmin(t.householdId)} and ${validRotation}`,
      }),
      pgPolicy("chores_delete_admins", {
        for: "delete",
        to: authenticatedRole,
        using: isAdmin(t.householdId),
      }),
    ];
  },
);

/**
 * Defines the `chore_assignments` database table with the following fields:
 * - `id` (serial, primary key)
 * - `choreId` (integer, foreign key to the `choresTable.id` column)
 * - `assignedTo` (nullable text, foreign key to `profilesTable.id`)
 * - `dueDate` (date, required)
 * - `awayAssigneeId` (text, optional), the member who can reclaim a temporary handoff.
 * - `completed` (boolean, default=false)
 * - `completedAt` (timestamp with time zone, optional; set when completed)
 * - `cycleDate` (date, optional), the due date of the scheduled cycle this
 *   assignment was created for by the scheduler (`server/db/scheduler.ts`).
 *   Null for assignments made by hand.
 */
export const choreAssignmentsTable = pgTable(
  "chore_assignments",
  {
    id: serial("id").primaryKey(),
    choreId: integer("chore_id")
      .notNull()
      .references(() => choresTable.id, { onDelete: "cascade" }),
    assignedTo: text("assigned_to").references(() => profilesTable.id, {
      onDelete: "set null",
    }),
    awayAssigneeId: text("away_assignee_id").references(() => profilesTable.id, {
      onDelete: "set null",
    }),
    dueDate: date("due_date").notNull(),
    completed: boolean("completed").notNull().default(false),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    cycleDate: date("cycle_date"),
  },
  (t) => {
    const household = sql`public.assignment_household(${t.id})`;
    const choreHousehold = sql`(select c.household_id from public.chores c where c.id = ${t.choreId})`;
    // Unassigned (null) is allowed; otherwise the assignee must be a member.
    const assigneeIsMember = sql`(${t.assignedTo} is null or exists (select 1 from public.household_members m where m.household_id = ${choreHousehold} and m.user_id = ${t.assignedTo}))`;
    return [
      // At most one automatic assignment per chore cycle, even if the
      // scheduler runs twice at once. Manual assignments leave this null.
      uniqueIndex("chore_assignments_one_per_cycle").on(t.choreId, t.cycleDate),
      pgPolicy("chore_assignments_select_members", {
        for: "select",
        to: authenticatedRole,
        using: isMember(household),
      }),
      // Members can complete their own assignments. The
      // `chore_assignments_guard` trigger stops non-admins from changing
      // anything except `completed`.
      pgPolicy("chore_assignments_update_assignee", {
        for: "update",
        to: authenticatedRole,
        using: sql`${t.assignedTo} = ${uid} and ${isMember(household)}`,
        withCheck: sql`${t.assignedTo} = ${uid}`,
      }),
      // Admins can create, override and delete assignments in their household.
      pgPolicy("chore_assignments_insert_admins", {
        for: "insert",
        to: authenticatedRole,
        withCheck: sql`${isAdmin(choreHousehold)} and ${assigneeIsMember}`,
      }),
      pgPolicy("chore_assignments_update_admins", {
        for: "update",
        to: authenticatedRole,
        using: isAdmin(household),
        withCheck: sql`${isAdmin(choreHousehold)} and ${assigneeIsMember}`,
      }),
      pgPolicy("chore_assignments_delete_admins", {
        for: "delete",
        to: authenticatedRole,
        using: isAdmin(household),
      }),
    ];
  },
);

/**
 * Defines the `swap_requests` database table with the following fields:
 * - `id` (serial, primary key)
 * - `requesterAssignmentId` (integer, foreign key to `choreAssignmentsTable.id`)
 * - `recipientAssignmentId` (integer, foreign key to `choreAssignmentsTable.id`)
 * - `requesterId` (text, foreign key to the `profilesTable.id` column)
 * - `recipientId` (text, foreign key to the `profilesTable.id` column)
 * - `status` (swap_status, default="pending")
 */
export const swapRequestsTable = pgTable(
  "swap_requests",
  {
    id: serial("id").primaryKey(),
    requesterAssignmentId: integer("requester_assignment_id")
      .notNull()
      .references(() => choreAssignmentsTable.id, { onDelete: "cascade" }),
    recipientAssignmentId: integer("recipient_assignment_id")
      .notNull()
      .references(() => choreAssignmentsTable.id, { onDelete: "cascade" }),
    requesterId: text("requester_id")
      .notNull()
      .references(() => profilesTable.id, { onDelete: "cascade" }),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => profilesTable.id, { onDelete: "cascade" }),
    status: swapStatusEnum("status").notNull().default("pending"),
  },
  (t) => {
    const requesterHousehold = sql`public.assignment_household(${t.requesterAssignmentId})`;
    return [
      // Only participants who still belong to the household can see it.
      pgPolicy("swap_requests_select_participants", {
        for: "select",
        to: authenticatedRole,
        using: sql`${uid} in (${t.requesterId}, ${t.recipientId}) and ${requesterHousehold} is not null`,
      }),
      // A member can offer one of their own open assignments for another
      // member's open assignment in the same household.
      pgPolicy("swap_requests_insert_own_assignment", {
        for: "insert",
        to: authenticatedRole,
        withCheck: sql`${t.requesterId} = ${uid}
          and ${t.recipientId} <> ${uid}
          and ${t.status} = 'pending'
          and ${isMember(requesterHousehold)}
          and public.assignment_household(${t.recipientAssignmentId}) = ${requesterHousehold}
          and exists (select 1 from public.chore_assignments a where a.id = ${t.requesterAssignmentId} and a.assigned_to = ${t.requesterId} and not a.completed)
          and exists (select 1 from public.chore_assignments a where a.id = ${t.recipientAssignmentId} and a.assigned_to = ${t.recipientId} and not a.completed)
          and exists (select 1 from public.household_members m where m.household_id = ${requesterHousehold} and m.user_id = ${t.recipientId})`,
      }),
      // Only the recipient can accept or decline a pending swap. A column
      // grant limits this to `status`, and the `swap_requests_apply` trigger
      // exchanges the two assignments when a swap is accepted.
      pgPolicy("swap_requests_respond_recipient", {
        for: "update",
        to: authenticatedRole,
        using: sql`${t.recipientId} = ${uid} and ${t.status} = 'pending' and ${requesterHousehold} is not null`,
        withCheck: sql`${t.recipientId} = ${uid} and ${t.status} in ('accepted', 'declined') and ${requesterHousehold} is not null`,
      }),
    ];
  },
);
