import type { PgBoss } from "pg-boss";
import { logger } from "../common/logger.js";
import type { PendingGoLiveService } from "../modules/me/pending-go-live.service.js";

export const PENDING_GO_LIVE = "pending-go-live";

/** Every minute: a CV is read in the background, so this is what takes its owner live. */
export async function registerPendingGoLive(boss: PgBoss, service: PendingGoLiveService): Promise<void> {
  await boss.createQueue(PENDING_GO_LIVE);
  await boss.work(PENDING_GO_LIVE, async () => {
    const live = await service.run();
    if (live > 0) logger.info({ live }, "pending go-lives completed");
  });
  await boss.schedule(PENDING_GO_LIVE, "* * * * *", {}, { singletonKey: PENDING_GO_LIVE });
}
