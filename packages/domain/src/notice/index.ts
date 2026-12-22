// Notice period and earliest possible start date for permanently employed contractors. Pure: no I/O.
//
// One shared calculation for the API, and through it the website, the app, Admin and (later) search and matching.
// Clients never work the date out themselves (architecture rule 13). "Today" is the Europe/London calendar date.

import type { EmploymentSituation } from "../availability/index.js";
import { londonDate } from "../time/index.js";

/**
 * The notice periods a contractor can choose, shortest first. Four weeks and one calendar month are different
 * choices: weeks add 7 days each, months add calendar months.
 */
export const NOTICE_PERIODS = [
  "NONE",
  "ONE_WEEK",
  "TWO_WEEKS",
  "FOUR_WEEKS",
  "ONE_MONTH",
  "SIX_WEEKS",
  "EIGHT_WEEKS",
  "TWO_MONTHS",
  "THREE_MONTHS",
  "SIX_MONTHS",
] as const;
export type NoticePeriod = (typeof NOTICE_PERIODS)[number];

export const NOTICE_PERIOD_LABELS: Record<NoticePeriod, string> = {
  NONE: "None (available immediately)",
  ONE_WEEK: "1 week",
  TWO_WEEKS: "2 weeks",
  FOUR_WEEKS: "4 weeks",
  ONE_MONTH: "1 month",
  SIX_WEEKS: "6 weeks",
  EIGHT_WEEKS: "8 weeks",
  TWO_MONTHS: "2 months",
  THREE_MONTHS: "3 months",
  SIX_MONTHS: "6 months",
};

const LENGTH: Record<NoticePeriod, { days: number } | { months: number }> = {
  NONE: { days: 0 },
  ONE_WEEK: { days: 7 },
  TWO_WEEKS: { days: 14 },
  FOUR_WEEKS: { days: 28 },
  ONE_MONTH: { months: 1 },
  SIX_WEEKS: { days: 42 },
  EIGHT_WEEKS: { days: 56 },
  TWO_MONTHS: { months: 2 },
  THREE_MONTHS: { months: 3 },
  SIX_MONTHS: { months: 6 },
};

export function isNoticePeriod(value: unknown): value is NoticePeriod {
  return typeof value === "string" && (NOTICE_PERIODS as readonly string[]).includes(value);
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * `from` (YYYY-MM-DD) plus the notice period, as YYYY-MM-DD. Months keep the day of the month, limited to the last day
 * of a shorter month: 31 January plus one month is 28 February (29 in a leap year).
 */
export function addNotice(from: string, period: NoticePeriod): string {
  const [y, m, d] = from.split("-").map(Number) as [number, number, number];
  const length = LENGTH[period];
  if ("days" in length) {
    const t = new Date(Date.UTC(y, m - 1, d + length.days));
    return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
  }
  const index = m - 1 + length.months;
  const year = y + Math.floor(index / 12);
  const month = index % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${year}-${pad(month + 1)}-${pad(Math.min(d, lastDay))}`;
}

/**
 * - ROLLING: notice not yet handed in; the date is today plus the notice period and moves on each day.
 * - FIXED: notice handed in; the contractor's own date, still ahead or today.
 * - FIXED_PASSED: that date has gone by. The contractor stays Permanently Employed and is asked to reconfirm.
 * - NEEDS_CONFIRMATION: not enough is known (for example a record from before notice periods were structured).
 *   Nothing rolls until the contractor answers.
 */
export type EarliestStartState = "ROLLING" | "FIXED" | "FIXED_PASSED" | "NEEDS_CONFIRMATION";

export interface NoticeFacts {
  noticePeriod: NoticePeriod | null;
  /** Whether the contractor has handed in their notice. Null until they have answered. */
  noticeGiven: boolean | null;
  /** The contractor's own date (YYYY-MM-DD). Used only when notice has been given, or while that is unanswered. */
  fixedDate: string | null;
}

export interface EarliestStart {
  date: string | null;
  state: EarliestStartState;
}

export function earliestStart(facts: NoticeFacts, now: Date): EarliestStart {
  const today = londonDate(now);
  if (facts.noticeGiven === null) return { date: facts.fixedDate, state: "NEEDS_CONFIRMATION" };
  if (!facts.noticeGiven) {
    return facts.noticePeriod
      ? { date: addNotice(today, facts.noticePeriod), state: "ROLLING" }
      : { date: null, state: "NEEDS_CONFIRMATION" };
  }
  if (!facts.fixedDate) return { date: null, state: "NEEDS_CONFIRMATION" };
  return { date: facts.fixedDate, state: facts.fixedDate < today ? "FIXED_PASSED" : "FIXED" };
}

const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, six: 6, eight: 8 };

/**
 * Reads the free text older records hold ("4 weeks", "one month", "Immediate") when, and only when, it means exactly one
 * of the options. Anything else returns null so the contractor is asked rather than guessed at: ranges, qualifiers
 * ("approx", "up to"), days, and lengths with no option (12 weeks is not 3 months).
 */
export function parseNoticeText(text: string | null | undefined): NoticePeriod | null {
  const t = (text ?? "").trim().toLowerCase().replace(/\.$/, "").replace(/\s+/g, " ");
  if (/^(none|no notice|immediate|immediately|nil)$/.test(t)) return "NONE";
  const match = /^(\d{1,2}|[a-z]+)[ -]?(weeks?|wks?|months?|mths?)$/.exec(t);
  if (!match) return null;
  const n = /^\d+$/.test(match[1] ?? "") ? Number(match[1]) : WORDS[match[1] ?? ""];
  if (!n) return null;
  const weeks = /^w/.test(match[2] ?? "");
  const found = (NOTICE_PERIODS as readonly string[]).find((p) => {
    const length = LENGTH[p as NoticePeriod];
    return weeks ? "days" in length && length.days === n * 7 && n > 0 : "months" in length && length.months === n;
  });
  return (found as NoticePeriod | undefined) ?? null;
}

/**
 * The earliest start date that future agency search and matching may use, as YYYY-MM-DD, or null when it is unknown.
 * Only a permanent employee has one, and only while it can be relied on: calculated from notice not yet handed in, or a
 * fixed date still ahead. A passed date, or an answer that has not been confirmed, is unknown rather than guessed.
 * This is what is cached for search; screens use `earliestStart` so they can say why.
 */
export function searchEarliestStart(employment: EmploymentSituation | null, facts: NoticeFacts, now: Date): string | null {
  if (employment !== "PERMANENT") return null;
  const r = earliestStart(facts, now);
  return r.state === "ROLLING" || r.state === "FIXED" ? r.date : null;
}
