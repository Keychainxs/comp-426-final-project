/**
 * Runs the chore scheduler (`server/db/scheduler.ts`). Vercel Cron calls this
 * on the schedule in `vercel.json`, sending `Authorization: Bearer
 * <CRON_SECRET>`. Set `CRON_SECRET` in the Vercel project's environment
 * variables; without it, every request is refused.
 */

import { runChoreScheduler } from "@/server/db/scheduler";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await runChoreScheduler();
  return Response.json({
    assigned: result.assigned.length,
    pending: result.pending.length,
  });
}
