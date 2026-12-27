import { Inject, Injectable } from "@nestjs/common";
import { prisma } from "@loop/db";
import { NO_CV_RETENTION_DAYS, NO_CV_WARNING_DAYS, canSendCvReminderAt, noCvDeletionDate, noCvRetention } from "@loop/domain";
import { AuditService } from "../../common/audit.service.js";
import { logger } from "../../common/logger.js";
import { hashKey } from "../../common/rate-limit.js";
import { EMAIL_SENDER, type EmailSender } from "../auth/email-sender.js";
import { eraseContractor } from "../privacy/erasure.js";
import { CvLaterService } from "./cv-later.service.js";
import { renderCvDeletionWarningEmail } from "./cv-reminder-emails.js";
import { StorageService } from "./storage.service.js";

const DAY = 86_400_000;
/** Per run, so a backlog cannot turn into one enormous burst of deletions or email. */
const BATCH = 100;

/**
 * Deletes accounts that never added a CV and were never live, 30 days on, after an emailed warning. Deletion cannot be
 * undone, so every condition is read from the database on each run. Safe to run repeatedly.
 */
@Injectable()
export class CvRetentionService {
  // Explicit @Inject: the dev runner (tsx/esbuild) does not emit design:paramtypes metadata.
  constructor(
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(CvLaterService) private readonly later: CvLaterService,
    @Inject(StorageService) private readonly storage: StorageService,
    @Inject(EMAIL_SENDER) private readonly sender: EmailSender,
  ) {}

  async run(now = new Date()): Promise<{ warned: number; erased: number; errors: number }> {
    const result = { warned: 0, erased: 0, errors: 0 };
    const rows = await prisma.contractor.findMany({
      where: {
        live: false,
        erasedAt: null,
        erasureRequestedAt: null,
        cvRetentionFrom: { lte: new Date(now.getTime() - (NO_CV_RETENTION_DAYS - NO_CV_WARNING_DAYS) * DAY) },
      },
      orderBy: { cvRetentionFrom: "asc" },
      select: { id: true, email: true, firstName: true, cvRetentionFrom: true, cvDeletionWarnedAt: true },
    });
    for (const c of rows) {
      if (result.warned + result.erased >= BATCH) break;
      try {
        const action = noCvRetention({ from: c.cvRetentionFrom, warnedAt: c.cvDeletionWarnedAt, now });
        if (action === "keep" || (await this.exempt(c.id, now))) continue;
        if (action === "warn") {
          if (!canSendCvReminderAt(now)) continue;
          await this.warn(c, now);
          result.warned++;
        } else {
          await this.audit.record({ entityType: "Contractor", entityId: c.id, action: "privacy.no_cv_expired" });
          await eraseContractor(c.id, this.storage, now);
          result.erased++;
        }
      } catch (e) {
        // Only ids and the error class are logged.
        result.errors++;
        logger.error({ contractorId: c.id, errorName: e instanceof Error ? e.name : "unknown" }, "cv retention failed");
      }
    }
    return result;
  }

  /** Has a CV, is in the middle of adding one, or has been live at some point. */
  private async exempt(contractorId: string, now: Date): Promise<boolean> {
    const cv = await prisma.cvUpload.findFirst({
      where: { contractorId, OR: [{ status: "READY" }, { createdAt: { gte: new Date(now.getTime() - DAY) } }] },
      select: { id: true },
    });
    if (cv) return true;
    return !!(await prisma.auditEvent.findFirst({ where: { entityType: "Contractor", entityId: contractorId, action: "golive.activated" }, select: { id: true } }));
  }

  private async warn(c: { id: string; email: string | null; firstName: string | null; cvRetentionFrom: Date; cvDeletionWarnedAt: Date | null }, now: Date) {
    // Claimed before sending, so an overlapping run cannot send it twice; released if the send fails.
    const claimed = await prisma.contractor.updateMany({ where: { id: c.id, cvDeletionWarnedAt: c.cvDeletionWarnedAt }, data: { cvDeletionWarnedAt: now } });
    if (claimed.count !== 1) return;
    try {
      // An address that bounces cannot be warned; the attempt is all we can make.
      if (c.email && !(await prisma.emailSuppression.findUnique({ where: { emailHash: hashKey(c.email.toLowerCase()) } }))) {
        const url = await this.later.issueLink(c.id, now);
        await this.sender.send(c.email, renderCvDeletionWarningEmail({ firstName: c.firstName, url, deletesOn: noCvDeletionDate(c.cvRetentionFrom, now) }));
      }
    } catch (e) {
      await prisma.contractor.updateMany({ where: { id: c.id }, data: { cvDeletionWarnedAt: c.cvDeletionWarnedAt } });
      throw e;
    }
    await this.audit.record({ entityType: "Contractor", entityId: c.id, action: "privacy.no_cv_warning_sent" });
  }
}
