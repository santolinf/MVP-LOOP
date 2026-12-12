import type { PgBoss } from "pg-boss";
import { AuditService } from "../common/audit.service.js";
import { logger } from "../common/logger.js";
import { loadEnv } from "../config/index.js";
import { createEmailSenderFromEnv } from "../modules/auth/email-sender.js";
import { ConsentService } from "../modules/consent/consent.service.js";
import { createChannels } from "../modules/messaging/channels.js";
import { ConfirmLinkService } from "../modules/messaging/confirm-link.service.js";
import { DeliveryService } from "../modules/messaging/delivery.service.js";
import { RemindersService, type SweepResult } from "../modules/messaging/reminders.service.js";

export const REMINDER_SWEEP = "reminder-sweep";

/** The worker role runs without the Nest container, so the engine is wired by hand here, once. */
function buildEngine(): RemindersService {
  const env = loadEnv();
  const audit = new AuditService();
  const settings = { baseUrl: env.APP_BASE_URL, confirmLinkTtlHours: env.CONFIRM_LINK_TTL_HOURS };
  const sender = createEmailSenderFromEnv(env);
  return new RemindersService(
    new ConsentService(audit),
    new DeliveryService(createChannels(sender, env)),
    new ConfirmLinkService(settings),
    audit,
    settings,
  );
}

/** Idempotent: reminders are keyed by contractor + cadence + window and each has at most one Message per channel and device. */
export async function runReminderSweep(now = new Date(), engine?: RemindersService): Promise<SweepResult> {
  // Kept between sweeps so the APNs connection and provider token are reused.
  shared ??= engine ? null : buildEngine();
  return (engine ?? (shared as RemindersService)).runSweep(now);
}

let shared: RemindersService | null = null;

/** Every 15 minutes, so reminders held for quiet hours go out soon after 08:00 London. Singleton key: one sweep at a time. */
export async function registerReminderSweep(boss: PgBoss): Promise<void> {
  await boss.createQueue(REMINDER_SWEEP);
  await boss.work(REMINDER_SWEEP, async () => {
    const r = await runReminderSweep();
    logger.info(r, "reminder sweep finished");
  });
  await boss.schedule(REMINDER_SWEEP, "*/15 * * * *", {}, { singletonKey: REMINDER_SWEEP });
}
