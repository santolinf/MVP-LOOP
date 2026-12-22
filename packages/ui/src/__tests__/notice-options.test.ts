import { describe, expect, it } from "vitest";
import { EarliestStartStateSchema, JoinNoticePeriodSchema } from "@loop/contracts";
import { NOTICE_PERIOD_OPTIONS, describeEarliestStart, formatNoticeDate } from "../notice-options";

describe("notice options", () => {
  it("match the contract, in the same order, so the server accepts every choice", () => {
    expect(NOTICE_PERIOD_OPTIONS.map(([value]) => value)).toEqual(JoinNoticePeriodSchema.options);
  });
  it("keeps four weeks and one month apart", () => {
    const labels = Object.fromEntries(NOTICE_PERIOD_OPTIONS);
    expect(labels.FOUR_WEEKS).toBe("4 weeks");
    expect(labels.ONE_MONTH).toBe("1 month");
  });
});

describe("describeEarliestStart", () => {
  it("has wording for every state the server can return", () => {
    for (const state of EarliestStartStateSchema.options) {
      expect(describeEarliestStart({ date: "2027-01-13", state }).note.length).toBeGreaterThan(0);
      expect(describeEarliestStart({ date: null, state }, "contractor").note.length).toBeGreaterThan(0);
    }
  });
  it("asks the contractor to act only when something is wrong", () => {
    const needs = (state: "ROLLING" | "FIXED" | "FIXED_PASSED" | "NEEDS_CONFIRMATION") => describeEarliestStart({ date: "2027-01-13", state }).needsAttention;
    expect([needs("ROLLING"), needs("FIXED"), needs("FIXED_PASSED"), needs("NEEDS_CONFIRMATION")]).toEqual([false, false, true, true]);
  });
  it("shows an unconfirmed date as a saved date, never as one in force", () => {
    expect(describeEarliestStart({ date: "2027-01-13", state: "NEEDS_CONFIRMATION" }).note).toContain("date you saved");
    expect(describeEarliestStart({ date: null, state: "NEEDS_CONFIRMATION" }).note).not.toContain("saved");
  });
  it("speaks about the contractor in Admin", () => {
    expect(describeEarliestStart({ date: "2027-01-13", state: "ROLLING" }, "contractor").note).toContain("their");
  });
  it("formats a date the way the website does", () => {
    expect(formatNoticeDate("2027-01-13")).toBe("13 January 2027");
    expect(formatNoticeDate(null)).toBeNull();
  });
});
