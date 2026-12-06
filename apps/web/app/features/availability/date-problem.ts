import { normaliseSituation } from "@loop/domain";

type Situation = "in-contract" | "available-soon" | "available-now" | "permanent";

/**
 * Explains a date the server would reject (QA CF03), using the domain rule rather than a copy of it.
 * Returns null when the dates are acceptable, so the form can show a specific message before saving.
 */
export function dateProblem(situation: Situation, availableFrom: string, contractEndDate: string, now = new Date()): string | null {
  if (situation === "permanent") return null;
  const { issues } = normaliseSituation(
    situation === "in-contract"
      ? { employment: "CONTRACTING", availableFrom: null, contractEndDate: contractEndDate || null }
      : { employment: "BETWEEN_CONTRACTS", availableFrom: situation === "available-soon" ? availableFrom || null : null, contractEndDate: null },
    now,
  );
  const issue = issues[0];
  if (!issue) return null;
  const subject = issue.field === "availableFrom" ? "the date you are available from" : "your expected contract end date";
  return issue.message.includes("past") ? `Choose today or a future date for ${subject}.` : `Choose ${subject} within the next three years.`;
}
