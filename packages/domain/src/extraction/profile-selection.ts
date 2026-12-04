/**
 * Choosing which AI suggestions pre-fill the profile review (QA report 2026-12-03, A5). Pure functions: the web app
 * calls them; the rules live here so they are tested once (CLAUDE.md rule 1). They only choose among values the
 * extraction already verified against the CV text; they never invent a value.
 */

import { MAX_PREFERRED_ROLES } from "../profile/join-profile.js";

export const MAX_PROFILE_SKILLS = 20;

const ROLE_ABBREVIATIONS: Record<string, string> = { sr: "senior", snr: "senior", jr: "junior", jnr: "junior", mgr: "manager" };
const ROLE_FILLER = new Set(["and", "the", "of"]);

/**
 * A word-order and abbreviation insensitive key, so "Senior Data Engineer", "Sr. Data Engineer" and "Data Engineer
 * (Senior)" collapse to one role, as do "Lead Data Engineer" and "Data Engineer Lead". Seniority is kept in the key:
 * "Data Engineer" and "Senior Data Engineer" stay different roles.
 */
export function roleKey(role: string): string {
  return cleanRole(role)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, " ")
    .split(" ")
    .filter(Boolean)
    .map((w) => ROLE_ABBREVIATIONS[w] ?? w)
    .filter((w) => !ROLE_FILLER.has(w))
    .sort()
    .join(" ");
}

export const sameRole = (a: string, b: string): boolean => roleKey(a) !== "" && roleKey(a) === roleKey(b);

/**
 * Employment-type words: how someone is engaged, not what they do. They are never part of a job title.
 * Titles that merely contain one ("Contract Manager", "Interim CFO") are left alone: only a tag in brackets, or after a
 * separator at the end, is removed.
 */
const ENGAGEMENT =
  "(?:contract(?:or|ing)?|permanent|perm|interim|freelance|temp(?:orary)?|fixed[- ]?term(?:[- ]contract)?|ftc|full[- ]?time|part[- ]?time|self[- ]?employed|(?:inside|outside)[- ]?ir35|ir35|day[- ]?rate|consultancy)";
const ENGAGEMENT_LIST = String.raw`${ENGAGEMENT}(?:\s*(?:,|/|&|-|\+|and)\s*${ENGAGEMENT})*`;
const BRACKETED = new RegExp(String.raw`\s*[(\[]\s*${ENGAGEMENT_LIST}\s*[)\]]`, "gi");
const AFTER_SEPARATOR = new RegExp(String.raw`\s*[-–—,|/:]\s*${ENGAGEMENT_LIST}\s*$`, "i");

/**
 * Removes employment-type tags the CV attaches to a job title: "Lead Data Architect (Contract)", "Data Engineer [Perm]",
 * "Developer - Fixed Term", "Architect, Outside IR35", "Analyst (Contract, Outside IR35)".
 */
export function cleanRole(role: string): string {
  return role
    .replace(BRACKETED, " ")
    .replace(AFTER_SEPARATOR, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Preferred roles to add: candidates are in the order the extraction gave them (most recent role first), so recency is
 * kept. Skips anything equal to the title, to a role already held, or to one already chosen, and stops at the limit.
 */
export function selectPreferredRoles(input: { title: string; existing: readonly string[]; candidates: readonly string[]; max?: number }): string[] {
  const max = input.max ?? MAX_PREFERRED_ROLES;
  const held = input.existing.map((r) => r.trim()).filter(Boolean);
  const taken = [input.title, ...held];
  const picked: string[] = [];
  for (const raw of input.candidates) {
    if (held.length + picked.length >= max) break;
    const role = cleanRole(raw);
    if (!role || taken.some((t) => sameRole(t, role))) continue;
    taken.push(role);
    picked.push(role);
  }
  return picked;
}

/** The skill separator in the profile is a comma, so commas inside a value are removed. */
const cleanSkill = (s: string) => s.replace(/,/g, " ").replace(/\s+/g, " ").trim();

/**
 * Skills in the order the extraction gave them (importance order), de-duplicated case-insensitively and capped, so a
 * long list never buries the skills the CV puts first.
 */
export function selectSkills(candidates: readonly string[], max: number = MAX_PROFILE_SKILLS): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of candidates) {
    const skill = cleanSkill(raw);
    const key = skill.toLowerCase();
    if (!skill || seen.has(key)) continue;
    seen.add(key);
    out.push(skill);
    if (out.length >= max) break;
  }
  return out;
}
