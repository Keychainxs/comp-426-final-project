import { cache } from "react";
import { db } from "@/server/db";

export const loadProfileName = cache(async (userId: string) => {
  const profile = await db.query.profilesTable.findFirst({
    columns: { name: true },
    where: { id: userId },
  });
  return profile?.name ?? null;
});
