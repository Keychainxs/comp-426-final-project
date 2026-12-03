/**
 * This file contains all of the Zod validation models
 * used to ensure that our tRPC API functions accept
 * input data in the correct format.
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

/** Defines the schema for a new user. */
export const NewUser = z.object({ name: z.string(), handle: z.string() });

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

/** A calendar date as a string in the form "YYYY-MM-DD" (e.g. "2026-12-01"). */
const DateString = z
  .string()
  .date()
  .refine((date) => !date.startsWith("0000"), "Enter a valid calendar date.");

/**
 * How often a chore repeats.
 * NOTE: Keep in sync with `choreRecurrenceEnum` in `server/db/schema.ts`.
 */
export const ChoreRecurrence = z.enum([
  "one_time",
  "daily",
  "weekly",
  "biweekly",
  "monthly",
]);

/**
 * Whether a chore is in use, paused, or archived.
 * NOTE: Keep in sync with `choreStatusEnum` in `server/db/schema.ts`.
 */
export const ChoreStatus = z.enum(["active", "paused", "archived"]);

// ---------------------------------------------------------------------------
// Households
// ---------------------------------------------------------------------------

/** Defines the schema for a household identity. */
export const HouseholdIdentity = z.object({ householdId: z.number().int() });

/** Defines the schema for creating a new household. */
export const NewHousehold = z.object({
  name: z.string().trim().min(1).max(100),
});

/** Defines the schema for joining a household with an invite code. */
export const JoinHousehold = z.object({
  inviteCode: z.string().trim().min(1),
});

/** Defines the schema for updating the user's availability in a household. */
export const AvailabilityUpdate = HouseholdIdentity.extend({
  isAway: z.boolean(),
});

// ---------------------------------------------------------------------------
// Chores
// ---------------------------------------------------------------------------

/** Defines the schema for a chore identity. */
export const ChoreIdentity = z.object({ choreId: z.number().int() });

const validText = (value: string) => !value.includes("\0");
const choreName = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine(validText, "Enter a valid chore name.");
const choreDescription = z
  .string()
  .trim()
  .max(500)
  .refine(validText, "Enter a valid description.");

/** Defines the schema for creating a new chore in a household. */
export const NewChore = HouseholdIdentity.extend({
  name: choreName,
  description: choreDescription,
  pointValue: z.number().int().min(1).max(10).default(1),
  recurrence: ChoreRecurrence.default("weekly"),
  nextDueDate: DateString.nullish(),
  /** Profile IDs of the members in this chore's rotation, in order. */
  rotationOrder: z.string().array().default([]),
});

/**
 * Defines the schema for updating a chore. Only `choreId` is required; any
 * field that is left out stays unchanged.
 */
export const ChoreUpdate = ChoreIdentity.extend({
  name: choreName.optional(),
  description: choreDescription.optional(),
  pointValue: z.number().int().min(1).max(10).optional(),
  recurrence: ChoreRecurrence.optional(),
  nextDueDate: DateString.nullable().optional(),
  status: ChoreStatus.optional(),
  rotationOrder: z.string().array().optional(),
});

// ---------------------------------------------------------------------------
// Chore assignments
// ---------------------------------------------------------------------------

/** Defines the schema for a chore assignment identity. */
export const AssignmentIdentity = z.object({
  assignmentId: z.number().int(),
});

/**
 * Defines the schema for updating a chore assignment: marking it complete
 * (or not), reassigning it to another member, or both.
 */
export const AssignmentUpdate = AssignmentIdentity.extend({
  completed: z.boolean().optional(),
  assignedTo: z.string().nullable().optional(),
}).refine((v) => v.completed !== undefined || v.assignedTo !== undefined, {
  message: "Provide `completed`, `assignedTo`, or both.",
});

// ---------------------------------------------------------------------------
// Swap requests
// ---------------------------------------------------------------------------

/** Defines the schema for a swap request identity. */
export const SwapIdentity = z.object({ swapId: z.number().int() });

/**
 * Defines the schema for creating a swap request. The requester offers one
 * of their own assignments in exchange for another member's assignment.
 * The requester and recipient IDs are looked up on the server.
 */
export const NewSwapRequest = z.object({
  requesterAssignmentId: z.number().int(),
  recipientAssignmentId: z.number().int(),
});

/** Defines the schema for accepting or declining a swap request. */
export const SwapResponse = SwapIdentity.extend({
  status: z.enum(["accepted", "declined"]),
});
