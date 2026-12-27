import type { PgBoss } from "pg-boss";
import { prisma } from "@loop/db";
import { PENDING_REGISTRATION_REMINDER_MINUTES, PENDING_REGISTRATION_RETENTION_DAYS, isQuietHours } from "@loop/domain";
import { logger } from "../common/logger.js";
import { hashKey } from "../common/rate-limit.js";
import { loadEnv } from "../config/index.js";
import { createEmailSenderFromEnv, type EmailSender } from "../modules/auth/email-sender.js";
import { renderFinishSignupEmail } from "../modules/auth/email-templates.js";

export const PENDING_REGISTRATION = "pending-registration";
const BATCH = 200;

export interface PendingRegistrationDeps {
  sender: EmailSender;
  baseUrl: string;
}

function buildDeps(): PendingRegistrationDeps {
  const env = loadEnv();
  return { sender: createEmailSenderFromEnv(env), baseUrl: env.APP_BASE_URL };
}

/**
 * Purges holding records past retention, then sends the one "finish signing up" email. Each record is claimed before
 * sending, so a retried or overlapping run cannot send twice; a failed send is not retried.
 */
export async function runPendingRegistration(now = new Date(), deps = buildDeps()): Promise<{ purged: number; sent: number; failed: number }> {
  const purged = await prisma.pendingRegistration.deleteMany({
    where: { createdAt: { lt: new Date(now.getTime() - PENDING_REGISTRATION_RETENTION_DAYS * 86_400_000) } },
  });
  const result = { purged: purged.count, sent: 0, failed: 0 };
  if (isQuietHours(now)) return result;

  const due = await prisma.pendingRegistration.findMany({
    where: { reminderSentAt: null, createdAt: { lte: new Date(now.getTime() - PENDING_REGISTRATION_REMINDER_MINUTES * 60_000) } },
    orderBy: { createdAt: "asc" },
    take: BATCH,
    select: { id: true, email: true },
  });
  const message = renderFinishSignupEmail({ joinUrl: `${deps.baseUrl}/join`, retentionDays: PENDING_REGISTRATION_RETENTION_DAYS });
  for (const row of due) {
    const claimed = await prisma.pendingRegistration.updateMany({ where: { id: row.id, reminderSentAt: null }, data: { reminderSentAt: now } });
    if (claimed.count !== 1) continue;
    // An address that bounced or complained before is never written to again.
    if (await prisma.emailSuppression.findUnique({ where: { emailHash: hashKey(row.email) } })) continue;
    try {
      await deps.sender.send(row.email, message);
      result.sent++;
    } catch (e) {
      // Never log the address.
      logger.error({ errorName: e instanceof Error ? e.name : "unknown" }, "finish-signup email failed");
      result.failed++;
    }
  }
  return result;
}

/** Every 15 minutes. Singleton key: one run at a time. */
export async function registerPendingRegistration(boss: PgBoss): Promise<void> {
  await boss.createQueue(PENDING_REGISTRATION);
  await boss.work(PENDING_REGISTRATION, async () => {
    const r = await runPendingRegistration();
    if (r.purged > 0 || r.sent > 0 || r.failed > 0) logger.info(r, "pending registrations processed");
  });
  await boss.schedule(PENDING_REGISTRATION, "*/15 * * * *", {}, { singletonKey: PENDING_REGISTRATION });
}
