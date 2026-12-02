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
  date,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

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
 * Access goes through the server connection. RLS blocks direct browser
 * access, including profile writes that could cascade to household data.
 *
 * Defines the `profiles` database table with the following fields:
 * - `id` (text, primary key)
 * - `name` (text, required)
 * - `handle` (text, required)
 */
export const profilesTable = pgTable("profiles", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  handle: text("handle").notNull(),
}).enableRLS();

/**
 * Defines the `households` database table with the following fields:
 * - `id` (serial, primary key)
 * - `name` (text, required), e.g. "Apt 4B"
 * - `inviteCode` (text, required, unique), shared with others so they can join
 * - `timeZone` (text, default="UTC"), IANA zone for household due dates
 * - `createdBy` (text, foreign key to the `profilesTable.id` column)
 * - `createdAt` (timestamp, default=now())
 */
export const householdsTable = pgTable("households", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  inviteCode: text("invite_code").notNull().unique(),
  timeZone: text("time_zone").notNull().default("UTC"),
  createdBy: text("created_by")
    .notNull()
    .references(() => profilesTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}).enableRLS();

/**
 * Defines the `household_members` database table with the following fields:
 * - `householdId` (integer, foreign key to the `householdsTable.id` column)
 * - `userId` (text, foreign key to the `profilesTable.id` column)
 * - `role` (member_role, default="member")
 * - `joinedAt` (timestamp, default=now())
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
  },
  (t) => [primaryKey({ columns: [t.householdId, t.userId] })],
).enableRLS();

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
 * `rotationOrder` must be checked by the API procedures that write them.
 */
export const choresTable = pgTable("chores", {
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
  lastAssignedTo: text("last_assigned_to").references(() => profilesTable.id, {
    onDelete: "set null",
  }),
}).enableRLS();

/**
 * Defines the `chore_assignments` database table with the following fields:
 * - `id` (serial, primary key)
 * - `choreId` (integer, foreign key to the `choresTable.id` column)
 * - `assignedTo` (text, foreign key to the `profilesTable.id` column)
 * - `dueDate` (date, required)
 * - `completed` (boolean, default=false)
 * - `completedAt` (timestamp with time zone, optional; set when completed)
 */
export const choreAssignmentsTable = pgTable("chore_assignments", {
  id: serial("id").primaryKey(),
  choreId: integer("chore_id")
    .notNull()
    .references(() => choresTable.id, { onDelete: "cascade" }),
  assignedTo: text("assigned_to")
    .notNull()
    .references(() => profilesTable.id, { onDelete: "cascade" }),
  dueDate: date("due_date").notNull(),
  completed: boolean("completed").notNull().default(false),
  completedAt: timestamp("completed_at", { withTimezone: true }),
}).enableRLS();

/**
 * Defines the `swap_requests` database table with the following fields:
 * - `id` (serial, primary key)
 * - `requesterAssignmentId` (integer, foreign key to `choreAssignmentsTable.id`)
 * - `recipientAssignmentId` (integer, foreign key to `choreAssignmentsTable.id`)
 * - `requesterId` (text, foreign key to the `profilesTable.id` column)
 * - `recipientId` (text, foreign key to the `profilesTable.id` column)
 * - `status` (swap_status, default="pending")
 */
export const swapRequestsTable = pgTable("swap_requests", {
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
}).enableRLS();
