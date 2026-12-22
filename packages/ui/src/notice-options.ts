// How a permanent employee's notice period and earliest start date are chosen and described, shared by the website, Admin
// and the app so the wording cannot drift. The date itself is always worked out by the server (`@loop/domain`); this only
// words what it returns.

/** The choices, shortest first. Four weeks and one calendar month are different. Mirrors NOTICE_PERIODS in @loop/domain. */
export const NOTICE_PERIOD_OPTIONS = [
  ["NONE", "None (available immediately)"],
  ["ONE_WEEK", "1 week"],
  ["TWO_WEEKS", "2 weeks"],
  ["FOUR_WEEKS", "4 weeks"],
  ["ONE_MONTH", "1 month"],
  ["SIX_WEEKS", "6 weeks"],
  ["EIGHT_WEEKS", "8 weeks"],
  ["TWO_MONTHS", "2 months"],
  ["THREE_MONTHS", "3 months"],
  ["SIX_MONTHS", "6 months"],
] as const;

export const NOTICE_PERIOD_LABELS: Record<string, string> = Object.fromEntries(NOTICE_PERIOD_OPTIONS);

export type EarliestStartStateName = "ROLLING" | "FIXED" | "FIXED_PASSED" | "NEEDS_CONFIRMATION";

export interface EarliestStartLike {
  date: string | null;
  state: EarliestStartStateName;
}

export interface EarliestStartText {
  /** The date to show, formatted, or null. */
  date: string | null;
  /** Why the date is what it is, or what the contractor should do. */
  note: string;
  /** True when the contractor has to do something: a fixed date has passed, or the answer is unconfirmed. */
  needsAttention: boolean;
}

/** "13 January 2027" from a YYYY-MM-DD date, as the rest of the site writes dates. Noon avoids any day shift from the viewer's time zone. */
export function formatNoticeDate(iso: string | null | undefined): string | null {
  return iso ? new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : null;
}

/**
 * `who` is "you" for the contractor's own screens and "contractor" for Admin. A saved date that has not been confirmed
 * is shown as a saved date, never as one in force.
 */
export function describeEarliestStart(start: EarliestStartLike | null | undefined, who: "you" | "contractor" = "you"): EarliestStartText {
  const you = who === "you";
  if (!start) return { date: null, note: "Not provided.", needsAttention: false };
  const date = formatNoticeDate(start.date);
  switch (start.state) {
    case "ROLLING":
      return { date, note: you ? "Worked out from your notice period. It moves on each day." : "Calculated from their notice period. It moves on each day.", needsAttention: false };
    case "FIXED":
      return { date, note: you ? "The date you gave us." : "A fixed date given by the contractor.", needsAttention: false };
    case "FIXED_PASSED":
      return {
        date,
        note: you ? "This date has passed. Please update it." : "The fixed date has passed. Waiting for the contractor to update it.",
        needsAttention: true,
      };
    case "NEEDS_CONFIRMATION":
      return {
        date,
        note: you
          ? `${date ? "This is the date you saved. " : ""}Please confirm your notice period and earliest start date.`
          : `${date ? "A saved date, not yet confirmed. " : ""}The contractor has not confirmed their notice details.`,
        needsAttention: true,
      };
  }
}

// ---- the form's rules, shared by the website and the app ----------------------------------------------------------------

/** A permanent employee's answers. `period` and `date` are empty strings until chosen; `given` is null until answered. */
export interface NoticeValue {
  period: string;
  given: boolean | null;
  date: string;
}

export interface SavedNotice {
  noticeGiven?: boolean | null;
  noticePeriod?: string | null;
  earliestStartDate?: string | null;
}

/** What a form starts from: what is saved. While the date is calculated it is not the contractor's to carry over; a saved but unconfirmed one is. */
export function savedNotice(profile: SavedNotice | null | undefined): NoticeValue {
  const given = profile?.noticeGiven ?? null;
  return { period: profile?.noticePeriod ?? "", given, date: given === false ? "" : (profile?.earliestStartDate ?? "") };
}

/** What is still needed before a permanent employee can save, or null. `today` is the London date. The server applies the same date rule. */
export function noticeProblem(value: NoticeValue, saved: SavedNotice | null | undefined, today: string): string | null {
  if (!value.period) return "Choose your notice period.";
  if (value.given === null) return "Tell us whether you have handed in your notice.";
  if (value.given && !value.date) return "Enter your earliest possible start date.";
  // A date saved earlier is accepted unchanged, so that saving something else never fails because it has since passed.
  if (value.given && value.date !== (saved?.earliestStartDate ?? "") && value.date < today) {
    return "Your earliest possible start date cannot be in the past.";
  }
  return null;
}

export interface NoticePatch {
  noticePeriod: string | null;
  noticeGiven: boolean | null;
  earliestStartDate: string | null;
  noticePeriodText?: null;
}

/**
 * The fields to send back with the rest of the saved profile. The older free text is left alone for a permanent
 * employee: the server writes it from the notice period, and changing it from here would make this look like an older
 * app's save. Anyone who is not permanent has all of it cleared.
 */
export function noticePatch(permanent: boolean, value: NoticeValue): NoticePatch {
  if (!permanent) return { noticePeriod: null, noticeGiven: null, earliestStartDate: null, noticePeriodText: null };
  return {
    noticePeriod: value.period,
    noticeGiven: value.given,
    // Handed in: the contractor's own date. Not handed in: none is sent, because the server works it out.
    earliestStartDate: value.given ? value.date : null,
  };
}
