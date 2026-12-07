import { describe, expect, it } from "vitest";
import { AvailabilityColourSchema } from "@loop/contracts";
import { AVAILABILITY_META } from "../availability-meta.js";

describe("AVAILABILITY_META", () => {
  it("has a label and an icon for every colour the API can return", () => {
    for (const colour of AvailabilityColourSchema.options) {
      const m = AVAILABILITY_META[colour];
      expect(m.label.length).toBeGreaterThan(0);
      expect(m.icon.length).toBeGreaterThan(0);
    }
    expect(Object.keys(AVAILABILITY_META).sort()).toEqual([...AvailabilityColourSchema.options].sort());
  });
  it("keeps the public labels from ADR 0010", () => {
    expect(Object.fromEntries(Object.entries(AVAILABILITY_META).map(([k, v]) => [k, v.label]))).toEqual({
      LIME: "Available Now",
      ORANGE: "Available Soon",
      RED: "In Contract",
      BLUE: "Permanently Employed",
      GREY: "Unconfirmed",
    });
  });
  it("uses a distinct icon per colour so colour is never the only signal", () => {
    const icons = Object.values(AVAILABILITY_META).map((m) => m.icon);
    expect(new Set(icons).size).toBe(icons.length);
  });
});
