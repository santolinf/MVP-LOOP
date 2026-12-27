// Reminders to add a CV (issue #41): after one hour, then daily for seven days, then a phone call. They run from "Do it
// later", or from account creation for someone who left at the CV step without choosing it.
import { londonHour } from "../messaging/index.js";
import { londonDaysBetween } from "../time/index.js";

/** Narrower than general quiet hours: these are sent from 08:00 until 20:00 UK time only. */
export const CV_REMINDER_HOURS = { startHour: 8, endHour: 20 } as const;

/** Step 1 is the one-hour reminder; steps 2 to 8 are days 1 to 7. */
export const CV_REMINDER_STEPS = 8;

/** London days after "Do it later" at which someone still without a CV is put on the call list. */
export const CV_CALL_AFTER_DAYS = 8;

const HOUR = 3_600_000;

export const canSendCvReminderAt = (now: Date): boolean => {
  const h = londonHour(now);
  return h >= CV_REMINDER_HOURS.startHour && h < CV_REMINDER_HOURS.endHour;
};

export const cvReminderDueAt = (deferredAt: Date, step: number): Date => new Date(deferredAt.getTime() + (step === 1 ? HOUR : (step - 1) * 24 * HOUR));

/**
 * The reminder to send now, or null. Ones missed (overnight or downtime) are not sent late as a burst: only the latest
 * due one goes, and a daily one never follows another reminder on the same day.
 */
export function dueCvReminder(i: { deferredAt: Date; lastStep: number; lastSentAt: Date | null; now: Date }): number | null {
  if (!canSendCvReminderAt(i.now) || londonDaysBetween(i.deferredAt, i.now) > CV_CALL_AFTER_DAYS) return null;
  for (let step = CV_REMINDER_STEPS; step > i.lastStep; step--) {
    if (cvReminderDueAt(i.deferredAt, step).getTime() > i.now.getTime()) continue;
    return step > 1 && i.lastSentAt && londonDaysBetween(i.lastSentAt, i.now) === 0 ? null : step;
  }
  return null;
}

export const isCvCallDue = (deferredAt: Date, now: Date): boolean => londonDaysBetween(deferredAt, now) >= CV_CALL_AFTER_DAYS;
