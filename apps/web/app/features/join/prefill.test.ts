import { describe, expect, it } from "vitest";
import type { ExtractedField } from "@loop/contracts";
import { EMPTY_PROFILE, type ProfileDraft } from "./join-draft";
import { applyExtraction } from "./prefill";

let n = 0;
const f = (key: ExtractedField["key"], suggestedValue: string, confidence = 0.9): ExtractedField => ({
  id: `f${++n}`,
  key,
  suggestedValue,
  sourceExcerpt: suggestedValue,
  confidence,
  confirmedValue: null,
});
const draft = (over: Partial<ProfileDraft> = {}): ProfileDraft => ({ ...EMPTY_PROFILE, preferredRoles: ["", "", ""], ...over });

describe("applyExtraction", () => {
  it("fills every empty field from the suggestions", () => {
    const out = applyExtraction(draft(), [
      f("fullName", "Morgan Testcase"),
      f("currentRole", "Senior Platform Engineer"),
      f("previousRole", "Platform Engineer"),
      f("previousRole", "DevOps Engineer"),
      f("skill", "Kubernetes"),
      f("skill", "Terraform"),
      f("location", "Leeds"),
    ]);
    expect(out).toMatchObject({
      fullName: "Morgan Testcase",
      title: "Senior Platform Engineer",
      preferredRoles: ["Platform Engineer", "DevOps Engineer", ""],
      skills: "Kubernetes, Terraform",
      location: "Leeds",
      locationConfirmed: false,
    });
  });

  it("never replaces anything the contractor already entered (A5)", () => {
    const typed = draft({ fullName: "Sam Typed", title: "My title", skills: "Go", location: "York", preferredRoles: ["Mine", "", ""] });
    const out = applyExtraction(typed, [f("fullName", "Other Name"), f("currentRole", "Other"), f("skill", "Rust"), f("location", "Leeds")]);
    expect(out).toMatchObject({ fullName: "Sam Typed", title: "My title", skills: "Go", location: "York" });
    expect(out.preferredRoles[0]).toBe("Mine");
  });

  it("does not suggest a location once the contractor has confirmed it", () => {
    expect(applyExtraction(draft({ locationConfirmed: true }), [f("location", "Leeds")]).location).toBe("");
  });

  it("limits preferred roles to three in extraction (recency) order, skipping repeats of the title and each other", () => {
    const out = applyExtraction(draft({ title: "Platform Engineer" }), [
      f("previousRole", "platform engineer", 0.5),
      f("previousRole", "A", 0.6),
      f("previousRole", "a", 0.99),
      f("previousRole", "B", 0.7),
      f("previousRole", "C", 0.8),
      f("previousRole", "D", 0.9),
    ]);
    expect(out.preferredRoles).toEqual(["A", "B", "C"]);
  });

  it("collapses near-duplicate roles and the title's own variants (QA 2026-12-03)", () => {
    const out = applyExtraction(draft(), [
      f("currentRole", "Lead Azure Data Engineer"),
      f("previousRole", "Azure Data Engineer Lead"),
      f("previousRole", "Senior Data Engineer"),
      f("previousRole", "Sr. Data Engineer"),
      f("previousRole", "Lead Data Engineer"),
      f("previousRole", "Data Engineer Lead"),
    ]);
    expect(out.title).toBe("Lead Azure Data Engineer");
    expect(out.preferredRoles).toEqual(["Senior Data Engineer", "Lead Data Engineer", ""]);
  });

  it("keeps skills in extraction order, de-duplicates, strips commas and caps at 20", () => {
    const out = applyExtraction(draft(), [f("skill", "AWS (EC2, S3)", 0.6), f("skill", "Go", 0.95), f("skill", "go", 0.5)]);
    expect(out.skills).toBe("AWS (EC2 S3), Go");
    const many = Array.from({ length: 32 }, (_, i) => f("skill", `Skill${i + 1}`));
    const capped = applyExtraction(draft(), many).skills.split(", ");
    expect(capped).toHaveLength(20);
    expect(capped[0]).toBe("Skill1");
  });

  it("drops the employment type from the title and roles (JohnPaul: Lead Data Architect (Contract))", () => {
    const out = applyExtraction(draft(), [
      f("currentRole", "Lead Data Architect (Contract)"),
      f("previousRole", "Data Architect (Contract)"),
      f("previousRole", "Data Architect (Fixed Term)"),
    ]);
    expect(out.title).toBe("Lead Data Architect");
    expect(out.preferredRoles).toEqual(["Data Architect", "", ""]);
  });

  it("leaves a suggested location unconfirmed", () => {
    const out = applyExtraction(draft(), [f("location", "Bloxwich")]);
    expect(out.location).toBe("Bloxwich");
    expect(out.locationConfirmed).toBe(false);
  });

  it("returns the same object when there is nothing to apply", () => {
    const d = draft();
    expect(applyExtraction(d, [])).toBe(d);
    expect(applyExtraction(d, [f("summary", "x"), f("yearsExperience", "9")])).toBe(d);
  });
});
