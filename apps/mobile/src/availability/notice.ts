import type { JoinProfileDto } from "@loop/api-client";
import { NOTICE_PERIOD_LABELS, describeEarliestStart } from "@loop/ui/notice-options";

export type Notice = Pick<JoinProfileDto, "noticePeriod" | "noticePeriodText" | "earliestStart">;

/** The notice period in words: the chosen one, or an older record's own text, or "Not provided". */
export const periodOf = (p: Notice): string => (p.noticePeriod ? NOTICE_PERIOD_LABELS[p.noticePeriod] : null) ?? p.noticePeriodText ?? "Not provided";

/** One line for a list row: the period and the date in force. A saved date that has not been confirmed is not shown as one. */
export function noticeLine(p: Notice): string {
  const start = describeEarliestStart(p.earliestStart ?? null);
  const inForce = p.earliestStart && p.earliestStart.state !== "NEEDS_CONFIRMATION" ? start.date : null;
  return `${periodOf(p)} · ${inForce ? `earliest start ${inForce}` : "start date to be confirmed"}`;
}
