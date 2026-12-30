import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { ConflictException, BadRequestException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { Prisma, prisma, type OtpPurpose } from "@loop/db";
import { CONSENT_WORDING, ELIGIBILITY_WORDING_VERSION, TERMS_PURPOSE, TERMS_VERSION, checkOtpUsable, decideOtpSend, generateOtpCode, normaliseEmail, normaliseUkMobile, routeForReturnTarget } from "@loop/domain";
import type { AuthResult, OtpRequest, OtpRequestResult, OtpVerify, RegistrationDetails } from "@loop/contracts";
import { AuditService } from "../../common/audit.service.js";
import { loadOtpConfig } from "../../common/auth-config.js";
import { logger } from "../../common/logger.js";
import { DraftService } from "../cv/draft.service.js";
import { ReferralsService, type AttributionContext } from "../referrals/referrals.service.js";
import { EMAIL_SENDER, type EmailSender } from "./email-sender.js";
import { renderOtpEmail } from "./email-templates.js";
import { AUTH_SETTINGS, SessionService, type AuthSettings } from "./session.service.js";
import { recordDetailsSaved, recordEmailVerified, type Visit } from "../funnel/funnel-record.js";

const HOUR_MS = 3_600_000;
const GENERIC_FAILURE = "Invalid or expired code";

/** 429 carrying the delay for the Retry-After header. Depends only on email/IP volume, never on whether an account exists. */
export class OtpRateLimitedException extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    super("Too many code requests. Try again later.", HttpStatus.TOO_MANY_REQUESTS);
  }
}

/** What a new account is made from, whether it was sent with the code or saved earlier (issue #41). */
interface NewAccount {
  journeyId?: string | null;
  firstName: string;
  lastName: string;
  phone: string;
  marketingOptIn: boolean;
  termsVersion: string;
  termsAcceptedAt: Date;
  eligibilityDeclared: boolean;
  referralCode: string | null;
}

const fromRequest = (reg: RegistrationDetails, phone: string, referralCode: string | undefined, now: Date): NewAccount => ({
  firstName: reg.firstName,
  lastName: reg.lastName,
  phone,
  marketingOptIn: reg.marketingOptIn === true,
  termsVersion: TERMS_VERSION,
  termsAcceptedAt: now,
  eligibilityDeclared: reg.eligibilityDeclared === true,
  referralCode: reg.declinedLinkIntroduction ? null : (referralCode ?? null),
});

