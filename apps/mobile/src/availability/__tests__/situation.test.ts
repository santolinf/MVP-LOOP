import { describe, expect, it } from "vitest";
import { formatDay, fromIsoDay, toIsoDay } from "../dates";
import { formProblem, situationOf, stillTheSame, toRequest, type FormValues, stillGreyNotice } from "../situation";

const NOW = new Date("2026-12-10T12:00:00Z");
const me = (employment: "CONTRACTING" | "PERMANENT" | "BETWEEN_CONTRACTS" | null, availableFrom: string | null = null, contractEndDate: string | null = null) => ({
  employment,
  availableFrom,
  contractEndDate,
});

describe("stillTheSame", () => {
  it.each([
    ["nothing declared yet", me(null), null],
    ["contract still running", me("CONTRACTING", null, "2027-01-07"), { employment: "CONTRACTING", availableFrom: null, contractEndDate: "2027-01-07" }],
    ["contract ending today", me("CONTRACTING", null, "2026-12-10"), { employment: "CONTRACTING", availableFrom: null, contractEndDate: "2026-12-10" }],
    ["end date passed", me("CONTRACTING", null, "2026-12-09"), null],
    ["contracting with no end date", me("CONTRACTING"), null],
    ["available from a future date", me("BETWEEN_CONTRACTS", "2027-02-01"), { employment: "BETWEEN_CONTRACTS", availableFrom: "2027-02-01", contractEndDate: null }],
    ["start date already passed", me("BETWEEN_CONTRACTS", "2026-12-01"), { employment: "BETWEEN_CONTRACTS", availableFrom: null, contractEndDate: null }],
    ["permanent", me("PERMANENT"), { employment: "PERMANENT", availableFrom: null, contractEndDate: null }],
  ])("%s", (_name, facts, expected) => {
    expect(stillTheSame(facts, NOW)).toEqual(expected);
  });
});

const values = (over: Partial<FormValues>): FormValues => ({
  situation: "available-now",
  availableFrom: null,
  contractEndDate: null,
  notice: { period: "", given: null, date: "" },
  savedStartDate: null,
  ...over,
});

describe("update form", () => {
  it.each([
    [values({}), null],
    [values({ situation: "in-contract" }), "Choose your expected contract end date."],
    [values({ situation: "in-contract", contractEndDate: "2026-01-01" }), null],
    [values({ situation: "in-contract", contractEndDate: "2031-01-01" }), "Choose your expected contract end date within the next three years."],
    [values({ situation: "available-soon" }), "Choose the date you are available from."],
    [values({ situation: "available-soon", availableFrom: "2026-12-09" }), "Choose today or a future date for the date you are available from."],
    [values({ situation: "permanent" }), "Choose your notice period."],
    [values({ situation: "permanent", notice: { period: "FOUR_WEEKS", given: null, date: "" } }), "Tell us whether you have handed in your notice."],
    [values({ situation: "permanent", notice: { period: "FOUR_WEEKS", given: false, date: "" } }), null],
    [values({ situation: "permanent", notice: { period: "FOUR_WEEKS", given: true, date: "" } }), "Enter your earliest possible start date."],
    [values({ situation: "permanent", notice: { period: "FOUR_WEEKS", given: true, date: "2027-01-04" } }), null],
    [values({ situation: "permanent", notice: { period: "FOUR_WEEKS", given: true, date: "2026-12-01" } }), "Your earliest possible start date cannot be in the past."],
    [values({ situation: "permanent", notice: { period: "FOUR_WEEKS", given: true, date: "2026-12-01" }, savedStartDate: "2026-12-01" }), null],
  ])("checks %o", (input, expected) => {
    expect(formProblem(input, NOW)).toBe(expected);
  });

  it("drops dates that do not apply to the chosen situation", () => {
    expect(toRequest(values({ availableFrom: "2027-01-01", contractEndDate: "2027-02-01" }))).toEqual({
      employment: "BETWEEN_CONTRACTS",
      availableFrom: null,
      contractEndDate: null,
    });
  });

  it("opens on the situation already on record", () => {
    expect(situationOf(me("BETWEEN_CONTRACTS"))).toBe("available-now");
    expect(situationOf(me("BETWEEN_CONTRACTS", "2027-01-01"))).toBe("available-soon");
  });
});

describe("dates", () => {
  it("keeps the same calendar day through the picker", () => {
    expect(toIsoDay(fromIsoDay("2027-03-28"))).toBe("2027-03-28");
    expect(formatDay("2027-01-07")).toBe("07/01/2027");
  });
});

describe("stillGreyNotice", () => {
  it("does not claim someone is up to date while the server still says grey", () => {
    expect(stillGreyNotice("GREY")?.message).toContain("Please update your availability");
  });

  it.each(["LIME", "ORANGE", "RED", "BLUE"] as const)("leaves the usual message for %s", (colour) => {
    expect(stillGreyNotice(colour)).toBeNull();
  });
});
