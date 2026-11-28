import { describe, expect, it } from "vitest";
import { evaluate, rates, recommendThreshold, scoreCv, sweepThresholds, type PredictedField } from "./evaluation.js";

const p = (key: PredictedField["key"], value: string, confidence = 0.9): PredictedField => ({ key, value, confidence });

describe("scoreCv", () => {
  it("counts matches after normalising case, spacing and quotes", () => {
    const out = scoreCv([p("currentRole", "Senior  Platform ENGINEER"), p("skill", "Go"), p("skill", "AWS")], {
      currentRole: "senior platform engineer",
      skill: ["go", "Kubernetes"],
    });
    expect(out.get("currentRole")).toEqual({ tp: 1, fp: 0, fn: 0 });
    expect(out.get("skill")).toEqual({ tp: 1, fp: 1, fn: 1 });
  });

  it("scores a single-valued key on its most confident value only", () => {
    const out = scoreCv([p("location", "Leeds", 0.6), p("location", "York", 0.9)], { location: "York" });
    expect(out.get("location")).toEqual({ tp: 1, fp: 0, fn: 0 });
  });

  it("counts a predicted key the label omits as a false positive, and a missing one as a false negative", () => {
    const out = scoreCv([p("fullName", "A B")], { location: "Leeds" });
    expect(out.get("fullName")).toEqual({ tp: 0, fp: 1, fn: 0 });
    expect(out.get("location")).toEqual({ tp: 0, fp: 0, fn: 1 });
  });

  it("ignores predictions under the threshold", () => {
    expect(scoreCv([p("skill", "Go", 0.4)], { skill: ["Go"] }, 0.5).get("skill")).toEqual({ tp: 0, fp: 0, fn: 1 });
  });
});

describe("rates", () => {
  it.each([
    [{ tp: 3, fp: 1, fn: 1 }, 0.75, 0.75],
    [{ tp: 0, fp: 0, fn: 0 }, null, null],
    [{ tp: 0, fp: 2, fn: 0 }, 0, null],
  ])("%j", (c, precision, recall) => {
    const r = rates(c);
    expect(r.precision).toBe(precision);
    expect(r.recall).toBe(recall);
  });
});

describe("evaluate, sweep and recommendation", () => {
  const cases = [
    { predicted: [p("skill", "Go", 0.95), p("skill", "Rust", 0.4)], expected: { skill: ["Go"] } },
    { predicted: [p("skill", "Java", 0.8), p("skill", "Cobol", 0.55)], expected: { skill: ["Java", "SQL"] } },
  ];

  it("micro-averages across CVs", () => {
    const { overall, byKey } = evaluate(cases, 0);
    expect(overall).toMatchObject({ tp: 2, fp: 2, fn: 1 });
    expect(byKey.get("skill")?.precision).toBe(0.5);
  });

  it("shows precision rising and recall falling as the threshold rises", () => {
    const rows = sweepThresholds(cases, [0, 0.5, 0.9]);
    expect(rows.map((r) => r.precision)).toEqual([0.5, 0.6666666666666666, 1]);
    expect(rows.map((r) => r.recall)).toEqual([2 / 3, 2 / 3, 1 / 3]);
  });

  it("recommends the lowest threshold that meets the precision target, or null", () => {
    const rows = sweepThresholds(cases, [0, 0.5, 0.9]);
    expect(recommendThreshold(rows, 0.9)).toBe(0.9);
    expect(recommendThreshold(rows, 0.6)).toBe(0.5);
    expect(recommendThreshold(sweepThresholds([], [0.5]), 0.9)).toBeNull();
  });
});
