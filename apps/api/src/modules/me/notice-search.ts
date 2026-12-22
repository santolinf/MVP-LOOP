import { searchEarliestStart, type EmploymentSituation } from "@loop/domain";
import { storedPeriod } from "./notice-answer.js";

interface JoinNoticeRow {
  noticePeriod: string | null;
  noticePeriodText: string | null;
  noticeGiven: boolean | null;
  earliestStartDate: Date | null;
}

/**
 * The value cached on the contractor for search: the earliest start date they can be relied on for, or null. The rules
 * are `searchEarliestStart` in the domain; this only supplies the stored answer and turns the result back into a date.
 */
export function cachedEarliestStart(employment: EmploymentSituation | null, join: JoinNoticeRow | null, now: Date): Date | null {
  const date = searchEarliestStart(
    employment,
    {
      noticePeriod: join ? storedPeriod(join) : null,
      noticeGiven: join?.noticeGiven ?? null,
      fixedDate: join?.earliestStartDate ? join.earliestStartDate.toISOString().slice(0, 10) : null,
    },
    now,
  );
  return date ? new Date(`${date}T00:00:00Z`) : null;
}

export const sameDay = (a: Date | null, b: Date | null): boolean => (a === null || b === null ? a === b : a.getTime() === b.getTime());
