import { describe, expect, it } from "vitest";
import { preferenceProblems, type PreferenceAnswers } from "./index.js";

const READY: PreferenceAnswers = {
  targetRate: "600",
  minRate: "500",
  ir35: "OUTSIDE",
  umbrella: "no",
  umbrellaProvider: "",
  locations: ["LONDON"],
  otherPlaces: [],
  locationsConfirmed: true,
  remoteUk: "no",
  clearance: "no",
  patterns: ["HYBRID"],
  hybridDays: "2",
};

describe("preferenceProblems", () => {
  it("accepts a complete set of answers", () => {
    expect(preferenceProblems(READY)).toEqual([]);
  });

  it("accepts towns alone as the locations", () => {
    expect(preferenceProblems({ ...READY, locations: [], otherPlaces: ["Reading"] })).toEqual([]);
  });

  it.each([
    [{ targetRate: " " }, "Enter your target day rate."],
    [{ targetRate: "0" }, "Your target day rate must be greater than zero."],
    [{ minRate: "" }, "Enter your minimum acceptable day rate."],
    [{ minRate: "-1" }, "Your minimum day rate must be greater than zero."],
    [{ minRate: "700" }, "Your minimum day rate can't be higher than your target day rate."],
    [{ ir35: null }, "Choose your IR35 preference."],
    [{ umbrella: null }, "Tell us whether you currently use an umbrella company."],
    [{ umbrella: "yes" as const }, "Enter your umbrella company name."],
    [{ locations: [] }, "Select at least one work location or enter a town/city for Hybrid or On-site work."],
    [{ locations: [], patterns: ["REMOTE"] }, "Select at least one work location or enter a town or city."],
    [{ locationsConfirmed: false }, "Confirm the locations you would consider working."],
    [{ clearance: null }, "Tell us whether you hold security clearance."],
    [{ patterns: [] }, "Select at least one work pattern."],
    [{ hybridDays: "" }, "Choose the maximum on-site days per week you would accept for hybrid work."],
    [{ remoteUk: "yes" as const }, "You said you'd consider fully remote contracts anywhere in the UK, so select Remote as a work pattern too (or change that answer)."],
  ])("reports %o", (over, expected) => {
    expect(preferenceProblems({ ...READY, ...over })).toEqual([expected]);
  });

  it("asks for a typed town to be chosen or cleared", () => {
    expect(preferenceProblems({ ...READY, pendingPlace: "Readin" })[0]).toContain("You typed “Readin”");
  });
});
