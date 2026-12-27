// Issue #41 funnel tracking. Every function swallows its own errors: counting must never break a registration.
import { prisma } from "@loop/db";
import { deviceClass, type InviteSource } from "@loop/domain";
import { logger } from "../../common/logger.js";
import { readCookie } from "../../common/cookies.js";

export const VISITOR_COOKIE = "loop_visitor";
export const VISITOR_DAYS = 30;
/** Set by "Don't count my visit". 400 days is the longest a browser keeps a cookie. */
export const NO_COUNT_COOKIE = "loop_no_count";
export const NO_COUNT_DAYS = 400;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface Visit {
  visitorId: string | null;
  userAgent: string | undefined;
  /** This browser asked not to be counted: nothing about it is recorded. */
  optedOut?: boolean;
}

export function visitFrom(headers: Record<string, string | string[] | undefined> | undefined): Visit {
  const header = (name: string) => {
    const v = headers?.[name];
    return typeof v === "string" ? v : undefined;
  };
  const id = readCookie(header("cookie"), VISITOR_COOKIE);
  return {
    visitorId: id && UUID.test(id) ? id : null,
    userAgent: header("user-agent"),
    optedOut: readCookie(header("cookie"), NO_COUNT_COOKIE) === "1",
  };
}

async function safely<T>(work: () => Promise<T>): Promise<T | null> {
  try {
    return await work();
  } catch (e) {
    logger.error({ errorName: e instanceof Error ? e.name : "unknown" }, "funnel tracking failed");
    return null;
  }
}

/** The first invitation link a visitor opens decides their source. */
export const recordLinkOpened = (visitorId: string, source: InviteSource, userAgent: string | undefined, now = new Date()) =>
  safely(() => prisma.funnelJourney.upsert({ where: { visitorId }, create: { visitorId, source, device: deviceClass(userAgent), linkOpenedAt: now }, update: {} }));

/** Returns the journey to keep with the holding record. */
export const recordDetailsSaved = (visit: Visit, now = new Date()): Promise<string | null> =>
  safely(async () => {
    if (visit.optedOut) return null;
    const seen = visit.visitorId ? await prisma.funnelJourney.findUnique({ where: { visitorId: visit.visitorId } }) : null;
    if (seen && !seen.contractorId) {
      if (!seen.detailsSavedAt) await prisma.funnelJourney.update({ where: { id: seen.id }, data: { detailsSavedAt: now } });
      return seen.id;
    }
    // A shared device: the visitor's journey already belongs to someone, so this one starts its own.
    const created = await prisma.funnelJourney.create({
      data: { visitorId: seen ? null : visit.visitorId, source: seen?.source ?? "UNKNOWN", device: deviceClass(visit.userAgent), detailsSavedAt: now },
    });
    return created.id;
  });

export const recordEmailVerified = (journeyId: string | null | undefined, contractorId: string, optedOut = false, now = new Date()) =>
  safely(async () => {
    if (optedOut) {
      // They may have opted out between asking for the code and entering it.
      if (journeyId) await prisma.funnelJourney.deleteMany({ where: { id: journeyId } });
      return;
    }
    const linked = journeyId ? await prisma.funnelJourney.updateMany({ where: { id: journeyId, contractorId: null }, data: { contractorId, emailVerifiedAt: now } }) : null;
    if (linked?.count !== 1) await prisma.funnelJourney.create({ data: { contractorId, detailsSavedAt: now, emailVerifiedAt: now } });
  });

type Step = "cvDeferredAt" | "completedAt" | "liveAt";

/** First time only. Accounts from before tracking have no journey and are left out. */
export const recordStep = (contractorId: string, step: Step, now = new Date()) =>
  safely(() => prisma.funnelJourney.updateMany({ where: { contractorId, [step]: null }, data: { [step]: now } }));

/** A CV arrived: during registration, or later if they had chosen "Do it later" or had been reminded. */
export const recordCvIn = (contractorId: string, now = new Date()) =>
  safely(async () => {
    const j = await prisma.funnelJourney.findUnique({ where: { contractorId } });
    if (!j || j.cvUploadedAt || j.cvAddedLaterAt) return;
    const late = !!j.cvDeferredAt || !!(await prisma.contractor.findFirst({ where: { id: contractorId, cvReminderStep: { gt: 0 } }, select: { id: true } }));
    await prisma.funnelJourney.update({ where: { id: j.id }, data: late ? { cvAddedLaterAt: now } : { cvUploadedAt: now } });
  });

/** Which emailed link brought a late CV (0 for the first one). */
export const recordCvLink = (contractorId: string, reminderStep: number) =>
  safely(() => prisma.funnelJourney.updateMany({ where: { contractorId, cvAddedLaterAt: { not: null }, reminderStep: null }, data: { reminderStep } }));

/** Removes what is already held about this browser, and this account if signed in. Monthly totals name nobody. */
export async function forgetVisit(visitorId: string | null, contractorId: string | undefined): Promise<void> {
  const own = [...(visitorId ? [{ visitorId }] : []), ...(contractorId ? [{ contractorId }] : [])];
  if (own.length > 0) await prisma.funnelJourney.deleteMany({ where: { OR: own } });
}
