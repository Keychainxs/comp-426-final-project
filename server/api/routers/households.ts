/**
 * tRPC procedures for household changes that need a permission check. Each
 * one requires a signed-in user (`protectedProcedure`) and delegates to
 * `server/db/household-permissions.ts`, which checks the user's household
 * role and runs the change under Row Level Security.
 */

import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "@/server/api/trpc";
import {
  AccessError,
  listSwapRequests,
  requestSwap,
  respondToSwap,
  setAway,
  updateAssignment,
  updateChore,
} from "@/server/db/household-permissions";
import {
  AssignmentUpdate,
  AvailabilityUpdate,
  ChoreUpdate,
  NewSwapRequest,
  SwapResponse,
} from "@/server/models/inputs";

async function guard<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof AccessError) {
      throw new TRPCError({ code: error.code, message: error.message });
    }
    throw error;
  }
}

export const householdsApiRouter = createTRPCRouter({
  setAway: protectedProcedure
    .input(AvailabilityUpdate)
    .mutation(({ ctx, input }) =>
      guard(setAway(ctx.subject.id, input.householdId, input.isAway)),
    ),

  updateChore: protectedProcedure
    .input(ChoreUpdate)
    .mutation(({ ctx, input }) => guard(updateChore(ctx.subject.id, input))),

  updateAssignment: protectedProcedure
    .input(AssignmentUpdate)
    .mutation(({ ctx, input }) =>
      guard(updateAssignment(ctx.subject.id, input)),
    ),

  listSwapRequests: protectedProcedure.query(({ ctx }) =>
    guard(listSwapRequests(ctx.subject.id)),
  ),

  requestSwap: protectedProcedure
    .input(NewSwapRequest)
    .mutation(({ ctx, input }) => guard(requestSwap(ctx.subject.id, input))),

  respondToSwap: protectedProcedure
    .input(SwapResponse)
    .mutation(({ ctx, input }) => guard(respondToSwap(ctx.subject.id, input))),
});