function ukMobile(input: string): string {
  const mobile = normaliseUkMobile(input);
  if (!mobile) throw new BadRequestException("A UK mobile number is required");
  return mobile;
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

@Injectable()
export class OtpService {
  constructor(
    @Inject(AUTH_SETTINGS) private readonly settings: AuthSettings,
    @Inject(EMAIL_SENDER) private readonly sender: EmailSender,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(DraftService) private readonly drafts: DraftService,
    @Inject(ReferralsService) private readonly referrals: ReferralsService,
  ) {}

  private hmac(data: string): string {
    return createHmac("sha256", this.settings.sessionSecret).update(data).digest("hex");
  }

  private emailHash(email: string): string {
    return this.hmac(`email:${email}`);
  }

  private codeHash(emailHash: string, code: string): string {
    return this.hmac(`code:${emailHash}:${code}`);
  }

  /** Rate-limits, then stores a hashed code. Limits count every purpose, so they behave the same for unknown emails. */
  private async issue(
    email: string,
    purpose: OtpPurpose,
    clientType: OtpRequest["clientType"],
    ip: string | undefined,
    now: Date,
  ): Promise<{ code: string; cfg: Awaited<ReturnType<typeof loadOtpConfig>> }> {
    const cfg = await loadOtpConfig();
    const emailHash = this.emailHash(email);
    const since = new Date(now.getTime() - HOUR_MS);

    const [last, sentForEmail, sentForIp] = await Promise.all([
      prisma.emailOtp.findFirst({ where: { emailHash }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
      prisma.emailOtp.count({ where: { emailHash, createdAt: { gte: since } } }),
      ip ? prisma.emailOtp.count({ where: { requestIp: ip, createdAt: { gte: since } } }) : Promise.resolve(0),
    ]);

    const decision = decideOtpSend(
      { now, lastSentAt: last?.createdAt ?? null, sentLastHourForEmail: sentForEmail, sentLastHourForIp: sentForIp },
      cfg,
    );
    if (!decision.allowed) throw new OtpRateLimitedException(decision.retryAfterSeconds);

    const code = generateOtpCode((max) => randomInt(max), cfg.codeLength);
    await prisma.emailOtp.create({
      data: {
        emailHash,
        purpose,
        codeHash: this.codeHash(emailHash, code),
        expiresAt: new Date(now.getTime() + cfg.ttlMinutes * 60_000),
        clientType,
        requestIp: ip,
      },
    });
    return { code, cfg };
  }

  /** Always answers `accepted`; whether an email goes out is invisible to the caller. */
  async request(input: OtpRequest, ip: string | undefined, now = new Date(), visit: Visit = { visitorId: null, userAgent: undefined }): Promise<OtpRequestResult> {
    const email = normaliseEmail(input.email);
    const details = input.purpose === "REGISTER" && input.registration ? input.registration : null;
    const mobile = details ? ukMobile(details.mobile) : null;
    const { code, cfg } = await this.issue(email, input.purpose, input.clientType, ip, now);

    const existing = await prisma.contractor.findUnique({ where: { email }, select: { id: true } });
    // Saved before the code goes out, so it can be finished later. Never for an email that already has an account.
    if (!existing && details && mobile) await this.savePending(email, fromRequest(details, mobile, input.referralCode, now), visit);
    // Registering with an existing email sends a sign-in code; signing in with an unknown email sends nothing, unless
    // that email started registering on the website and can finish now.
    if (existing) {
      await this.deliver(email, renderOtpEmail({ kind: "SIGN_IN", code, ttlMinutes: cfg.ttlMinutes }));
    } else if (input.purpose === "REGISTER" || (await this.pending(email, input.clientType))) {
      await this.deliver(email, renderOtpEmail({ kind: "REGISTER", code, ttlMinutes: cfg.ttlMinutes }));
    }

    return { accepted: true, resendAfterSeconds: cfg.resendCooldownSeconds, expiresInSeconds: cfg.ttlMinutes * 60 };
  }

  /** An account with no email cannot receive a code, so it cannot confirm a deletion this way. */
  private async emailOf(contractorId: string): Promise<string> {
    const contractor = await prisma.contractor.findUnique({ where: { id: contractorId }, select: { email: true } });
    if (!contractor) throw new UnauthorizedException(GENERIC_FAILURE);
    if (!contractor.email) throw new BadRequestException("Your account has no email address to send a code to");
    return contractor.email;
  }

  /** D16: emails a one-time code to the signed-in contractor's own address, to confirm deleting the account. */
  async requestAccountDeletionCode(
    contractorId: string,
    clientType: OtpRequest["clientType"],
    ip: string | undefined,
    now = new Date(),
  ): Promise<OtpRequestResult> {
    const email = await this.emailOf(contractorId);
    const { code, cfg } = await this.issue(email, "DELETE_ACCOUNT", clientType, ip, now);
    await this.deliver(email, renderOtpEmail({ kind: "DELETE_ACCOUNT", code, ttlMinutes: cfg.ttlMinutes }));
    return { accepted: true, resendAfterSeconds: cfg.resendCooldownSeconds, expiresInSeconds: cfg.ttlMinutes * 60 };
  }

  /** Checks and consumes the latest code of a purpose; every failure is the same generic 401. */
  private async consume(emailHash: string, purpose: OtpPurpose, code: string, now: Date, cfg: Awaited<ReturnType<typeof loadOtpConfig>>): Promise<void> {
    const fail = (): UnauthorizedException => new UnauthorizedException(GENERIC_FAILURE);
    const row = await prisma.emailOtp.findFirst({ where: { emailHash, purpose }, orderBy: { createdAt: "desc" } });
    if (!row) throw fail();
    if (checkOtpUsable(row, now, cfg) !== "USABLE") throw fail();

    // Count the attempt before comparing so parallel guesses cannot exceed the limit.
    const counted = await prisma.emailOtp.update({ where: { id: row.id }, data: { attempts: { increment: 1 } }, select: { attempts: true } });
    if (counted.attempts > cfg.maxAttempts) throw fail();
    if (!safeEqual(this.codeHash(emailHash, code), row.codeHash)) throw fail();

    const consumed = await prisma.emailOtp.updateMany({ where: { id: row.id, consumedAt: null }, data: { consumedAt: now } });
    if (consumed.count !== 1) throw fail();
  }

  /** D16: consumes the deletion code for this contractor, or throws a generic 403. */
  async verifyAccountDeletionCode(contractorId: string, code: string, now = new Date()): Promise<void> {
    const email = await this.emailOf(contractorId);
    try {
      await this.consume(this.emailHash(email), "DELETE_ACCOUNT", code, now, await loadOtpConfig());
    } catch (e) {
      // 403, not 401: clients treat a 401 as an expired session and would refresh or sign out over a mistyped code.
      throw e instanceof UnauthorizedException ? new ForbiddenException(GENERIC_FAILURE) : e;
    }
  }

  private async deliver(to: string, message: ReturnType<typeof renderOtpEmail>): Promise<void> {
    try {
      await this.sender.send(to, message);
    } catch (e) {
      // Never log the address or code; a delivery failure must not change the response either.
      logger.error({ errorName: e instanceof Error ? e.name : "unknown" }, "OTP email delivery failed");
    }
  }

  /** `evidence` is request metadata for referral attribution; it is hashed before storage. */
  async verify(input: OtpVerify, now = new Date(), evidence: Omit<AttributionContext, "source"> = {}, visit?: Visit): Promise<AuthResult> {
    const cfg = await loadOtpConfig();
    const email = normaliseEmail(input.email);
    const emailHash = this.emailHash(email);
    const fail = (): UnauthorizedException => new UnauthorizedException(GENERIC_FAILURE);

    // Checked before the code is used up, so a fixable problem doesn't cost the contractor their code.
    const sent = input.purpose === "REGISTER" && input.registration ? input.registration : null;
    const sentMobile = sent ? ukMobile(sent.mobile) : null;
    const saved = await this.pending(email, input.clientType);
    if (input.purpose === "REGISTER" && !sent && !saved) throw new BadRequestException("Registration details are required");

    await this.consume(emailHash, input.purpose, input.code, now, cfg);

    let contractor = await prisma.contractor.findUnique({ where: { email }, select: { id: true, firstAppSignInAt: true } });
    const registered = !contractor;
    let referralCode = input.referralCode ?? null;
    if (!contractor) {
      const account: NewAccount | null =
        sent && sentMobile ? fromRequest(sent, sentMobile, input.referralCode ?? saved?.referralCode ?? undefined, now) : saved;
      if (!account) throw fail();
      referralCode = account.referralCode;
      contractor = await this.createContractor(email, account);
      await recordEmailVerified(saved?.journeyId, contractor.id, visit?.optedOut);
    }

    // TODO(spec): Q15 attestation is accepted but not verified; the `auth.attestation` flag stays off until the provider is chosen.
    const result = await this.sessions.create({
      contractorId: contractor.id,
      clientType: input.clientType,
      appPlatform: input.clientType === "MOBILE_APP" ? input.attestation?.platform : undefined,
      attestationVerified: false,
      now,
    });

    if (input.clientType === "MOBILE_APP" && !contractor.firstAppSignInAt) {
      // TODO(spec): CH-06 first-app-sign-in behaviour lands in a later phase; only the columns are recorded now.
      await prisma.contractor.updateMany({
        where: { id: contractor.id, firstAppSignInAt: null },
        data: { firstAppSignInAt: now, firstAppSignInSessionId: result.sessionId },
      });
    }
    await this.audit.record({
      actorId: contractor.id,
      entityType: "Contractor",
      entityId: contractor.id,
      action: "SIGNED_IN",
      after: { clientType: input.clientType, purpose: input.purpose, sessionId: result.sessionId },
    });

    if (input.draftToken) {
      // Best-effort: a stale or foreign draft token must never block sign-in.
      try {
        const adopted = await this.drafts.adopt(input.draftToken, contractor.id, now);
        if (adopted) {
          await this.audit.record({
            actorId: contractor.id,
            entityType: "Contractor",
            entityId: contractor.id,
            action: "UPLOAD_DRAFT_ADOPTED",
          });
        }
      } catch (e) {
        logger.error({ errorName: e instanceof Error ? e.name : "unknown" }, "Upload draft adoption failed");
      }
    }

    if (registered && referralCode) {
      // Best-effort: a bad or stale code must never block registration. The registrant can still set an introducer later.
      try {
        await this.referrals.attribute(contractor.id, referralCode, { source: "LINK", ...evidence });
      } catch (e) {
        logger.error({ errorName: e instanceof Error ? e.name : "unknown" }, "Referral attribution failed");
      }
    }

    const target = input.returnToken ? this.sessions.verifyReturnToken(input.returnToken, now) : null;
    return { ...result, registered, ...(target ? { returnTo: routeForReturnTarget(target) } : {}) };
  }

  /** The website is where registration happens, so only it can finish one. Expired records are ignored. */
  private async pending(email: string, clientType: OtpRequest["clientType"]): Promise<NewAccount | null> {
    if (clientType !== "WEB") return null;
    return prisma.pendingRegistration.findUnique({ where: { email } });
  }

  private async savePending(email: string, account: NewAccount, visit: Visit): Promise<void> {
    // A later attempt replaces the details but not the clock, so re-requesting never earns another reminder.
    const saved = await prisma.pendingRegistration.upsert({ where: { email }, create: { email, ...account }, update: account });
    if (!saved?.journeyId) {
      const journeyId = await recordDetailsSaved(visit);
      if (journeyId) await prisma.pendingRegistration.updateMany({ where: { email }, data: { journeyId } });
    }
  }

  private async createContractor(email: string, reg: NewAccount): Promise<{ id: string; firstAppSignInAt: Date | null }> {
    try {
      // The account and what was ticked at registration are saved together, so neither can exist without the other.
      const created = await prisma.$transaction(async (tx) => {
        const contractor = await tx.contractor.create({
          data: {
            email,
            phone: reg.phone,
            firstName: reg.firstName,
            lastName: reg.lastName,
            marketingConsent: reg.marketingOptIn,
          },
          select: { id: true, firstAppSignInAt: true },
        });
        const stamp = { contractorId: contractor.id, source: "WEB", grantedAt: new Date() };
        // Dated when it was ticked, which for a saved registration is earlier than the account.
        await tx.consentRecord.create({ data: { ...stamp, grantedAt: reg.termsAcceptedAt, purpose: TERMS_PURPOSE, wordingVersion: reg.termsVersion } });
        if (reg.marketingOptIn) {
          await tx.consentRecord.create({
            data: { ...stamp, purpose: "LOOP_MARKETING", wordingVersion: CONSENT_WORDING.LOOP_MARKETING.version },
          });
        }
        if (reg.eligibilityDeclared) {
          await tx.eligibilityDeclaration.create({
            data: { contractorId: contractor.id, ukBased: true, rightToWork: true, wordingVersion: ELIGIBILITY_WORDING_VERSION },
          });
        }
        await tx.pendingRegistration.deleteMany({ where: { email } });
        return contractor;
      });
      await this.audit.record({
        actorId: created.id,
        entityType: "Contractor",
        entityId: created.id,
        action: "REGISTERED",
        after: { marketingConsent: reg.marketingOptIn, termsAccepted: true, termsVersion: reg.termsVersion },
      });
      return created;
    } catch (e) {
      // TODO(spec): Q1 mobile ownership is not verified; a clashing number is refused without naming the owner.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        throw new ConflictException("Could not complete registration with those details");
      }
      throw e;
    }
  }
}
