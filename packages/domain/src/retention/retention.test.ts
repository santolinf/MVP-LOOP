import { describe, expect, it } from "vitest";
import { noCvDeletionDate, noCvRetention } from "./index.js";

const from = new Date("2026-12-01T10:00:00Z");
const day = (n: number) => new Date(from.getTime() + n * 86_400_000);

describe("accounts without a CV", () => {
  it.each([
    ["new", 1, null, "keep"],
    ["day 26", 26, null, "keep"],
    ["warned on day 27", 27, null, "warn"],
    ["waiting out the warning", 29, 27, "keep"],
    ["day 30, warned three days ago", 30, 27, "erase"],
    ["never deleted without a warning", 90, null, "warn"],
    ["a late warning still gives three days", 41, 40, "keep"],
    ["then deletes", 43, 40, "erase"],
    ["an old warning is given again", 80, 27, "warn"],
  ] as const)("%s", (_name, now, warned, expected) => {
    expect(noCvRetention({ from, warnedAt: warned === null ? null : day(warned), now: day(now) })).toBe(expected);
  });

  it("quotes day 30, or three days after a late warning", () => {
    expect(noCvDeletionDate(from, day(27))).toEqual(day(30));
    expect(noCvDeletionDate(from, day(40))).toEqual(day(43));
  });
});
