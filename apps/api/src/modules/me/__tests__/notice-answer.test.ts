import { describe, expect, it } from "vitest";
import { NOTICE_PERIODS } from "@loop/domain";
import { JoinNoticePeriodSchema } from "@loop/contracts";
import { NoticeDateProblem, resolveNotice, storedPeriod, type IncomingNotice, type NoticeAnswer } from "../notice-answer.js";

const NOW = new Date("2026-12-16T12:00:00Z");

const NONE: NoticeAnswer = { noticePeriod: null, noticeGiven: null, earliestStartDate: null, noticePeriodText: null };
const CURRENT: NoticeAnswer = { noticePeriod: "FOUR_WEEKS", noticeGiven: false, earliestStartDate: null, noticePeriodText: "4 weeks" };
const LEGACY: NoticeAnswer = { noticePeriod: "FOUR_WEEKS", noticeGiven: null, earliestStartDate: "2026-12-14", noticePeriodText: "4 weeks" };
const incoming = (a: Partial<IncomingNotice>, from: NoticeAnswer): IncomingNotice => ({
  noticePeriod: from.noticePeriod,
  noticeGiven: from.noticeGiven,
  earliestStartDate: from.earliestStartDate,
  noticePeriodText: from.noticePeriodText,
  ...a,
});

it("keeps the contract's options in step with the domain's", () => {
  expect(JoinNoticePeriodSchema.options).toEqual([...NOTICE_PERIODS]);
});

describe("storedPeriod", () => {
  it("prefers the structured value", () => expect(storedPeriod({ noticePeriod: "ONE_MONTH", noticePeriodText: "4 weeks" })).toBe("ONE_MONTH"));
  it("reads older text only where it is exact", () => {
    expect(storedPeriod({ noticePeriod: null, noticePeriodText: "4 weeks" })).toBe("FOUR_WEEKS");
    expect(storedPeriod({ noticePeriod: null, noticePeriodText: "4-8 weeks" })).toBeNull();
    expect(storedPeriod({ noticePeriod: null, noticePeriodText: null })).toBeNull();
  });
  it("ignores a value that is not an option", () => expect(storedPeriod({ noticePeriod: "FORTNIGHT", noticePeriodText: null })).toBeNull());
});

describe("a current client", () => {
  it("choosing a period writes the older text from it", () => {
    const r = resolveNotice(incoming({ noticePeriod: "ONE_MONTH", noticeGiven: false }, NONE), NONE, NOW);
    expect(r).toEqual({ noticePeriod: "ONE_MONTH", noticePeriodText: "1 month", noticeGiven: false, earliestStartDate: null });
  });

  it("not handed in discards any date, because the date is calculated", () => {
    const r = resolveNotice(incoming({ noticeGiven: false, earliestStartDate: "2027-01-13" }, CURRENT), CURRENT, NOW);
    expect(r.earliestStartDate).toBeNull();
    expect(r.noticePeriod).toBe("FOUR_WEEKS");
  });

  it("handed in keeps the contractor's own fixed date", () => {
    const r = resolveNotice(incoming({ noticeGiven: true, earliestStartDate: "2027-01-13" }, CURRENT), CURRENT, NOW);
    expect(r).toMatchObject({ noticeGiven: true, earliestStartDate: "2027-01-13", noticePeriod: "FOUR_WEEKS" });
  });

  it("changing only the handed-in answer keeps the period", () => {
    const fixed: NoticeAnswer = { ...CURRENT, noticeGiven: true, earliestStartDate: "2027-01-13" };
    const r = resolveNotice(incoming({ noticeGiven: false }, fixed), fixed, NOW);
    expect(r).toMatchObject({ noticePeriod: "FOUR_WEEKS", noticeGiven: false, earliestStartDate: null });
  });

  it("switching away from permanent clears everything", () => {
    const r = resolveNotice({ noticePeriod: null, noticeGiven: null, earliestStartDate: null, noticePeriodText: null }, CURRENT, NOW);
    expect(r).toEqual(NONE);
  });

  describe("a new fixed date", () => {
    it("must not be in the past", () => {
      expect(() => resolveNotice(incoming({ noticeGiven: true, earliestStartDate: "2026-12-15" }, CURRENT), CURRENT, NOW)).toThrow(NoticeDateProblem);
    });
    it("may be today", () => {
      expect(resolveNotice(incoming({ noticeGiven: true, earliestStartDate: "2026-12-16" }, CURRENT), CURRENT, NOW).earliestStartDate).toBe("2026-12-16");
    });
    it("uses the London date at the day's edge", () => {
      // 23:30 UTC on 16 June is already 17 June in London.
      const late = new Date("2026-06-16T23:30:00Z");
      expect(() => resolveNotice(incoming({ noticeGiven: true, earliestStartDate: "2026-06-16" }, CURRENT), CURRENT, late)).toThrow(NoticeDateProblem);
      expect(resolveNotice(incoming({ noticeGiven: true, earliestStartDate: "2026-06-17" }, CURRENT), CURRENT, late).earliestStartDate).toBe("2026-06-17");
    });
    it("must be within three years", () => {
      expect(() => resolveNotice(incoming({ noticeGiven: true, earliestStartDate: "2030-01-01" }, CURRENT), CURRENT, NOW)).toThrow(NoticeDateProblem);
    });
    it("an earlier fixed date that has passed is accepted unchanged, so a save elsewhere does not fail", () => {
      const passed: NoticeAnswer = { ...CURRENT, noticeGiven: true, earliestStartDate: "2026-12-01" };
      expect(resolveNotice(incoming({}, passed), passed, NOW)).toEqual(passed);
    });
  });
});

