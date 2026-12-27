import type { PgBoss } from "pg-boss";
import { logger } from "../common/logger.js";
import type { CvReminderService } from "../modules/cv/cv-reminder.service.js";

export const CV_REMINDER = "cv-reminder";

/** Every five minutes, so the one-hour reminder is close to the hour. Singleton key: one run at a time. */
export async function registerCvReminder(boss: PgBoss, service: CvReminderService): Promise<void> {
  await boss.createQueue(CV_REMINDER);
  await boss.work(CV_REMINDER, async () => {
    const r = await service.run();
    if (r.sent + r.unreadable + r.callTasks + r.cancelled + r.errors > 0) logger.info(r, "cv reminders processed");
  });
  await boss.schedule(CV_REMINDER, "*/5 * * * *", {}, { singletonKey: CV_REMINDER });
}
