import { describe, expect, it } from "vitest";
import { CV_READ_GRACE_MS, contractorStatus, cvReading, cvStanding, type CvReading, type CvState } from "./index.js";

const at = new Date("2026-12-27T10:00:00Z");
const later = new Date(at.getTime() + CV_READ_GRACE_MS + 1);

describe("cvReading", () => {
  it.each([
    ["not started", null, at, "PENDING"],
    ["still reading", { status: "PENDING", error: null }, at, "PENDING"],
    ["lost job", null, later, "AI_FAILED"],
    ["read", { status: "READY", error: null }, at, "READ"],
    ["scanned picture", { status: "COULD_NOT_READ", error: "NO_TEXT" }, at, "UNREADABLE"],
    ["password protected", { status: "COULD_NOT_READ", error: "ENCRYPTED" }, at, "UNREADABLE"],
    ["AI down", { status: "COULD_NOT_READ", error: "AI_UNAVAILABLE" }, at, "AI_FAILED"],
    ["AI slow", { status: "COULD_NOT_READ", error: "TIMED_OUT" }, at, "AI_FAILED"],
    ["AI found nothing", { status: "COULD_NOT_READ", error: "NO_FIELDS" }, at, "AI_FAILED"],
    ["our retries used up", { status: "COULD_NOT_READ", error: "RETRIES_EXHAUSTED" }, at, "AI_FAILED"],
  ] as const)("%s", (_name, run, now, expected) => {
    expect(cvReading(run, at, now)).toBe(expected);
  });
});

describe("cvStanding", () => {
  it.each<[CvReading[], CvState, string | null]>([
    [[], "NONE", null],
    [["PENDING"], "PROCESSING", null],
    [["UNREADABLE"], "UNREADABLE", "UNREADABLE"],
    [["AI_FAILED"], "ACCEPTED", "AI_FAILED"],
    [["READ"], "ACCEPTED", null],
    [["UNREADABLE", "READ"], "ACCEPTED", "UNREADABLE"],
    [["PENDING", "READ"], "ACCEPTED", null],
    [["PENDING", "UNREADABLE"], "PROCESSING", null],
  ])("%j", (readings, state, problem) => {
    expect(cvStanding(readings)).toEqual({ state, problem });
  });
});

describe("contractorStatus", () => {
  it.each<[boolean, CvState, string]>([
    [true, "NONE", "LIVE"],
    [false, "NONE", "CV_NEEDED"],
    [false, "PROCESSING", "PROCESSING"],
    [false, "UNREADABLE", "ACTION_NEEDED"],
    [false, "ACCEPTED", "ACTION_NEEDED"],
  ])("live=%s cv=%s", (live, cv, expected) => {
    expect(contractorStatus(live, cv)).toBe(expected);
  });

  it.each<[CvState, string]>([
    ["NONE", "CV_NEEDED"],
    ["PROCESSING", "PROCESSING"],
    ["UNREADABLE", "ACTION_NEEDED"],
    ["ACCEPTED", "PROCESSING"],
  ])("with activation queued, cv=%s is %s", (cv, expected) => {
    expect(contractorStatus(false, cv, true)).toBe(expected);
  });
});