describe("an older client that knows only the text", () => {
  it("setting text we can read becomes the structured answer, and the handed-in answer is unanswered", () => {
    const r = resolveNotice(incoming({ noticePeriodText: "1 month", earliestStartDate: "2027-01-20" }, CURRENT), CURRENT, NOW);
    expect(r).toEqual({ noticePeriod: "ONE_MONTH", noticePeriodText: "1 month", noticeGiven: null, earliestStartDate: "2027-01-20" });
  });

  it("text we cannot read is kept as typed with no period, so the contractor is asked", () => {
    const r = resolveNotice(incoming({ noticePeriodText: "4 to 8 weeks", earliestStartDate: "2027-01-20" }, CURRENT), CURRENT, NOW);
    expect(r).toEqual({ noticePeriod: null, noticePeriodText: "4 to 8 weeks", noticeGiven: null, earliestStartDate: "2027-01-20" });
  });

  it("an older client saying the contractor is no longer permanent clears everything", () => {
    const r = resolveNotice(incoming({ noticePeriodText: null, earliestStartDate: null }, CURRENT), CURRENT, NOW);
    expect(r).toEqual(NONE);
  });

  it("does not check the date, as it never did", () => {
    expect(resolveNotice(incoming({ noticePeriodText: "4 weeks", earliestStartDate: "2020-01-01" }, NONE), NONE, NOW).earliestStartDate).toBe("2020-01-01");
  });
});

describe("a save that does not touch the notice answer", () => {
  it("leaves a stored answer as it is", () => {
    const fixed: NoticeAnswer = { ...CURRENT, noticeGiven: true, earliestStartDate: "2027-01-13" };
    expect(resolveNotice(incoming({}, fixed), fixed, NOW)).toEqual(fixed);
  });

  it("an older record is kept for the contractor to confirm, and does not start to roll", () => {
    expect(resolveNotice(incoming({}, LEGACY), LEGACY, NOW)).toEqual(LEGACY);
  });

  it("a record with unreadable text stays without a period", () => {
    const odd: NoticeAnswer = { noticePeriod: null, noticeGiven: null, earliestStartDate: null, noticePeriodText: "TBC" };
    expect(resolveNotice(incoming({}, odd), odd, NOW)).toEqual(odd);
  });
});
