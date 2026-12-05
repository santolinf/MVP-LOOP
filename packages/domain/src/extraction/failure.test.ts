import { describe, expect, it } from "vitest";
import { describeFailure, isStalePending } from "./failure.js";

describe("describeFailure", () => {
  it.each([
    ["TIMED_OUT", "TIMED_OUT", true],
    ["AI_UNAVAILABLE", "AI_UNAVAILABLE", true],
    ["RETRIES_EXHAUSTED", "AI_UNAVAILABLE", true],
    ["NO_FIELDS", "NO_FIELDS", true],
    ["ENCRYPTED", "UNREADABLE", false],
    ["CORRUPT", "UNREADABLE", false],
    ["NO_TEXT", "UNREADABLE", false],
    ["TOO_LARGE", "UNREADABLE", false],
    ["TIMEOUT", "UNREADABLE", false],
    [null, "AI_UNAVAILABLE", true],
    ["SOMETHING_NEW", "AI_UNAVAILABLE", true],
  ])("%s -> %s (retryable %s)", (code, reason, retryable) => {
    expect(describeFailure(code)).toEqual({ reason, retryable });
  });
});

describe("isStalePending", () => {
  const start = new Date("2026-12-05T10:00:00Z");
  it.each([
    [60_000, false],
    [90_000, false],
    [119_000, false],
    [121_000, true],
  ])("after %i ms with a 90 s deadline and 30 s grace", (elapsed, stale) => {
    expect(isStalePending(start, new Date(start.getTime() + elapsed), 90_000)).toBe(stale);
  });
});
