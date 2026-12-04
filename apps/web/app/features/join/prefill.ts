import type { ExtractedField } from "@loop/contracts";
import { cleanRole, selectPreferredRoles, selectSkills } from "@loop/domain";
import type { ProfileDraft } from "./join-draft";

/**
 * Values for one key in the order the extraction returned them. That order is meaningful: previous roles are most
 * recent first and skills are in importance order, so confidence is not used to re-sort them.
 */
const valuesOf = (fields: ExtractedField[], key: ExtractedField["key"]) =>
  fields.filter((f) => f.key === key && f.suggestedValue.trim()).map((f) => f.suggestedValue.trim());

/**
 * Pre-populates the Profile review from AI suggestions (A5). Only fields the contractor has left empty are filled, so
 * nothing they typed or confirmed is ever replaced, and the location is never marked confirmed.
 * Returns the same object when nothing changed.
 */
export function applyExtraction(draft: ProfileDraft, fields: ExtractedField[]): ProfileDraft {
  const next: ProfileDraft = { ...draft, preferredRoles: [...draft.preferredRoles] };

  if (!next.fullName.trim()) next.fullName = valuesOf(fields, "fullName")[0] ?? "";
  if (!next.title.trim()) next.title = cleanRole(valuesOf(fields, "currentRole")[0] ?? "");

  // Previous job titles suggest preferred roles: recent first, no near-duplicates of the title or each other.
  const added = selectPreferredRoles({ title: next.title, existing: next.preferredRoles, candidates: valuesOf(fields, "previousRole") });
  for (const role of added) {
    const slot = next.preferredRoles.findIndex((r) => !r.trim());
    if (slot >= 0) next.preferredRoles[slot] = role;
  }

  if (!next.skills.trim()) next.skills = selectSkills(valuesOf(fields, "skill")).join(", ");

  if (!next.location.trim() && !next.locationConfirmed) next.location = valuesOf(fields, "location")[0] ?? "";

  const changed =
    next.fullName !== draft.fullName ||
    next.title !== draft.title ||
    next.skills !== draft.skills ||
    next.location !== draft.location ||
    next.preferredRoles.some((r, i) => r !== draft.preferredRoles[i]);
  return changed ? next : draft;
}
