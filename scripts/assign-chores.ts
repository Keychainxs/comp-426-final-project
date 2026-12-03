/**
 * Runs the chore scheduler once against `DATABASE_URL`, the same as the
 * daily cron job. Useful in development: `npm run assign-chores`.
 */

import { client } from "@/server/db";
import { runChoreScheduler } from "@/server/db/scheduler";

runChoreScheduler()
  .then((result) => {
    console.log(
      `Assigned ${result.assigned.length} chore(s). ${result.pending.length} chore(s) waiting for an available member.`,
    );
  })
  .finally(() => client.end());
