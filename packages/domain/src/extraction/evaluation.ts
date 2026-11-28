// Phase 4A evaluation: scores extracted fields against hand-labelled expectations and suggests a confidence threshold.
// Pure: no I/O. Values are compared after normaliseForMatch (case, whitespace, quote and dash variants).
import { normaliseForMatch, type ExtractionFieldKey } from "./index.js";

/** Fields where a CV holds many values; the rest hold one. Mirrors the field list in ADR 0014. */
export const MULTI_VALUED_KEYS: readonly ExtractionFieldKey[] = ["skill", "previousRole"];

/** What a person says the CV contains: a string for single-valued keys, a list for multi-valued ones. */
export type ExpectedFields = Partial<Record<ExtractionFieldKey, string | string[]>>;

export interface PredictedField {
  key: ExtractionFieldKey;
  value: string;
  confidence: number;
}

export interface Counts {
  tp: number;
  fp: number;
  fn: number;
}

export interface Rates extends Counts {
  precision: number | null;
  recall: number | null;
  f1: number | null;
}

const isMulti = (k: ExtractionFieldKey) => (MULTI_VALUED_KEYS as readonly string[]).includes(k);
const toList = (v: string | string[] | undefined): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

/** Expected values per key, normalised and de-duplicated. */
function expectedSets(expected: ExpectedFields): Map<ExtractionFieldKey, Set<string>> {
  const out = new Map<ExtractionFieldKey, Set<string>>();
  for (const [k, v] of Object.entries(expected) as [ExtractionFieldKey, string | string[] | undefined][]) {
    const set = new Set(toList(v).map(normaliseForMatch).filter(Boolean));
    if (set.size > 0) out.set(k, set);
  }
  return out;
}

/** Predicted values per key at or above `threshold`. A single-valued key keeps only its most confident value. */
function predictedSets(fields: PredictedField[], threshold: number): Map<ExtractionFieldKey, Set<string>> {
  const out = new Map<ExtractionFieldKey, Set<string>>();
  const kept = fields.filter((f) => f.confidence >= threshold && normaliseForMatch(f.value)).sort((a, b) => b.confidence - a.confidence);
  for (const f of kept) {
    const set = out.get(f.key) ?? new Set<string>();
    if (isMulti(f.key) || set.size === 0) set.add(normaliseForMatch(f.value));
    out.set(f.key, set);
  }
  return out;
}

/** True/false positives and false negatives per key for one CV. */
export function scoreCv(predicted: PredictedField[], expected: ExpectedFields, threshold = 0): Map<ExtractionFieldKey, Counts> {
  const exp = expectedSets(expected);
  const pred = predictedSets(predicted, threshold);
  const out = new Map<ExtractionFieldKey, Counts>();
  for (const key of new Set([...exp.keys(), ...pred.keys()])) {
    const e = exp.get(key) ?? new Set<string>();
    const p = pred.get(key) ?? new Set<string>();
    const tp = [...p].filter((v) => e.has(v)).length;
    out.set(key, { tp, fp: p.size - tp, fn: e.size - tp });
  }
  return out;
}

export function rates({ tp, fp, fn }: Counts): Rates {
  const precision = tp + fp > 0 ? tp / (tp + fp) : null;
  const recall = tp + fn > 0 ? tp / (tp + fn) : null;
  const f1 = precision !== null && recall !== null && precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : null;
  return { tp, fp, fn, precision, recall, f1 };
}

export interface EvaluationCase {
  predicted: PredictedField[];
  expected: ExpectedFields;
}

/** Totals per key and overall (micro-averaged) across every CV, at one confidence threshold. */
export function evaluate(cases: EvaluationCase[], threshold = 0): { overall: Rates; byKey: Map<ExtractionFieldKey, Rates> } {
  const totals = new Map<ExtractionFieldKey, Counts>();
  for (const c of cases) {
    for (const [key, n] of scoreCv(c.predicted, c.expected, threshold)) {
      const t = totals.get(key) ?? { tp: 0, fp: 0, fn: 0 };
      totals.set(key, { tp: t.tp + n.tp, fp: t.fp + n.fp, fn: t.fn + n.fn });
    }
  }
  const sum = [...totals.values()].reduce((a, n) => ({ tp: a.tp + n.tp, fp: a.fp + n.fp, fn: a.fn + n.fn }), { tp: 0, fp: 0, fn: 0 });
  return { overall: rates(sum), byKey: new Map([...totals].map(([k, n]) => [k, rates(n)])) };
}

export interface ThresholdRow extends Rates {
  threshold: number;
}

export const DEFAULT_THRESHOLDS = [0, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9] as const;

/** Overall rates at each threshold, to show the precision/recall trade-off. */
export function sweepThresholds(cases: EvaluationCase[], thresholds: readonly number[] = DEFAULT_THRESHOLDS): ThresholdRow[] {
  return thresholds.map((threshold) => ({ threshold, ...evaluate(cases, threshold).overall }));
}

/**
 * The lowest threshold whose precision meets the target (keeps the most recall). Null when none does or there is no
 * data, in which case the target is unreachable and the model or prompt needs work, not the threshold.
 */
export function recommendThreshold(rows: ThresholdRow[], targetPrecision: number): number | null {
  const ok = rows.filter((r) => r.precision !== null && r.precision >= targetPrecision).sort((a, b) => a.threshold - b.threshold);
  return ok[0]?.threshold ?? null;
}
