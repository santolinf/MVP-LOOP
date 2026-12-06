import type { PgBoss } from "pg-boss";
import { prisma } from "@loop/db";

export const RETIRED_REFRESH_CLEANUP = "retired-refresh-cleanup";

/**
 * Deletes retired refresh-token hashes whose session is revoked or expired: replaying them can no longer do
 * anything, and the session's 401 is the same. Idempotent.
 */
export async function runRetiredRefreshCleanup(now = new Date()): Promise<number> {
  const r = await prisma.retiredRefreshToken.deleteMany({
    where: { session: { OR: [{ revokedAt: { not: null } }, { expiresAt: { lte: now } }] } },
  });
  return r.count;
}

export async function registerRetiredRefreshCleanup(boss: PgBoss): Promise<void> {
  await boss.createQueue(RETIRED_REFRESH_CLEANUP);
  await boss.work(RETIRED_REFRESH_CLEANUP, async () => {
    await runRetiredRefreshCleanup();
  });
  await boss.schedule(RETIRED_REFRESH_CLEANUP, "17 * * * *", {}, { singletonKey: RETIRED_REFRESH_CLEANUP });
}
