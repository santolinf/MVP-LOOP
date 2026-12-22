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
