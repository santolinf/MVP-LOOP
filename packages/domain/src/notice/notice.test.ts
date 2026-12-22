import { describe, expect, it } from "vitest";
import { NOTICE_PERIODS, addNotice, earliestStart, parseNoticeText, searchEarliestStart, type NoticeFacts, type NoticePeriod } from "./index.js";

describe("addNotice", () => {
  // Richard's example: four weeks on 16 December 2026 gives 13 January 2027, then one day later each day.
  it.each([
    ["2026-12-16", "2027-01-13"],
    ["2026-12-17", "2027-01-14"],
    ["2026-12-18", "2027-01-15"],
  ])("four weeks from %s is %s", (from, to) => expect(addNotice(from, "FOUR_WEEKS")).toBe(to));

  it.each<[NoticePeriod, string]>([
    ["NONE", "2026-12-16"],
    ["ONE_WEEK", "2026-12-23"],
    ["TWO_WEEKS", "2026-12-30"],
    ["FOUR_WEEKS", "2027-01-13"],
    ["ONE_MONTH", "2027-01-16"],
    ["SIX_WEEKS", "2027-01-27"],
    ["EIGHT_WEEKS", "2027-02-10"],
    ["TWO_MONTHS", "2027-02-16"],
    ["THREE_MONTHS", "2027-03-16"],
    ["SIX_MONTHS", "2027-06-16"],
  ])("every option from 16 December 2026: %s", (period, to) => expect(addNotice("2026-12-16", period)).toBe(to));

  it("tells four weeks apart from one calendar month", () => {
    expect(addNotice("2027-02-01", "FOUR_WEEKS")).toBe("2027-03-01");
    expect(addNotice("2027-03-01", "FOUR_WEEKS")).toBe("2027-03-29");
    expect(addNotice("2027-03-01", "ONE_MONTH")).toBe("2027-04-01");
    expect(addNotice("2027-01-01", "FOUR_WEEKS")).not.toBe(addNotice("2027-01-01", "ONE_MONTH"));
  });

  it.each<[string, NoticePeriod, string]>([
    ["2027-01-31", "ONE_MONTH", "2027-02-28"],
    ["2027-01-30", "ONE_MONTH", "2027-02-28"],
    ["2027-08-31", "ONE_MONTH", "2027-09-30"],
    ["2026-12-31", "TWO_MONTHS", "2027-02-28"],
    ["2027-10-31", "THREE_MONTHS", "2028-01-31"],
    ["2026-08-31", "SIX_MONTHS", "2027-02-28"],
  ])("month end: %s plus %s is %s (limited to the last day of the month)", (from, period, expected) =>
    expect(addNotice(from, period)).toBe(expected));

  it("handles leap years", () => {
    expect(addNotice("2028-01-31", "ONE_MONTH")).toBe("2028-02-29");
    expect(addNotice("2027-01-31", "ONE_MONTH")).toBe("2027-02-28");
    expect(addNotice("2028-02-29", "ONE_WEEK")).toBe("2028-03-07");
    expect(addNotice("2028-02-01", "FOUR_WEEKS")).toBe("2028-02-29");
    expect(addNotice("2027-02-28", "FOUR_WEEKS")).toBe("2027-03-28");
    expect(addNotice("2028-02-29", "TWO_MONTHS")).toBe("2028-04-29");
    expect(addNotice("2027-08-29", "SIX_MONTHS")).toBe("2028-02-29");
  });

  it("crosses a year end", () => {
    expect(addNotice("2026-12-31", "ONE_WEEK")).toBe("2027-01-07");
    expect(addNotice("2026-12-31", "ONE_MONTH")).toBe("2027-01-31");
  });
});

const rolling = (noticePeriod: NoticePeriod): NoticeFacts => ({ noticePeriod, noticeGiven: false, fixedDate: null });

