import { randomBytes } from "node:crypto";
import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@loop/db";
import { CV_UPLOAD_LINK_DAYS } from "@loop/domain";
import type { CvLinkState, CvPresignRequest, CvPresignResponse, CvUploadStatus } from "@loop/contracts";
import { AuditService } from "../../common/audit.service.js";
import { logger } from "../../common/logger.js";
import { hashKey } from "../../common/rate-limit.js";
import { loadEnv } from "../../config/index.js";
import { EMAIL_SENDER, type EmailSender } from "../auth/email-sender.js";
import { renderCvLinkEmail } from "../auth/email-templates.js";
import { recordCvLink, recordStep } from "../funnel/funnel-record.js";
import { standingFor } from "./cv-standing.js";
import { CvService } from "./cv.service.js";

const GONE = "This link is no longer valid. Sign in to add your CV.";

/** Injection token for the public site origin (tests). Never provided in the app, so the environment is used. */
export const CV_LINK_BASE_URL = Symbol("CV_LINK_BASE_URL");

/**
 * Issue #41, "Do it later". The emailed link carries a random token, stored only as a hash. It can upload a CV to one
 * account and shows nothing about it; it stops working once a CV is accepted or after CV_UPLOAD_LINK_DAYS.
 */
@Injectable()
export class CvLaterService {
  // Explicit @Inject: the dev runner (tsx/esbuild) does not emit design:paramtypes metadata.
  constructor(
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(CvService) private readonly cv: CvService,
    @Inject(EMAIL_SENDER) private readonly sender: EmailSender,
    @Inject(CV_LINK_BASE_URL) private readonly baseUrl: string = loadEnv().APP_BASE_URL,
  ) {}

  /** Records the choice and emails the link once. Safe to repeat. */
  async defer(contractorId: string, now = new Date()): Promise<void> {
    const first = await prisma.contractor.updateMany({ where: { id: contractorId, cvDeferredAt: null }, data: { cvDeferredAt: now } });
    if (first.count !== 1) return;
    await this.audit.record({ actorId: contractorId, entityType: "Contractor", entityId: contractorId, action: "cv.deferred" });
    await recordStep(contractorId, "cvDeferredAt", now);
    if ((await standingFor(contractorId, now)).state === "ACCEPTED") return;
    const c = await prisma.contractor.findUnique({ where: { id: contractorId }, select: { email: true, firstName: true } });
    if (!c?.email || (await prisma.emailSuppression.findUnique({ where: { emailHash: hashKey(c.email) } }))) return;
    try {
      const url = await this.issueLink(contractorId, now);
      await this.sender.send(c.email, renderCvLinkEmail({ firstName: c.firstName, url, days: CV_UPLOAD_LINK_DAYS }));
    } catch (e) {
      // Never log the address. They can still add the CV by signing in.
      logger.error({ errorName: e instanceof Error ? e.name : "unknown" }, "cv link email failed");
    }
  }

  /** The URL to put in an email. The raw token exists only here and in that email. */
  async issueLink(contractorId: string, now = new Date(), reminderStep?: number): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await prisma.cvUploadLink.create({
      data: { contractorId, tokenHash: hashKey(token), expiresAt: new Date(now.getTime() + CV_UPLOAD_LINK_DAYS * 86_400_000), ...(reminderStep ? { reminderStep } : {}) },
    });
    return `${this.baseUrl.replace(/\/$/, "")}/add-cv?t=${token}`;
  }

  async state(token: string, now = new Date()): Promise<CvLinkState> {
    const contractorId = await this.resolve(token, now);
    if (!contractorId) return "EXPIRED";
    const { state } = await standingFor(contractorId, now);
    return state === "ACCEPTED" ? "DONE" : state === "NONE" ? "NEEDED" : state;
  }

  async presign(token: string, input: CvPresignRequest, ip: string | undefined, now = new Date()): Promise<CvPresignResponse> {
    const contractorId = await this.require(token, now);
    const { state } = await standingFor(contractorId, now);
    if (state === "ACCEPTED" || state === "PROCESSING") throw new ConflictException("We already have your CV");
    return this.cv.presign({ contractorId }, input, ip, now);
  }

  async complete(token: string, uploadId: string, now = new Date()): Promise<CvUploadStatus> {
    const contractorId = await this.require(token, now);
    const done = await this.cv.complete({ contractorId }, uploadId);
    if (done.status === "READY") {
      const link = await prisma.cvUploadLink.findUnique({ where: { tokenHash: hashKey(token) }, select: { reminderStep: true } });
      await recordCvLink(contractorId, link?.reminderStep ?? 0);
    }
    return done;
  }

  private async resolve(token: string, now: Date): Promise<string | null> {
    const link = await prisma.cvUploadLink.findUnique({ where: { tokenHash: hashKey(token) } });
    if (!link || link.expiresAt <= now) return null;
    const c = await prisma.contractor.findUnique({ where: { id: link.contractorId }, select: { erasedAt: true, erasureRequestedAt: true } });
    return c && !c.erasedAt && !c.erasureRequestedAt ? link.contractorId : null;
  }

  private async require(token: string, now: Date): Promise<string> {
    const id = await this.resolve(token, now);
    if (!id) throw new NotFoundException(GONE);
    return id;
  }
}
