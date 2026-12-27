// Accounts that never add a CV are deleted after 30 days (Richard, 27 December 2026), with a warning first.

export const NO_CV_RETENTION_DAYS = 30;
export const NO_CV_WARNING_DAYS = 3;
/** A warning this old no longer counts, so nobody is deleted on the strength of one they got long ago. */
const WARNING_EXPIRES_DAYS = 14;

const DAY = 86_400_000;

/** `from` is when the account was created, or when this rule was released for accounts that already existed. */
export function noCvRetention(i: { from: Date; warnedAt: Date | null; now: Date }): "keep" | "warn" | "erase" {
  const age = (d: Date) => (i.now.getTime() - d.getTime()) / DAY;
  if (age(i.from) < NO_CV_RETENTION_DAYS - NO_CV_WARNING_DAYS) return "keep";
  if (!i.warnedAt || age(i.warnedAt) > WARNING_EXPIRES_DAYS) return "warn";
  return age(i.from) >= NO_CV_RETENTION_DAYS && age(i.warnedAt) >= NO_CV_WARNING_DAYS ? "erase" : "keep";
}

/** The date quoted in the warning: day 30, or later if the warning itself is late. */
export const noCvDeletionDate = (from: Date, warnedAt: Date): Date =>
  new Date(Math.max(from.getTime() + NO_CV_RETENTION_DAYS * DAY, warnedAt.getTime() + NO_CV_WARNING_DAYS * DAY));