describe("earliestStart: notice not handed in rolls with the date", () => {
  it("moves on by one day each day", () => {
    const days = ["2026-12-16", "2026-12-17", "2026-12-18"].map((d) => earliestStart(rolling("FOUR_WEEKS"), new Date(`${d}T12:00:00Z`)));
    expect(days).toEqual([
      { date: "2027-01-13", state: "ROLLING" },
      { date: "2027-01-14", state: "ROLLING" },
      { date: "2027-01-15", state: "ROLLING" },
    ]);
  });

  it("uses the London date around midnight in winter (GMT)", () => {
    expect(earliestStart(rolling("ONE_WEEK"), new Date("2026-12-16T23:59:59Z")).date).toBe("2026-12-23");
    expect(earliestStart(rolling("ONE_WEEK"), new Date("2026-12-17T00:00:00Z")).date).toBe("2026-12-24");
  });

  it("uses the London date around midnight in summer (BST is UTC+1)", () => {
    // 23:30 UTC on 16 June is 00:30 on 17 June in London.
    expect(earliestStart(rolling("ONE_WEEK"), new Date("2026-06-16T22:59:59Z")).date).toBe("2026-06-23");
    expect(earliestStart(rolling("ONE_WEEK"), new Date("2026-06-16T23:00:00Z")).date).toBe("2026-06-24");
  });

  it("follows the clocks going forward (28 March 2027) and back (31 October 2027)", () => {
    expect(earliestStart(rolling("ONE_WEEK"), new Date("2027-03-27T23:59:00Z")).date).toBe("2027-04-03");
    expect(earliestStart(rolling("ONE_WEEK"), new Date("2027-03-28T00:30:00Z")).date).toBe("2027-04-04");
    expect(earliestStart(rolling("ONE_WEEK"), new Date("2027-03-28T23:30:00Z")).date).toBe("2027-04-05");
    expect(earliestStart(rolling("ONE_WEEK"), new Date("2027-10-30T22:59:00Z")).date).toBe("2027-11-06");
    expect(earliestStart(rolling("ONE_WEEK"), new Date("2027-10-30T23:00:00Z")).date).toBe("2027-11-07");
    expect(earliestStart(rolling("ONE_WEEK"), new Date("2027-10-31T23:59:00Z")).date).toBe("2027-11-07");
    expect(earliestStart(rolling("ONE_WEEK"), new Date("2027-11-01T00:00:00Z")).date).toBe("2027-11-08");
  });

  it("a weeks-based notice is not shifted by the clock change", () => {
    expect(earliestStart(rolling("FOUR_WEEKS"), new Date("2027-03-10T12:00:00Z")).date).toBe("2027-04-07");
  });

  it("no notice means today", () => {
    expect(earliestStart(rolling("NONE"), new Date("2026-12-16T09:00:00Z"))).toEqual({ date: "2026-12-16", state: "ROLLING" });
  });

  it("ignores any stored fixed date while notice has not been given", () => {
    const facts: NoticeFacts = { noticePeriod: "FOUR_WEEKS", noticeGiven: false, fixedDate: "2027-05-01" };
    expect(earliestStart(facts, new Date("2026-12-16T12:00:00Z")).date).toBe("2027-01-13");
  });

  it("asks when no notice period has been chosen", () => {
    expect(earliestStart({ noticePeriod: null, noticeGiven: false, fixedDate: null }, new Date("2026-12-16T12:00:00Z"))).toEqual({
      date: null,
      state: "NEEDS_CONFIRMATION",
    });
  });

  it("every option produces a date", () => {
    for (const p of NOTICE_PERIODS) expect(earliestStart(rolling(p), new Date("2026-12-16T12:00:00Z")).date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("earliestStart: a fixed date after resignation never rolls", () => {
  const fixed = (fixedDate: string | null): NoticeFacts => ({ noticePeriod: "FOUR_WEEKS", noticeGiven: true, fixedDate });

  it("stays the same on every day, then is marked as passed", () => {
    const on = (day: string) => earliestStart(fixed("2027-01-13"), new Date(`${day}T12:00:00Z`));
    expect(on("2026-12-16")).toEqual({ date: "2027-01-13", state: "FIXED" });
    expect(on("2027-01-12")).toEqual({ date: "2027-01-13", state: "FIXED" });
    expect(on("2027-01-13")).toEqual({ date: "2027-01-13", state: "FIXED" });
    expect(on("2027-01-14")).toEqual({ date: "2027-01-13", state: "FIXED_PASSED" });
    expect(on("2027-06-01")).toEqual({ date: "2027-01-13", state: "FIXED_PASSED" });
  });

  it("passes at London midnight, not UTC midnight", () => {
    expect(earliestStart(fixed("2026-06-16"), new Date("2026-06-16T22:59:00Z")).state).toBe("FIXED");
    expect(earliestStart(fixed("2026-06-16"), new Date("2026-06-16T23:00:00Z")).state).toBe("FIXED_PASSED");
  });

  it("asks when notice was given but there is no date", () => {
    expect(earliestStart(fixed(null), new Date("2026-12-16T12:00:00Z"))).toEqual({ date: null, state: "NEEDS_CONFIRMATION" });
  });
});

describe("earliestStart: records from before notice periods were structured", () => {
  it("keeps the saved date and asks, and never rolls it", () => {
    const facts: NoticeFacts = { noticePeriod: "FOUR_WEEKS", noticeGiven: null, fixedDate: "2026-12-14" };
    for (const day of ["2026-12-16", "2026-12-20"]) {
      expect(earliestStart(facts, new Date(`${day}T12:00:00Z`))).toEqual({ date: "2026-12-14", state: "NEEDS_CONFIRMATION" });
    }
  });

  it("has no date to show when nothing was saved", () => {
    expect(earliestStart({ noticePeriod: null, noticeGiven: null, fixedDate: null }, new Date("2026-12-16T12:00:00Z"))).toEqual({
      date: null,
      state: "NEEDS_CONFIRMATION",
    });
  });
});

describe("parseNoticeText", () => {
  it.each<[string, NoticePeriod]>([
    ["4 weeks", "FOUR_WEEKS"],
    ["4 Weeks", "FOUR_WEEKS"],
    ["  4 weeks.  ", "FOUR_WEEKS"],
    ["4weeks", "FOUR_WEEKS"],
    ["4-weeks", "FOUR_WEEKS"],
    ["four weeks", "FOUR_WEEKS"],
    ["4 wks", "FOUR_WEEKS"],
    ["1 week", "ONE_WEEK"],
    ["a week", "ONE_WEEK"],
    ["2 weeks", "TWO_WEEKS"],
    ["6 weeks", "SIX_WEEKS"],
    ["8 weeks", "EIGHT_WEEKS"],
    ["1 month", "ONE_MONTH"],
    ["one month", "ONE_MONTH"],
    ["a month", "ONE_MONTH"],
    ["2 months", "TWO_MONTHS"],
    ["3 months", "THREE_MONTHS"],
    ["three months", "THREE_MONTHS"],
    ["6 months", "SIX_MONTHS"],
    ["Immediate", "NONE"],
    ["immediately", "NONE"],
    ["None", "NONE"],
    ["no notice", "NONE"],
  ])("reads %j", (text, expected) => expect(parseNoticeText(text)).toBe(expected));

  it("keeps four weeks and one month apart", () => {
    expect(parseNoticeText("4 weeks")).not.toBe(parseNoticeText("1 month"));
  });

  it.each([
    "",
    "  ",
    "4",
    "weeks",
    "0 weeks",
    "4-8 weeks",
    "4 to 8 weeks",
    "4 weeks or 1 month",
    "approx 4 weeks",
    "up to 3 months",
    "1 month (negotiable)",
    "12 weeks",
    "30 days",
    "3 weeks",
    "5 months",
    "1 year",
    "ASAP",
    "TBC",
  ])("does not guess %j", (text) => expect(parseNoticeText(text)).toBeNull());

  it("handles null and undefined", () => {
    expect(parseNoticeText(null)).toBeNull();
    expect(parseNoticeText(undefined)).toBeNull();
  });
});

describe("searchEarliestStart: what future search and matching may rely on", () => {
  const NOW = new Date("2026-12-16T12:00:00Z");
  const facts = (f: Partial<NoticeFacts>): NoticeFacts => ({ noticePeriod: "FOUR_WEEKS", noticeGiven: false, fixedDate: null, ...f });

  it("gives the calculated date while notice has not been handed in", () => {
    expect(searchEarliestStart("PERMANENT", facts({}), NOW)).toBe("2027-01-13");
  });
  it("moves on with the day", () => {
    expect(searchEarliestStart("PERMANENT", facts({}), new Date("2026-12-17T12:00:00Z"))).toBe("2027-01-14");
  });
  it("gives a fixed date that is still ahead, or today", () => {
    expect(searchEarliestStart("PERMANENT", facts({ noticeGiven: true, fixedDate: "2027-02-01" }), NOW)).toBe("2027-02-01");
    expect(searchEarliestStart("PERMANENT", facts({ noticeGiven: true, fixedDate: "2026-12-16" }), NOW)).toBe("2026-12-16");
  });
  it("is unknown once a fixed date has passed", () => {
    expect(searchEarliestStart("PERMANENT", facts({ noticeGiven: true, fixedDate: "2026-12-15" }), NOW)).toBeNull();
  });
  it("is unknown for an answer that has not been confirmed", () => {
    expect(searchEarliestStart("PERMANENT", facts({ noticeGiven: null, fixedDate: "2027-02-01" }), NOW)).toBeNull();
    expect(searchEarliestStart("PERMANENT", facts({ noticePeriod: null }), NOW)).toBeNull();
  });
  it("is unknown for anyone who is not permanent, whatever is stored", () => {
    for (const e of ["CONTRACTING", "BETWEEN_CONTRACTS", null] as const) expect(searchEarliestStart(e, facts({}), NOW)).toBeNull();
  });
});
