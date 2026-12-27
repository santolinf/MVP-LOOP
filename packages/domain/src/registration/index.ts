// Account-first registration (issue #41): the holding record kept until the email code is accepted, and where an
// unfinished registration resumes.
import type { GoLiveBlocker } from "../golive/index.js";

/** An unverified address gets one "finish signing up" email after this long, and nothing more. */
export const PENDING_REGISTRATION_REMINDER_MINUTES = 60;

/** TODO(spec): the retention period is for Richard to confirm, and the privacy notice must state it. */
export const PENDING_REGISTRATION_RETENTION_DAYS = 30;

export const JOIN_STEPS = ["ELIGIBILITY", "CV", "PROFILE", "AVAILABILITY", "PREFERENCES", "REVIEW"] as const;
export type JoinStep = (typeof JOIN_STEPS)[number];

/**
 * The first unfinished registration step, or null for someone who has been live: they are never sent back into
 * registration, even if they later come off live.
 */
export function nextJoinStep(input: { everLive: boolean; cvStepDone: boolean; blockers: readonly GoLiveBlocker[] }): JoinStep | null {
  if (input.everLive) return null;
  const has = (...b: GoLiveBlocker[]) => b.some((x) => input.blockers.includes(x));
  if (has("ELIGIBILITY_MISSING")) return "ELIGIBILITY";
  if (has("NAME_MISSING", "PROFILE_FIELD_MISSING", "PROFILE_INCOMPLETE")) return input.cvStepDone ? "PROFILE" : "CV";
  if (has("AVAILABILITY_NOT_CONFIRMED")) return "AVAILABILITY";
  if (has("PREFERENCES_INCOMPLETE")) return "PREFERENCES";
  return "REVIEW";
}
