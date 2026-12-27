import type { ConfirmAvailabilityRequest, Me } from "@loop/contracts";
import { londonDate, normaliseSituation } from "@loop/domain";
import { noticeProblem, type NoticeValue } from "@loop/ui/notice-options";

/** The four situations the website offers; "available now" and "available soon" share one employment value. */
export const SITUATIONS = [
  { value: "in-contract", label: "Currently in contract" },
  { value: "available-now", label: "Available now" },
  { value: "available-soon", label: "Available soon" },
  { value: "permanent", label: "Permanently employed, open to contracting" },
] as const;

export type Situation = (typeof SITUATIONS)[number]["value"];

type Facts = Pick<Me, "employment" | "availableFrom" | "contractEndDate">;

export function situationOf(me: Facts): Situation {
  if (me.employment === "PERMANENT") return "permanent";
  if (me.employment === "BETWEEN_CONTRACTS") return me.availableFrom ? "available-soon" : "available-now";
  return "in-contract";
}

export const endDatePassed = (me: Facts, now: Date): boolean =>
  me.employment === "CONTRACTING" && me.contractEndDate !== null && me.contractEndDate < londonDate(now);

/**
 * What "Still the same" sends, matching the one-touch email link. Null when there is nothing safe to repeat: the
 * contractor has to say what is happening, because a passed end date never means available (B3).
 */
export function stillTheSame(me: Facts, now: Date): ConfirmAvailabilityRequest | null {
  const { employment } = me;
  if (!employment) return null;
  if (employment === "CONTRACTING") {
    if (!me.contractEndDate || endDatePassed(me, now)) return null;
    return { employment, availableFrom: null, contractEndDate: me.contractEndDate };
  }
  // A start date that has passed means "available now" and cannot be sent again as a past date.
  const availableFrom = employment === "BETWEEN_CONTRACTS" && me.availableFrom && me.availableFrom >= londonDate(now) ? me.availableFrom : null;
  return { employment, availableFrom, contractEndDate: null };
}

export interface FormValues {
  situation: Situation;
  availableFrom: string | null;
  contractEndDate: string | null;
  /** A permanent employee's notice answers (shared with the website). */
  notice: NoticeValue;
  /** The fixed date already saved, which is accepted unchanged even once it has passed. */
  savedStartDate: string | null;
}

export function toRequest(v: FormValues): ConfirmAvailabilityRequest {
  if (v.situation === "in-contract") return { employment: "CONTRACTING", availableFrom: null, contractEndDate: v.contractEndDate };
  if (v.situation === "permanent") return { employment: "PERMANENT", availableFrom: null, contractEndDate: null };
  return { employment: "BETWEEN_CONTRACTS", availableFrom: v.situation === "available-soon" ? v.availableFrom : null, contractEndDate: null };
}

/** What to ask for before saving, or null. The date limits are the server's own rule from `@loop/domain`. */
export function formProblem(v: FormValues, now: Date): string | null {
  if (v.situation === "in-contract" && !v.contractEndDate) return "Choose your expected contract end date.";
  if (v.situation === "available-soon" && !v.availableFrom) return "Choose the date you are available from.";
  if (v.situation === "permanent") {
    return noticeProblem(v.notice, { earliestStartDate: v.savedStartDate }, londonDate(now));
  }
  const issue = normaliseSituation({ ...toRequest(v), contractEndDate: toRequest(v).contractEndDate ?? null }, now).issues[0];
  if (!issue) return null;
  const subject = issue.field === "availableFrom" ? "the date you are available from" : "your expected contract end date";
  return issue.message.includes("past") ? `Choose today or a future date for ${subject}.` : `Choose ${subject} within the next three years.`;
}

/**
 * What to say after "Still correct". The server's colour decides: on a contract's end date it stays grey, so the app must
 * not claim the contractor is up to date (issue #80).
 */
export const stillGreyNotice = (colour: Me["availability"]["colour"]) =>
  colour === "GREY"
    ? { title: "Check-in recorded", message: "Your check-in has been recorded. Please update your availability to show your current status." }
    : null;
