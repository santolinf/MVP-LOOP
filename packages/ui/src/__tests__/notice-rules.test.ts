import { describe, expect, it } from "vitest";
import { noticePatch, noticeProblem, savedNotice, type NoticeValue } from "../notice-options";

const TODAY = "2026-12-16";
const value = (over: Partial<NoticeValue> = {}): NoticeValue => ({ period: "FOUR_WEEKS", given: false, date: "", ...over });

describe("savedNotice", () => {
  it("starts empty for someone who has never answered", () => {
    expect(savedNotice(null)).toEqual({ period: "", given: null, date: "" });
  });
  it("does not carry a calculated date into the form", () => {
    expect(savedNotice({ noticePeriod: "FOUR_WEEKS", noticeGiven: false, earliestStartDate: "2027-01-13" })).toEqual({ period: "FOUR_WEEKS", given: false, date: "" });
  });
  it("keeps a fixed date, and an older saved date that has not been confirmed", () => {
    expect(savedNotice({ noticePeriod: "FOUR_WEEKS", noticeGiven: true, earliestStartDate: "2027-01-13" }).date).toBe("2027-01-13");
    expect(savedNotice({ noticePeriod: "FOUR_WEEKS", noticeGiven: null, earliestStartDate: "2026-12-14" })).toEqual({ period: "FOUR_WEEKS", given: null, date: "2026-12-14" });
  });
});

describe("noticeProblem", () => {
  it("needs a period, then an answer to handed-in, then a date if it was", () => {
    expect(noticeProblem(value({ period: "" }), null, TODAY)).toBe("Choose your notice period.");
    expect(noticeProblem(value({ given: null }), null, TODAY)).toBe("Tell us whether you have handed in your notice.");
    expect(noticeProblem(value({ given: true }), null, TODAY)).toBe("Enter your earliest possible start date.");
  });
  it("is satisfied by not having handed in notice, with no date", () => {
    expect(noticeProblem(value({ given: false }), null, TODAY)).toBeNull();
  });
  it("accepts a date that is today or later", () => {
    expect(noticeProblem(value({ given: true, date: "2026-12-16" }), null, TODAY)).toBeNull();
    expect(noticeProblem(value({ given: true, date: "2027-01-13" }), null, TODAY)).toBeNull();
  });
  it("refuses a new date in the past, but not one already saved", () => {
    expect(noticeProblem(value({ given: true, date: "2026-12-01" }), null, TODAY)).toMatch(/past/);
    expect(noticeProblem(value({ given: true, date: "2026-12-01" }), { earliestStartDate: "2026-12-01" }, TODAY)).toBeNull();
  });
});

describe("noticePatch", () => {
  it("not handed in sends the period and no date, so the server calculates it", () => {
    expect(noticePatch(true, value({ given: false, date: "2027-01-13" }))).toEqual({ noticePeriod: "FOUR_WEEKS", noticeGiven: false, earliestStartDate: null });
  });
  it("handed in sends the contractor's own date", () => {
    expect(noticePatch(true, value({ given: true, date: "2027-01-13" }))).toEqual({ noticePeriod: "FOUR_WEEKS", noticeGiven: true, earliestStartDate: "2027-01-13" });
  });
  it("never sends the older free text for a permanent employee, so the server does not take it for an older app", () => {
    expect(noticePatch(true, value())).not.toHaveProperty("noticePeriodText");
  });
  it("clears everything for anyone who is not permanent", () => {
    expect(noticePatch(false, value({ given: true, date: "2027-01-13" }))).toEqual({ noticePeriod: null, noticeGiven: null, earliestStartDate: null, noticePeriodText: null });
  });
});
