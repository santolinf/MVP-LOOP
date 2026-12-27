import type { PgBoss } from "pg-boss";
import { logger } from "../common/logger.js";
import type { CvRetentionService } from "../modules/cv/cv-retention.service.js";

export const CV_RETENTION = "cv-retention";

/** Hourly. Singleton key: one run at a time. */
export async function registerCvRetention(boss: PgBoss, service: CvRetentionService): Promise<void> {
  await boss.createQueue(CV_RETENTION);
  await boss.work(CV_RETENTION, async () => {
    const r = await service.run();
    if (r.warned + r.erased + r.errors > 0) logger.info(r, "cv retention processed");
  });
  await boss.schedule(CV_RETENTION, "20 * * * *", {}, { singletonKey: CV_RETENTION });
}
