import type { ExtractedField } from "@loop/contracts";
import type { ProfileDraft } from "./join-draft";

const MAX_PREFERRED_ROLES = 3;
const norm = (s: string) => s.trim().toLowerCase();

/** Highest confidence first; a stable sort keeps CV order for ties. */
const byConfidence = (a: ExtractedField, b: ExtractedField) => b.confidence - a.confidence;

const valuesOf = (fields: ExtractedField[], key: ExtractedField["key"]) =>
  fields
    .filter((f) => f.key === key && f.suggestedValue.trim())
    .sort(byConfidence)
    .map((f) => f.suggestedValue.trim());

/**
 * Pre-populates the Profile review from AI suggestions (A5). Only fields the contractor has left empty are filled, so
 * nothing they typed or confirmed is ever replaced, and the location is never marked confirmed.
 * Returns the same object when nothing changed.
 */
export function applyExtraction(draft: ProfileDraft, fields: ExtractedField[]): ProfileDraft {
  const next: ProfileDraft = { ...draft, preferredRoles: [...draft.preferredRoles] };

  if (!next.fullName.trim()) next.fullName = valuesOf(fields, "fullName")[0] ?? "";
  if (!next.title.trim()) next.title = valuesOf(fields, "currentRole")[0] ?? "";

  // Previous job titles suggest preferred roles; skip repeats of the title or of a role already chosen.
  const taken = new Set([norm(next.title), ...next.preferredRoles.map(norm)].filter(Boolean));
  for (const role of valuesOf(fields, "previousRole")) {
    const slot = next.preferredRoles.findIndex((r) => !r.trim());
    if (slot < 0 || next.preferredRoles.filter((r) => r.trim()).length >= MAX_PREFERRED_ROLES) break;
    if (taken.has(norm(role))) continue;
    taken.add(norm(role));
    next.preferredRoles[slot] = role;
  }

  if (!next.skills.trim()) {
    const seen = new Set<string>();
    const skills = valuesOf(fields, "skill")
      .map((s) => s.replace(/,/g, " ").replace(/\s+/g, " ").trim())
      .filter((s) => s && !seen.has(norm(s)) && seen.add(norm(s)));
    next.skills = skills.join(", ");
  }

  if (!next.location.trim() && !next.locationConfirmed) next.location = valuesOf(fields, "location")[0] ?? "";

  const changed =
    next.fullName !== draft.fullName ||
    next.title !== draft.title ||
    next.skills !== draft.skills ||
    next.location !== draft.location ||
    next.preferredRoles.some((r, i) => r !== draft.preferredRoles[i]);
  return changed ? next : draft;
}
