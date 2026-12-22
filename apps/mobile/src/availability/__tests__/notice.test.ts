import { describe, expect, it } from "vitest";
import { noticePatch, savedNotice } from "@loop/ui/notice-options";
import { noticeLine, periodOf, type Notice } from "../notice";

const notice = (over: Partial<Notice>): Notice => ({ noticePeriod: "FOUR_WEEKS", noticePeriodText: "4 weeks", earliestStart: { date: "2027-01-13", state: "ROLLING" }, ...over });

describe("noticeLine", () => {
  it("shows the period and the date in force", () => {
    expect(noticeLine(notice({}))).toBe("4 weeks · earliest start 13 January 2027");
  });
  it("tells four weeks from one month", () => {
    expect(periodOf(notice({ noticePeriod: "ONE_MONTH" }))).toBe("1 month");
    expect(periodOf(notice({ noticePeriod: "FOUR_WEEKS" }))).toBe("4 weeks");
  });
  it("shows a fixed date, even once it has passed, as the date they gave", () => {
    expect(noticeLine(notice({ earliestStart: { date: "2026-12-01", state: "FIXED_PASSED" } }))).toBe("4 weeks · earliest start 1 December 2026");
  });
  it("does not show a saved but unconfirmed date as the date in force", () => {
    expect(noticeLine(notice({ earliestStart: { date: "2026-12-14", state: "NEEDS_CONFIRMATION" } }))).toBe("4 weeks · start date to be confirmed");
  });
  it("falls back to an older record's own text, then to not provided", () => {
    expect(periodOf(notice({ noticePeriod: null, noticePeriodText: "4-8 weeks" }))).toBe("4-8 weeks");
    expect(periodOf(notice({ noticePeriod: null, noticePeriodText: null }))).toBe("Not provided");
    expect(noticeLine(notice({ noticePeriod: null, noticePeriodText: null, earliestStart: undefined }))).toBe("Not provided · start date to be confirmed");
  });
});

describe("the form uses the same rules as the website", () => {
  it("starts from what is saved, without carrying a calculated date", () => {
    expect(savedNotice({ noticePeriod: "FOUR_WEEKS", noticeGiven: false, earliestStartDate: "2027-01-13" })).toEqual({ period: "FOUR_WEEKS", given: false, date: "" });
  });
  it("sends no date while notice has not been handed in, and the contractor's own once it has", () => {
    expect(noticePatch(true, { period: "FOUR_WEEKS", given: false, date: "2027-01-13" }).earliestStartDate).toBeNull();
    expect(noticePatch(true, { period: "FOUR_WEEKS", given: true, date: "2027-01-13" }).earliestStartDate).toBe("2027-01-13");
  });
  it("never sends the older text for a permanent employee, and clears it for anyone else", () => {
    expect(noticePatch(true, { period: "FOUR_WEEKS", given: false, date: "" })).not.toHaveProperty("noticePeriodText");
    expect(noticePatch(false, { period: "FOUR_WEEKS", given: false, date: "" })).toMatchObject({ noticePeriod: null, noticeGiven: null, earliestStartDate: null, noticePeriodText: null });
  });
});
