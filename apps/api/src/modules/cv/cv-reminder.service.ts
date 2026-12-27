import { Inject, Injectable } from "@nestjs/common";
import { Prisma, prisma } from "@loop/db";
import { CV_REMINDER_STEPS, canSendCvReminderAt, dueCvReminder, isCvCallDue } from "@loop/domain";
import { AuditService } from "../../common/audit.service.js";
import { logger } from "../../common/logger.js";
import { hashKey } from "../../common/rate-limit.js";
import { EMAIL_SENDER, type EmailSender } from "../auth/email-sender.js";
import type { RenderedEmail } from "../auth/email-templates.js";
import { stopCvRemindersUrl, verifyStopCvRemindersToken, type UnsubscribeSettings } from "../messaging/unsubscribe-link.js";
import { CvLaterService } from "./cv-later.service.js";
import { renderCvReminderEmail, renderCvUnreadableEmail } from "./cv-reminder-emails.js";
import { standingFor, standingsFor } from "./cv-standing.js";

export const CV_REMINDER_SETTINGS = Symbol("CV_REMINDER_SETTINGS");
export const CV_CALL_REASON = "CV_MISSING";

const DAY = 86_400_000;
const open = { live: false, erasedAt: null, erasureRequestedAt: null };

/** "Do it later" starts the clock; leaving at the CV step without it starts from the account (Richard, 27 December). */
const chasedFrom = (c: { cvDeferredAt: Date | null; createdAt: Date }) => c.cvDeferredAt ?? c.createdAt;
const anchoredBetween = (range: { gte: Date; lte?: Date }) => ({ OR: [{ cvDeferredAt: range }, { cvDeferredAt: null, createdAt: range }] });

export interface CvReminderResult {
  sent: number;
  unreadable: number;
  callTasks: number;
  cancelled: number;
  errors: number;
}

/** Issue #41: chases a missing CV by email, then puts the contractor on the call list. Safe to run repeatedly. */
@Injectable()
export class CvReminderService {
  // Explicit @Inject: the dev runner (tsx/esbuild) does not emit design:paramtypes metadata.
  constructor(
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(CvLaterService) private readonly later: CvLaterService,
    @Inject(EMAIL_SENDER) private readonly sender: EmailSender,
    @Inject(CV_REMINDER_SETTINGS) private readonly settings: UnsubscribeSettings,
  ) {}

  async run(now = new Date()): Promise<CvReminderResult> {
    const result: CvReminderResult = { sent: 0, unreadable: 0, callTasks: 0, cancelled: 0, errors: 0 };
    if (canSendCvReminderAt(now)) {
      await this.unreadable(now, result);
      await this.reminders(now, result);
    }
    await this.callList(now, result);
    return result;
  }

  /** The stop link: no sign-in, and all it can do is end these reminders for one account. */
  async stop(token: string, now = new Date()): Promise<boolean> {
    const contractorId = verifyStopCvRemindersToken(token, this.settings.secret);
    if (!contractorId) return false;
    const first = await prisma.contractor.updateMany({ where: { id: contractorId, cvRemindersStoppedAt: null }, data: { cvRemindersStoppedAt: now } });
    if (first.count === 1) await this.audit.record({ actorId: contractorId, entityType: "Contractor", entityId: contractorId, action: "cv.reminders_stopped" });
    return true;
  }

  private async reminders(now: Date, result: CvReminderResult) {
    const due = await prisma.contractor.findMany({
      where: { ...open, email: { not: null }, cvRemindersStoppedAt: null, cvReminderStep: { lt: CV_REMINDER_STEPS }, ...anchoredBetween({ gte: new Date(now.getTime() - 10 * DAY) }) },
      select: { id: true, email: true, firstName: true, cvDeferredAt: true, createdAt: true, cvReminderStep: true, cvReminderSentAt: true, goLiveRequestedAt: true },
    });
    for (const c of due) {
      await this.each(c.id, result, async () => {
        if (!c.email) return;
        const step = dueCvReminder({ deferredAt: chasedFrom(c), lastStep: c.cvReminderStep, lastSentAt: c.cvReminderSentAt, now });
        if (step === null) return;
        const { state } = await standingFor(c.id, now);
        if (state === "ACCEPTED" || state === "PROCESSING" || (await this.blocked(c.id, c.email))) return;
        // Claimed before sending, so an overlapping or retried run cannot send it twice.
        const claimed = await prisma.contractor.updateMany({ where: { id: c.id, cvReminderStep: c.cvReminderStep }, data: { cvReminderStep: step, cvReminderSentAt: now } });
        if (claimed.count !== 1) return;
        const url = await this.later.issueLink(c.id, now, step);
        await this.send(c.email, renderCvReminderEmail({ step, firstName: c.firstName, url, stopUrl: stopCvRemindersUrl(this.settings, c.id), onlyCvLeft: !!c.goLiveRequestedAt }));
        await this.audit.record({ entityType: "Contractor", entityId: c.id, action: "cv.reminder_sent", after: { step } });
        result.sent++;
      });
    }
  }

