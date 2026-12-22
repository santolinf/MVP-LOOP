import type { ReminderType } from "@loop/domain";

const AVAILABILITY = "Please confirm your availability.";

/** Fixed wording: no names, dates or other personal details, as a locked phone shows it. */
const BODY: Partial<Record<ReminderType, string>> = {
  NOTICE_DATE_PASSED: "Please check your earliest start date.",
  CONTRACT_END_DATE: "Tell us what is happening with your contract.",
  CONTRACT_END_FOLLOW_UP: "Tell us what is happening with your contract.",
  PROFILE_REVIEW: "Please check your profile is up to date.",
  CV_REVIEW: "Is your CV still current?",
  INTRODUCTIONS_NUDGE: "Invite another contractor to LOOP.",
};

export function renderPush(type: ReminderType): { title: string; body: string } {
  return { title: "LOOP", body: BODY[type] ?? AVAILABILITY };
}
