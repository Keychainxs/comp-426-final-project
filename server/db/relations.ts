/**
 * This file defines all of the relations between the tables in our database
 * schema using Drizzle's `defineRelations()` API (Relational Queries v2).
 *
 * Unlike the table definitions in `schema.ts`, relations do *not* change the
 * structure of the database. Instead, they tell Drizzle how tables connect so
 * that we can use the relational query API (`db.query.<table>.findMany(...)`)
 * to load nested data with `with: { ... }` and filter on related tables in
 * `where: { ... }`.
 *
 * All relations live in one place:
 * - `r.one.<table>({ from, to })` defines a relation to *one* row of another table.
 * - `r.many.<table>({ from, to })` defines a relation to *many* rows of another table.
 * - `.through(...)` defines a many-to-many relation that goes through a junction table.
 * - `alias` disambiguates multiple relations between the same pair of tables.
 *
 * @author Kishan <kiv@unc.edu>
 * @license MIT
 */

import { defineRelations } from "drizzle-orm";
import * as schema from "./schema";

export const relations = defineRelations(schema, (r) => ({
  /**
   * Relations for the `profiles` table:
   * - Each profile may have created *many* households.
   * - Each profile has *many* memberships (rows of `household_members`).
   * - Each profile belongs to *many* households (through `household_members`).
   * - Each profile may have *many* chore assignments.
   *
   * NOTE: `createdHouseholds` and `households` both connect profiles to
   * households, so each has an `alias` to tell them apart.
   */
  profilesTable: {
    createdHouseholds: r.many.householdsTable({
      from: r.profilesTable.id,
      to: r.householdsTable.createdBy,
      alias: "household_creator",
    }),
    memberships: r.many.householdMembersTable({
      from: r.profilesTable.id,
      to: r.householdMembersTable.userId,
    }),
    households: r.many.householdsTable({
      from: r.profilesTable.id.through(r.householdMembersTable.userId),
      to: r.householdsTable.id.through(r.householdMembersTable.householdId),
      alias: "household_membership",
    }),
    assignments: r.many.choreAssignmentsTable({
      from: r.profilesTable.id,
      to: r.choreAssignmentsTable.assignedTo,
    }),
  },

  /**
   * Relations for the `households` table:
   * - Every household has *one* creator (profile).
   * - Every household has *many* memberships and, through them, *many* members.
   * - Every household may have *many* chores.
   */
  householdsTable: {
    creator: r.one.profilesTable({
      from: r.householdsTable.createdBy,
      to: r.profilesTable.id,
      optional: false,
      alias: "household_creator",
    }),
    memberships: r.many.householdMembersTable({
      from: r.householdsTable.id,
      to: r.householdMembersTable.householdId,
    }),
    members: r.many.profilesTable({
      from: r.householdsTable.id.through(r.householdMembersTable.householdId),
      to: r.profilesTable.id.through(r.householdMembersTable.userId),
      alias: "household_membership",
    }),
    chores: r.many.choresTable({
      from: r.householdsTable.id,
      to: r.choresTable.householdId,
    }),
  },

  /**
   * Relations for the `household_members` join table:
   * - Every membership belongs to *one* household and *one* user (profile).
   */
  householdMembersTable: {
    household: r.one.householdsTable({
      from: r.householdMembersTable.householdId,
      to: r.householdsTable.id,
      optional: false,
    }),
    user: r.one.profilesTable({
      from: r.householdMembersTable.userId,
      to: r.profilesTable.id,
      optional: false,
    }),
  },

  /**
   * Relations for the `chores` table:
   * - Every chore belongs to *one* household.
   * - Every chore may have *one* last assignee (profile), or none yet.
   * - Every chore may have *many* assignments over time.
   */
  choresTable: {
    household: r.one.householdsTable({
      from: r.choresTable.householdId,
      to: r.householdsTable.id,
      optional: false,
    }),
    lastAssignee: r.one.profilesTable({
      from: r.choresTable.lastAssignedTo,
      to: r.profilesTable.id,
    }),
    assignments: r.many.choreAssignmentsTable({
      from: r.choresTable.id,
      to: r.choreAssignmentsTable.choreId,
    }),
  },

  /**
   * Relations for the `chore_assignments` table:
   * - Every assignment is for *one* chore and *one* assignee (profile).
   */
  choreAssignmentsTable: {
    chore: r.one.choresTable({
      from: r.choreAssignmentsTable.choreId,
      to: r.choresTable.id,
      optional: false,
    }),
    assignee: r.one.profilesTable({
      from: r.choreAssignmentsTable.assignedTo,
      to: r.profilesTable.id,
      optional: false,
    }),
  },

  /**
   * Relations for the `swap_requests` table:
   * - Every swap request has *one* requester assignment (the chore given away)
   *   and *one* recipient assignment (the chore taken in return).
   * - Every swap request has *one* requester and *one* recipient (profiles).
   *
   * NOTE: There are two links to `chore_assignments` and two to `profiles`,
   * so each one needs an `alias`.
   */
  swapRequestsTable: {
    requesterAssignment: r.one.choreAssignmentsTable({
      from: r.swapRequestsTable.requesterAssignmentId,
      to: r.choreAssignmentsTable.id,
      optional: false,
      alias: "swap_requester_assignment",
    }),
    recipientAssignment: r.one.choreAssignmentsTable({
      from: r.swapRequestsTable.recipientAssignmentId,
      to: r.choreAssignmentsTable.id,
      optional: false,
      alias: "swap_recipient_assignment",
    }),
    requester: r.one.profilesTable({
      from: r.swapRequestsTable.requesterId,
      to: r.profilesTable.id,
      optional: false,
      alias: "swap_requester",
    }),
    recipient: r.one.profilesTable({
      from: r.swapRequestsTable.recipientId,
      to: r.profilesTable.id,
      optional: false,
      alias: "swap_recipient",
    }),
  },
}));
