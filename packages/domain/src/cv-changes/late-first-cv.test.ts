import { describe, expect, it } from "vitest";
import { diffLateFirstCv } from "./index.js";

const f = (id: string, key: string, value: string) => ({ id, key, value });

describe("diffLateFirstCv (issue #41)", () => {
  it("offers a different title and the skills not already typed, and removes nothing", () => {
    const typed = [f("t", "headline", "Data engineer"), f("s1", "skill", "SQL"), f("s2", "skill", "Cobol")];
    const cv = [f("a", "currentRole", "Lead Data Engineer (Contract)"), f("b", "skill", "sql"), f("c", "skill", "Spark"), f("d", "location", "Leeds")];
    expect(diffLateFirstCv(typed, cv).map((c) => [c.key, c.kind, c.previous?.value ?? null, c.proposed?.value])).toEqual([
      ["headline", "CHANGED", "Data engineer", "Lead Data Engineer"],
      ["skill", "ADDED", null, "Spark"],
    ]);
  });

  it("offers nothing when the CV agrees", () => {
    expect(diffLateFirstCv([f("t", "headline", "Tester"), f("s", "skill", "SQL")], [f("a", "currentRole", "Tester"), f("b", "skill", "SQL")])).toEqual([]);
  });
});
