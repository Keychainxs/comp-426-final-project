/**
 * This file exports the database clients used by the server.
 *
 * - `asUser(userId, fn)` runs `fn` in a transaction as the signed-in user:
 *   Postgres switches to the `authenticated` role with that user's ID as
 *   `auth.uid()`, so every Row Level Security policy in `schema.ts` applies,
 *   exactly as it does for the Supabase Data API. Use this for all reads and
 *   writes of household data. Only pass a user ID that came from a verified
 *   Supabase session (`getSignedInUser()`, `requireUser()` or the tRPC
 *   `protectedProcedure` context).
 *
 * - `db` connects as the database owner and BYPASSES RLS. Only use it for the
 *   few trusted operations that RLS cannot express, after checking the user
 *   in code: creating a profile at sign-up, creating a household and joining
 *   one by invite code.
 *
 * The `relations` object (see `relations.ts`) is passed to Drizzle so that the
 * relational query API (`db.query.<table>`) knows how our tables connect.
 *
 * @author Kishan <kiv@unc.edu>
 * @license MIT
 */

import "dotenv/config";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import type { PgTransactionConfig } from "drizzle-orm/pg-core";
import postgres from "postgres";
import { relations } from "@/server/db/relations";

const connectionString = process.env.DATABASE_URL;

// `prepare: false` is required when connecting through Supabase's
// transaction pooler, which does not support prepared statements.
export const client = postgres(connectionString!, { prepare: false });
export const db = drizzle({ client, relations });

export type UserTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0];

/** Runs `fn` with RLS applied for the signed-in user `userId`. */
export function asUser<T>(
  userId: string,
  fn: (tx: UserTransaction) => Promise<T>,
  config?: PgTransactionConfig,
): Promise<T> {
  if (!userId) throw new Error("asUser() needs a signed-in user ID.");
  const claims = JSON.stringify({ sub: userId, role: "authenticated" });

  return db.transaction(async (tx) => {
    // Both settings are transaction-local, so they reset at commit/rollback
    // and never leak to other requests sharing the connection.
    await tx.execute(
      sql`select set_config('request.jwt.claims', ${claims}, true)`,
    );
    await tx.execute(sql`set local role authenticated`);
    return fn(tx);
  }, config);
}
