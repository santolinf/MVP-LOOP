import { describe, expect, it } from "vitest";
import type { GoLiveBlocker } from "../golive/index.js";
import { nextJoinStep, type JoinStep } from "./index.js";

const ALL: GoLiveBlocker[] = ["PROFILE_FIELD_MISSING", "PROFILE_INCOMPLETE", "AVAILABILITY_NOT_CONFIRMED", "PREFERENCES_INCOMPLETE", "CONSENT_PROFILE_VISIBILITY"];

describe("nextJoinStep", () => {
  it.each<[string, boolean, boolean, GoLiveBlocker[], JoinStep | null]>([
    ["a new account starts at the CV", false, false, ALL, "CV"],
    ["with a CV, the profile review is next", false, true, ALL, "PROFILE"],
    ["profile done: availability", false, true, ["AVAILABILITY_NOT_CONFIRMED", "PREFERENCES_INCOMPLETE"], "AVAILABILITY"],
    ["availability done: preferences", false, true, ["PREFERENCES_INCOMPLETE", "CONSENT_OPERATIONAL_EMAIL"], "PREFERENCES"],
    ["only consents left: review", false, true, ["CONSENT_PROFILE_VISIBILITY"], "REVIEW"],
    ["nothing left but not yet live: review", false, true, [], "REVIEW"],
    ["a missing eligibility answer comes first", false, true, ["ELIGIBILITY_MISSING", ...ALL], "ELIGIBILITY"],
    ["someone who has been live is never sent back", true, false, ALL, null],
  ])("%s", (_name, everLive, cvStepDone, blockers, expected) => {
    expect(nextJoinStep({ everLive, cvStepDone, blockers })).toBe(expected);
  });
});
