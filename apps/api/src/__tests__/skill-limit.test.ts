import { describe, expect, it } from "vitest";
import { ManualProfileSchema } from "@loop/contracts";
import { MAX_PROFILE_SKILLS } from "@loop/domain";

// contracts depends only on zod, so it carries its own literal for the skill limit. This keeps the two in step
// (Phase 4A.3: a limit raised in one place only would reject a saved profile the AI had pre-filled).
describe("profile skill limit", () => {
  const skills = (n: number) => Array.from({ length: n }, (_, i) => `Skill ${i + 1}`);

  it("the stored-profile schema accepts exactly the domain limit and rejects one more", () => {
    expect(ManualProfileSchema.safeParse({ headline: "Lead Engineer", skills: skills(MAX_PROFILE_SKILLS) }).success).toBe(true);
    expect(ManualProfileSchema.safeParse({ headline: "Lead Engineer", skills: skills(MAX_PROFILE_SKILLS + 1) }).success).toBe(false);
  });

  it("is well above the 20 that used to truncate pre-filled skills silently", () => {
    expect(MAX_PROFILE_SKILLS).toBeGreaterThan(20);
    expect(ManualProfileSchema.safeParse({ headline: null, skills: skills(32) }).success).toBe(true);
  });
});
