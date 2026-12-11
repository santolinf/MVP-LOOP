import { describe, expect, it } from "vitest";
import { EMPTY_JOIN_PROFILE, JoinProfileSchema, type JoinProfile, type ProfileDetails } from "@loop/contracts";
import { preferenceProblems } from "@loop/domain";
import { fromStored, toDetails, toJoinProfile } from "../answers";

const STORED: JoinProfile = {
  ...EMPTY_JOIN_PROFILE,
  title: "Tester",
  targetDayRatePence: 60000,
  minDayRatePence: 50000,
  usesUmbrella: false,
  workLocations: ["LONDON"],
  londonAreas: ["CENTRAL"],
  londonOther: "Croydon",
  otherPlaces: ["Reading"],
  otherLocations: "Reading",
  workLocationsConfirmed: true,
  remoteUk: false,
  workPatterns: ["HYBRID"],
  hybridDays: 2,
};
const DETAILS: ProfileDetails = { securityClearance: "NO", ir35Status: "OUTSIDE", workPattern: "FULL_TIME" };

describe("preferences answers", () => {
  it("saves an unchanged record exactly as it was", () => {
    const answers = fromStored(STORED, DETAILS);
    expect(preferenceProblems(answers)).toEqual([]);
    const saved = toJoinProfile(answers, STORED);
    expect(saved).toEqual(STORED);
    expect(JoinProfileSchema.safeParse(saved).success).toBe(true);
    expect(toDetails(answers, DETAILS)).toEqual(DETAILS);
  });

  it("keeps the towns and borough text it cannot edit", () => {
    const saved = toJoinProfile({ ...fromStored(STORED, DETAILS), targetRate: "700" }, STORED);
    expect(saved).toMatchObject({ targetDayRatePence: 70000, otherPlaces: ["Reading"], londonOther: "Croydon", title: "Tester" });
  });

  it("drops the London answers when London is no longer chosen", () => {
    const saved = toJoinProfile({ ...fromStored(STORED, DETAILS), locations: ["WALES"] }, STORED);
    expect(saved).toMatchObject({ londonAreas: [], londonOther: null });
  });
});
