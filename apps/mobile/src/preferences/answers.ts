import type { JoinProfileDto as JoinProfile, ProfileDetailsDto as ProfileDetails } from "@loop/api-client";
import type { PreferenceAnswers } from "@loop/domain";

export interface Answers extends PreferenceAnswers {
  ir35: "INSIDE" | "OUTSIDE" | "EITHER" | null;
  locations: JoinProfile["workLocations"];
  otherPlaces: string[];
  londonAreas: JoinProfile["londonAreas"];
  patterns: JoinProfile["workPatterns"];
  travel: "YES" | "NO" | "DEPENDS" | null;
}

type YesNo = "yes" | "no" | null;
const yesNo = (b: boolean | null): YesNo => (b === null ? null : b ? "yes" : "no");
const bool = (v: YesNo): boolean | null => (v === null ? null : v === "yes");
const pounds = (pence: number | null): string => (pence ? String(Math.round(pence / 100)) : "");

export function fromStored(j: JoinProfile, d: ProfileDetails): Answers {
  return {
    targetRate: pounds(j.targetDayRatePence),
    minRate: pounds(j.minDayRatePence),
    ir35: d.ir35Status === "INSIDE" || d.ir35Status === "OUTSIDE" || d.ir35Status === "EITHER" ? d.ir35Status : null,
    umbrella: yesNo(j.usesUmbrella),
    umbrellaProvider: j.umbrellaProvider ?? "",
    locations: j.workLocations,
    otherPlaces: j.otherPlaces ?? [],
    londonAreas: j.londonAreas,
    locationsConfirmed: j.workLocationsConfirmed,
    remoteUk: yesNo(j.remoteUk),
    clearance: d.securityClearance === "YES" ? "yes" : d.securityClearance === "NO" ? "no" : null,
    patterns: j.workPatterns,
    hybridDays: j.hybridDays ? String(j.hybridDays) : "",
    travel: j.occasionalTravel ?? null,
  };
}

/** The whole stored record with the answers applied. Towns and the London borough text are edited on the website only. */
export function toJoinProfile(a: Answers, stored: JoinProfile): JoinProfile {
  const london = a.locations.includes("LONDON");
  return {
    ...stored,
    targetDayRatePence: Math.round(Number(a.targetRate) * 100),
    minDayRatePence: Math.round(Number(a.minRate) * 100),
    usesUmbrella: bool(a.umbrella),
    umbrellaProvider: a.umbrella === "yes" ? a.umbrellaProvider.trim() : null,
    workLocations: a.locations,
    londonAreas: london ? a.londonAreas : [],
    londonOther: london ? stored.londonOther : null,
    workLocationsConfirmed: a.locationsConfirmed,
    remoteUk: bool(a.remoteUk),
    workPatterns: a.patterns,
    hybridDays: a.patterns.includes("HYBRID") && a.hybridDays ? Number(a.hybridDays) : null,
    // The generated type drops the null that "not answered" is sent as.
    occasionalTravel: a.travel as JoinProfile["occasionalTravel"],
  };
}

export function toDetails(a: Answers, stored: ProfileDetails): ProfileDetails {
  return { ...stored, ir35Status: a.ir35, securityClearance: a.clearance === "yes" ? "YES" : "NO" };
}