  /** Once per upload, for a file with no text to take from it, however it was uploaded. */
  private async unreadable(now: Date, result: CvReminderResult) {
    const recent = await prisma.cvUpload.findMany({
      where: { status: "READY", contractorId: { not: null }, createdAt: { gte: new Date(now.getTime() - DAY) } },
      select: { contractorId: true },
      distinct: ["contractorId"],
    });
    const ids = recent.flatMap((u) => (u.contractorId ? [u.contractorId] : []));
    if (ids.length === 0) return;
    const standings = await standingsFor(ids, now);
    const affected = ids.filter((id) => standings.get(id)?.state === "UNREADABLE");
    if (affected.length === 0) return;
    const rows = await prisma.contractor.findMany({
      where: { ...open, id: { in: affected }, email: { not: null }, cvRemindersStoppedAt: null },
      select: { id: true, email: true, firstName: true, cvUnreadableEmailedUploadId: true },
    });
    for (const c of rows) {
      await this.each(c.id, result, async () => {
        const uploadId = standings.get(c.id)?.latestUploadId;
        if (!c.email || !uploadId || c.cvUnreadableEmailedUploadId === uploadId || (await this.blocked(c.id, c.email))) return;
        const claimed = await prisma.contractor.updateMany({
          where: { id: c.id, cvUnreadableEmailedUploadId: c.cvUnreadableEmailedUploadId },
          data: { cvUnreadableEmailedUploadId: uploadId },
        });
        if (claimed.count !== 1) return;
        const url = await this.later.issueLink(c.id, now);
        await this.send(c.email, renderCvUnreadableEmail({ firstName: c.firstName, url, stopUrl: stopCvRemindersUrl(this.settings, c.id) }));
        result.unreadable++;
      });
    }
  }

  private async callList(now: Date, result: CvReminderResult) {
    // A CV that has arrived closes the task.
    const tasks = await prisma.manualCallTask.findMany({ where: { reason: CV_CALL_REASON, status: "OPEN" }, select: { id: true, contractorId: true } });
    const withTask = await standingsFor(tasks.map((t) => t.contractorId), now);
    for (const t of tasks) {
      if (withTask.get(t.contractorId)?.state !== "ACCEPTED") continue;
      const closed = await prisma.manualCallTask.updateMany({ where: { id: t.id, status: "OPEN" }, data: { status: "CANCELLED", resolvedAt: now } });
      result.cancelled += closed.count;
    }

    const waiting = await prisma.contractor.findMany({
      where: { ...open, ...anchoredBetween({ gte: new Date(now.getTime() - 30 * DAY), lte: new Date(now.getTime() - 7 * DAY) }) },
      select: { id: true, cvDeferredAt: true, createdAt: true },
    });
    for (const c of waiting) {
      await this.each(c.id, result, async () => {
        if (!isCvCallDue(chasedFrom(c), now)) return;
        // One call per contractor: a task already resolved is not raised again.
        if (await prisma.manualCallTask.findFirst({ where: { contractorId: c.id, reason: CV_CALL_REASON }, select: { id: true } })) return;
        const { state } = await standingFor(c.id, now);
        if (state === "ACCEPTED" || state === "PROCESSING") return;
        try {
          await prisma.manualCallTask.create({ data: { contractorId: c.id, reason: CV_CALL_REASON } });
        } catch (e) {
          if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return;
          throw e;
        }
        await this.audit.record({ entityType: "Contractor", entityId: c.id, action: "cv.call_task_created" });
        result.callTasks++;
      });
    }
  }

  /** A bounced or complaining address, or withdrawn operational email consent, is never written to. */
  private async blocked(contractorId: string, email: string): Promise<boolean> {
    if (await prisma.emailSuppression.findUnique({ where: { emailHash: hashKey(email.toLowerCase()) } })) return true;
    const latest = await prisma.consentRecord.findFirst({ where: { contractorId, purpose: "OPERATIONAL_EMAIL" }, orderBy: { grantedAt: "desc" } });
    return !!latest?.withdrawnAt;
  }

  private async send(to: string, email: RenderedEmail) {
    await this.sender.send(to, email);
  }

  private async each(contractorId: string, result: CvReminderResult, work: () => Promise<void>) {
    try {
      await work();
    } catch (e) {
      // Only ids and the error class are logged.
      result.errors++;
      logger.error({ contractorId, errorName: e instanceof Error ? e.name : "unknown" }, "cv reminder failed");
    }
  }
}
