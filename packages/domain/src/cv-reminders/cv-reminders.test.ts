import { describe, expect, it } from "vitest";
import { canSendCvReminderAt, dueCvReminder, isCvCallDue } from "./index.js";

const at = (s: string) => new Date(s); // December: London is UTC.
const deferred = at("2026-12-01T10:00:00Z");

describe("CV reminders", () => {
  it.each([
    ["before the hour", "2026-12-01T10:59:00Z", 0, null, null],
    ["after one hour", "2026-12-01T11:00:00Z", 0, null, 1],
    ["day 1", "2026-12-02T10:00:00Z", 1, "2026-12-01T11:00:00Z", 2],
    ["day 7, the last", "2026-12-08T10:00:00Z", 7, "2026-12-07T10:00:00Z", 8],
    ["nothing after the last", "2026-12-09T10:00:00Z", 8, "2026-12-08T10:00:00Z", null],
    ["missed ones are not sent as a burst", "2026-12-04T12:00:00Z", 1, "2026-12-01T11:00:00Z", 4],
    ["not twice on one day", "2026-12-02T10:00:00Z", 1, "2026-12-02T08:00:00Z", null],
    ["too long ago", "2026-12-20T10:00:00Z", 0, null, null],
  ])("%s", (_name, now, lastStep, last, expected) => {
    expect(dueCvReminder({ deferredAt: deferred, lastStep, lastSentAt: last ? at(last) : null, now: at(now) })).toBe(expected);
  });

  it.each([
    ["2026-07-01T06:59:00Z", false],
    ["2026-07-01T07:00:00Z", true],
    ["2026-07-01T18:59:00Z", true],
    ["2026-07-01T19:00:00Z", false],
  ])("sends 08:00 to 20:00 London, including summer time: %s", (now, ok) => expect(canSendCvReminderAt(at(now))).toBe(ok));

  it("calls after the seventh day", () => {
    expect(isCvCallDue(deferred, at("2026-12-08T23:00:00Z"))).toBe(false);
    expect(isCvCallDue(deferred, at("2026-12-09T00:30:00Z"))).toBe(true);
  });
});
