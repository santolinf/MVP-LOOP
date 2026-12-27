import { describe, expect, it } from "vitest";
import { cvOutcome, statusCard, webPathFor, type StatusFacts } from "../contractor-status";

const facts = (over: Partial<StatusFacts>): StatusFacts => ({ status: "ACTION_NEEDED", cv: { state: "ACCEPTED", problem: null }, nextStep: "REVIEW", goLiveRequested: false, ...over });

describe("statusCard", () => {
  it.each([
    ["no CV", facts({ status: "CV_NEEDED", cv: { state: "NONE" } }), "CV needed", { screen: "/cv" }],
    ["reading", facts({ status: "PROCESSING", cv: { state: "PROCESSING" } }), "Processing", null],
    ["unreadable", facts({ cv: { state: "UNREADABLE", problem: "UNREADABLE" } }), "Action needed", { screen: "/cv" }],
    ["unfinished step", facts({ nextStep: "PREFERENCES" }), "Action needed", { webPath: "/join/preferences" }],
  ])("%s", (_name, input, label, action) => {
    const card = statusCard(input);
    expect(card?.label).toBe(label);
    if (action) expect(card?.action).toMatchObject(action);
    else expect(card?.action).toBeNull();
  });

  it("says nothing to someone live, unless their latest CV could not be read", () => {
    expect(statusCard(facts({ status: "LIVE" }))).toBeNull();
    expect(statusCard(facts({ status: "LIVE", cv: { state: "ACCEPTED", problem: "AI_FAILED" } }))).toMatchObject({ label: null, action: null });
  });

  it("points an unknown or missing step at the review page", () => {
    expect(webPathFor(null, null)).toBe("/join/review");
    expect(webPathFor("PROFILE", "u1")).toBe("/join/profile?upload=u1");
  });
});

describe("cvOutcome", () => {
  it.each([
    [{ status: "PENDING" as const }, false, 0, "Reading your CV…"],
    [{ status: "COULD_NOT_READ" as const, reason: "UNREADABLE" }, false, 0, "We couldn’t read this file"],
    [{ status: "COULD_NOT_READ" as const, reason: "AI_UNAVAILABLE" }, false, 0, "Your CV is saved"],
    [{ status: "READY" as const }, true, 2, "We’ve read your CV"],
  ])("%o", (reading, accepted, suggestions, title) => expect(cvOutcome(reading, accepted, suggestions).title).toBe(title));
});
