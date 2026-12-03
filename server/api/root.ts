/**
 * Configuration for the server-side tRPC API, including the primary API router.
 * Configuration of the server-side tRPC API.
 *
 * @author Kishan <kiv@unc.edu>
 * @license MIT
 */

import { createCallerFactory, createTRPCRouter } from "@/server/api/trpc";
import { householdsApiRouter } from "./routers/households";
import { profilesApiRouter } from "./routers/profiles";

/** Primary router for the API server. */
export const appRouter = createTRPCRouter({
  profiles: profilesApiRouter,
  households: householdsApiRouter,
});

export type AppRouter = typeof appRouter;
export const createCaller = createCallerFactory(appRouter);
