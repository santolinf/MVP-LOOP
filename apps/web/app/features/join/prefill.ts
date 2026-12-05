import type { ExtractedField } from "@loop/contracts";
import { cleanRole, selectPreferredRoles, selectSkills } from "@loop/domain";
import type { ProfileDraft } from "./join-draft";

/**
 * Values for one key in the order the extraction returned them. That order is meaningful: previous roles are most
 * recent first and skills are in importance order, so confidence is not used to re-sort them.
 */
const valuesOf = (fields: ExtractedField[], key: ExtractedField["key"]) =>
  fields.filter((f) => f.key === key && f.suggestedValue.trim()).map((f) => f.suggestedValue.trim());

/** The profile fields the AI may fill. A field the contractor has touched is never filled, even if they left it empty. */
export type ProfileField = "fullName" | "title" | "skills" | "location" | "role0" | "role1" | "role2";

/** Which fields differ between two states of the form: those the contractor has just edited, typed into or cleared. */
export function touchedFields(before: ProfileDraft, after: ProfileDraft): ProfileField[] {
  const out: ProfileField[] = [];
  if (before.fullName !== after.fullName) out.push("fullName");
  if (before.title !== after.title) out.push("title");
  if (before.skills !== after.skills) out.push("skills");
  if (before.location !== after.location) out.push("location");
  (["role0", "role1", "role2"] as const).forEach((f, i) => {
    if (before.preferredRoles[i] !== after.preferredRoles[i]) out.push(f);
  });
  return out;
}

/**
 * Pre-populates the Profile review from AI suggestions (A5). Only fields that are still empty AND that the contractor
 * has never touched are filled, so nothing they typed, confirmed or deliberately cleared is ever replaced, and the
 * location is never marked confirmed. Returns the same object when nothing changed.
 */
export function applyExtraction(draft: ProfileDraft, fields: ExtractedField[], touched: ReadonlySet<ProfileField> = new Set()): ProfileDraft {
  const next: ProfileDraft = { ...draft, preferredRoles: [...draft.preferredRoles] };
  const open = (field: ProfileField, current: string) => !current.trim() && !touched.has(field);

  if (open("fullName", next.fullName)) next.fullName = valuesOf(fields, "fullName")[0] ?? "";
  if (open("title", next.title)) next.title = cleanRole(valuesOf(fields, "currentRole")[0] ?? "");

  // Previous job titles suggest preferred roles: recent first, no near-duplicates of the title or each other. Slots the
  // contractor cleared stay empty, so only untouched empty slots are candidates.
  const slots = ([0, 1, 2] as const).filter((i) => open(`role${i}` as ProfileField, next.preferredRoles[i]));
  const held = next.preferredRoles.filter((r) => r.trim()).length;
  const added = selectPreferredRoles({
    title: next.title,
    existing: next.preferredRoles,
    candidates: valuesOf(fields, "previousRole"),
    max: held + slots.length,
  });
  added.forEach((role, n) => {
    const slot = slots[n];
    if (slot !== undefined) next.preferredRoles[slot] = role;
  });

  if (open("skills", next.skills)) next.skills = selectSkills(valuesOf(fields, "skill")).join(", ");

  if (open("location", next.location) && !next.locationConfirmed) next.location = valuesOf(fields, "location")[0] ?? "";

  const changed =
    next.fullName !== draft.fullName ||
    next.title !== draft.title ||
    next.skills !== draft.skills ||
    next.location !== draft.location ||
    next.preferredRoles.some((r, i) => r !== draft.preferredRoles[i]);
  return changed ? next : draft;
}
