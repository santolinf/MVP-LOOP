// The CV requirement for going live (issue #41): what one upload's reading means, and where a contractor stands.
import { describeFailure } from "../extraction/failure.js";

/** An upload-later link lives this long, or until a CV is accepted. */
export const CV_UPLOAD_LINK_DAYS = 7;

/** A reading still pending after this long will not finish: that is our failure, so it does not hold the contractor back. */
export const CV_READ_GRACE_MS = 10 * 60_000;

export type CvReading = "PENDING" | "READ" | "AI_FAILED" | "UNREADABLE";

/**
 * Only a file with no text we can take from it is UNREADABLE. Every failure on our side (AI down, timed out, nothing
 * found, retries used up, a lost job) is AI_FAILED, which is accepted and flagged.
 */
export function cvReading(run: { status: string; error: string | null } | null, uploadedAt: Date, now: Date): CvReading {
  if (!run || run.status === "PENDING") return now.getTime() - uploadedAt.getTime() > CV_READ_GRACE_MS ? "AI_FAILED" : "PENDING";
  if (run.status === "READY") return "READ";
  return describeFailure(run.error).reason === "UNREADABLE" ? "UNREADABLE" : "AI_FAILED";
}

export const CV_STATES = ["NONE", "PROCESSING", "UNREADABLE", "ACCEPTED"] as const;
export type CvState = (typeof CV_STATES)[number];
export type CvProblem = "AI_FAILED" | "UNREADABLE";

export interface CvStanding {
  state: CvState;
  /** What to tell the contractor about their newest CV. */
  problem: CvProblem | null;
}

/**
 * `newestFirst` holds the readings of the stored (virus-checked) uploads. One accepted CV is enough, so a later upload
 * that cannot be read never takes the earlier one away.
 */
export function cvStanding(newestFirst: readonly CvReading[]): CvStanding {
  const newest = newestFirst[0];
  const problem = newest === "AI_FAILED" || newest === "UNREADABLE" ? newest : null;
  const has = (...r: CvReading[]) => newestFirst.some((x) => r.includes(x));
  const state: CvState = has("READ", "AI_FAILED") ? "ACCEPTED" : has("PENDING") ? "PROCESSING" : has("UNREADABLE") ? "UNREADABLE" : "NONE";
  return { state, problem };
}

export const CONTRACTOR_STATUSES = ["CV_NEEDED", "PROCESSING", "ACTION_NEEDED", "LIVE"] as const;
export type ContractorStatus = (typeof CONTRACTOR_STATUSES)[number];

/**
 * The four statuses of the developer brief. `activationQueued` is someone who asked to go live with only their CV
 * missing: once it is in, the background job takes them live and there is nothing left for them to do.
 */
export function contractorStatus(live: boolean, cv: CvState, activationQueued = false): ContractorStatus {
  if (live) return "LIVE";
  if (cv === "NONE") return "CV_NEEDED";
  if (cv === "PROCESSING" || (activationQueued && cv === "ACCEPTED")) return "PROCESSING";
  return "ACTION_NEEDED";
}
