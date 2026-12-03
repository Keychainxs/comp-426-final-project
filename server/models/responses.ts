/**
 * This file contains all of the Zod validation models
 * used to ensure that our tRPC API functions ultimately
 * return data in the correct format.
 *
 * Zod is the industry standard for schema validation.
 * It allows for easy casting of and validation of data.
 *
 * Zod types are defined as objects that contains fields.
 * We can compose Zod types as well as shown below.
 *
 * To access the pure type of any Zod model, we can use:
 * z.infer<typeof Model>
 *
 * In the future, we will use Zod in many more places, so
 * it is good to introduce it here.
 *
 * @author Kishan <kiv@unc.edu>
 * @license MIT
 */

import { z } from "zod";

/** Defines the schema for profile data. */
export const Profile = z.object({
  id: z.string(),
  name: z.string(),
  handle: z.string(),
});

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

/** A calendar date as a string in the form "YYYY-MM-DD" (e.g. "2026-12-01"). */
const DateString = z.string().date();

/** NOTE: Keep these enums in sync with the enums in `server/db/schema.ts`. */
export const MemberRole = z.enum(["admin", "member"]);
export const ChoreRecurrence = z.enum([
  "one_time",
  "daily",
  "weekly",
  "biweekly",
  "monthly",
]);
export const ChoreStatus = z.enum(["active", "paused", "archived"]);
export const SwapStatus = z.enum(["pending", "accepted", "declined"]);

// ---------------------------------------------------------------------------
// Households
// ---------------------------------------------------------------------------

/** Defines the schema for a household. */
export const Household = z.object({
  id: z.number(),
  name: z.string(),
  inviteCode: z.string(),
  createdBy: z.string(),
  createdAt: z.date({ coerce: true }),
});

/** Defines the schema for a household plus the current user's role in it. */
export const HouseholdWithRole = Household.extend({ role: MemberRole });

/** Defines the schema for one member of a household. */
export const HouseholdMember = z.object({
  user: Profile,
  role: MemberRole,
  joinedAt: z.date({ coerce: true }),
});

// ---------------------------------------------------------------------------
// Chores
// ---------------------------------------------------------------------------

/** Defines the schema for a chore. */
export const Chore = z.object({
  id: z.number(),
  householdId: z.number(),
  name: z.string(),
  description: z.string(),
  pointValue: z.number(),
  recurrence: ChoreRecurrence,
  nextDueDate: DateString.nullable(),
  status: ChoreStatus,
  rotationOrder: z.string().array(),
  lastAssignedTo: z.string().nullable(),
});

// ---------------------------------------------------------------------------
// Chore assignments
// ---------------------------------------------------------------------------

/** Defines the schema for a chore assignment. */
export const ChoreAssignment = z.object({
  id: z.number(),
  choreId: z.number(),
  assignedTo: z.string().nullable(),
  dueDate: DateString,
  completed: z.boolean(),
  completedAt: z.date().nullable(),
});

/** Defines the schema for an assignment together with the chore it is for. */
export const AssignmentWithChore = ChoreAssignment.extend({ chore: Chore });

/**
 * Defines the schema for the Chores dashboard: assignments in households the
 * current user belongs to, grouped into overdue, upcoming, and completed views.
 */
export const Dashboard = z.object({
  overdue: AssignmentWithChore.array(),
  upcoming: AssignmentWithChore.array(),
  completed: AssignmentWithChore.array(),
});

// ---------------------------------------------------------------------------
// Swap requests
// ---------------------------------------------------------------------------

/** Defines the schema for a swap request. */
export const SwapRequest = z.object({
  id: z.number(),
  requesterAssignmentId: z.number(),
  recipientAssignmentId: z.number(),
  requesterId: z.string(),
  recipientId: z.string(),
  status: SwapStatus,
});

/**
 * Defines the schema for a swap request with the people and assignments
 * involved, ready to display in a list.
 */
export const SwapRequestDetails = SwapRequest.extend({
  requester: Profile,
  recipient: Profile,
  requesterAssignment: AssignmentWithChore,
  recipientAssignment: AssignmentWithChore,
});
