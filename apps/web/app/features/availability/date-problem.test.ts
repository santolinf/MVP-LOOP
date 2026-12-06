import { describe, expect, it } from "vitest";
import { dateProblem } from "./date-problem";

const NOW = new Date("2026-11-20T12:00:00Z");

describe("dateProblem (CF03)", () => {
  it.each([
    ["available-soon", "2026-11-19", "", "Choose today or a future date for the date you are available from."],
    ["available-soon", "2026-11-20", "", null],
    ["available-soon", "2026-12-04", "", null],
    ["available-soon", "2031-01-01", "", "Choose the date you are available from within the next three years."],
    ["in-contract", "", "2026-11-01", null], // an ended contract is accepted; it derives grey
    ["in-contract", "", "2031-01-01", "Choose your expected contract end date within the next three years."],
    ["available-now", "2020-01-01", "", null],
    ["permanent", "", "", null],
  ] as const)("%s from=%s end=%s", (situation, from, end, expected) => {
    expect(dateProblem(situation, from, end, NOW)).toBe(expected);
  });
});
