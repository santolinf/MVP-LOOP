import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { LlmOutputSchema } from "@loop/contracts";
import {
  EXTRACTION_FIELD_KEYS,
  evaluate,
  normaliseCvText,
  recommendThreshold,
  sweepThresholds,
  verifyExtraction,
  type EvaluationCase,
  type ExpectedFields,
  type ExtractionFieldKey,
  type PredictedField,
  type Rates,
} from "@loop/domain";
import { loadEnv } from "../config/index.js";
import { buildRealLlmProvider } from "../modules/extraction/llm/build-llm-provider.js";
import { parseDocument } from "../modules/extraction/text/parse-document.js";

/**
 * Phase 4A evaluation harness. Runs every CV in a folder through the same text parsing and LLM provider the app uses
 * (LLM_PROVIDER from .env), compares the verified fields with hand-labelled answers, and suggests a confidence threshold.
 *
 *   pnpm --filter @loop/api eval:extraction [dir] [--init] [--details] [--target 0.9] [--out report.json]
 *
 * Labels live next to each CV as `<cv name>.expected.json` (see docs/local-development/extraction-evaluation.md).
 * Real CVs stay on this machine: nothing is written outside `dir` except an optional metrics-only --out report.
 */

const CV_EXT = new Set([".pdf", ".docx", ".doc"]);
const MAX_PAGES = 30;

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const valueFlags = new Set(["--target", "--out"]);
// pnpm runs scripts from apps/api; INIT_CWD is where the command was typed, so relative paths mean what the user expects.
const dir = resolve(process.env.INIT_CWD ?? process.cwd(), args.find((a, i) => !a.startsWith("--") && !valueFlags.has(args[i - 1] ?? "")) ?? "requirements/CVs");
const target = Number(option("target") ?? 0.9);
const pct = (n: number | null) => (n === null ? "  n/a" : `${(n * 100).toFixed(0).padStart(4)}%`);
const row = (label: string, r: Rates) => `${label.padEnd(16)} tp ${String(r.tp).padStart(3)}  fp ${String(r.fp).padStart(3)}  fn ${String(r.fn).padStart(3)}  P ${pct(r.precision)}  R ${pct(r.recall)}  F1 ${pct(r.f1)}`;

/** Draft labels from what the model found, for a person to correct. Single-valued keys keep the most confident value. */
function draftLabels(predicted: PredictedField[]): ExpectedFields & { _note: string } {
  const out: Record<string, string | string[]> = {};
  for (const f of [...predicted].sort((a, b) => b.confidence - a.confidence)) {
    const multi = f.key === "skill" || f.key === "previousRole";
    if (multi) out[f.key] = [...((out[f.key] as string[] | undefined) ?? []), f.value];
    else if (!(f.key in out)) out[f.key] = f.value;
  }
  return { _note: "DRAFT from the model. Correct it so it lists what the CV really says, then delete this line.", ...out };
}

function readLabels(path: string): ExpectedFields {
  const raw = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  const out: ExpectedFields = {};
  for (const key of EXTRACTION_FIELD_KEYS) {
    const v = raw[key];
    if (typeof v === "string" || (Array.isArray(v) && v.every((x) => typeof x === "string"))) out[key] = v as string | string[];
  }
  return out;
}

async function main() {
  const env = loadEnv();
  const llm = buildRealLlmProvider(env);
  if (!llm) {
    console.error("LLM_PROVIDER is mock, which extracts nothing. Set LLM_PROVIDER=local_llm or vertex in .env first.");
    process.exit(1);
  }
  if (!existsSync(dir)) {
    console.error(`Folder not found: ${dir}`);
    process.exit(1);
  }
  const files = readdirSync(dir).filter((f) => CV_EXT.has(extname(f).toLowerCase())).sort();
  console.log(`Provider ${env.LLM_PROVIDER}, ${files.length} CV(s) in ${dir}, precision target ${target}\n`);

  const cases: EvaluationCase[] = [];
  const perCv: { cv: string; ms: number; fields: number; dropped: number; labelled: boolean; error?: string }[] = [];
  let unlabelled = 0;

  for (const [i, file] of files.entries()) {
    const id = `cv${i + 1}`;
    const base = join(dir, basename(file, extname(file)));
    const labelPath = `${base}.expected.json`;
    const started = Date.now();
    try {
      const parsed = await parseDocument(readFileSync(join(dir, file)), extname(file).slice(1), { maxPages: MAX_PAGES });
      if (!parsed.ok) throw new Error(`could not read (${parsed.reason})`);
      const text = normaliseCvText(parsed.text).slice(0, env.EXTRACTION_MAX_TEXT_CHARS);
      const out = LlmOutputSchema.safeParse(await llm.extractFields(text));
      // Floor of 0 so the threshold sweep sees every evidenced field; the evidence rule (A4) still applies.
      const verified = verifyExtraction(out.success ? out.data.fields : [], text, 0);
      const predicted: PredictedField[] = verified.fields.map((f) => ({ key: f.key as ExtractionFieldKey, value: f.value, confidence: f.confidence }));
      const ms = Date.now() - started;

      const labelled = existsSync(labelPath);
      if (labelled) cases.push({ predicted, expected: readLabels(labelPath) });
      else {
        unlabelled++;
        if (flag("init")) writeFileSync(labelPath, `${JSON.stringify(draftLabels(predicted), null, 2)}\n`);
      }
      perCv.push({ cv: id, ms, fields: predicted.length, dropped: verified.dropped, labelled });
      console.log(`${id}  ${(ms / 1000).toFixed(0).padStart(4)}s  ${String(predicted.length).padStart(3)} fields  ${labelled ? "labelled" : flag("init") ? "draft label written" : "NO LABEL (skipped from scores)"}  ${file}`);
      // Skill completeness at a glance (counts only): did the list stop short of what the labels say the CV evidences?
      const skillCount = predicted.filter((f) => f.key === "skill").length;
      const expectedSkills = labelled ? [readLabels(labelPath).skill ?? []].flat().length : null;
      const drops = Object.entries(verified.droppedByReason).map(([k, n]) => `${k} ${n}`).join(", ");
      console.log(`      skills returned ${skillCount}${expectedSkills === null ? "" : `, labelled ${expectedSkills}`}${drops ? `; dropped: ${drops}` : ""}`);
      if (flag("details") && labelled) {
        const last = cases[cases.length - 1];
        if (last) for (const [k, r] of evaluate([last], 0).byKey) if (r.fp || r.fn) console.log(`      ${k}: ${r.fp} wrong or extra, ${r.fn} missed`);
      }
    } catch (err) {
      perCv.push({ cv: id, ms: Date.now() - started, fields: 0, dropped: 0, labelled: false, error: err instanceof Error ? err.message : "failed" });
      console.log(`${id}  FAILED ${err instanceof Error ? err.message : "error"}  ${file}`);
    }
  }

  // Timing evidence for the extraction deadlines (VERTEX_TIMEOUT_MS, EXTRACTION_DEADLINE_MS). Metrics only.
  const times = perCv.filter((c) => !c.error).map((c) => c.ms).sort((a, b) => a - b);
  if (times.length > 0) {
    const at = (q: number) => times[Math.min(times.length - 1, Math.ceil(q * times.length) - 1)] ?? 0;
    console.log(
      `
Timing over ${times.length} CV(s) (text parse + model): p50 ${(at(0.5) / 1000).toFixed(1)}s, p95 ${(at(0.95) / 1000).toFixed(1)}s, max ${((times[times.length - 1] ?? 0) / 1000).toFixed(1)}s. ` +
        `Target 15-30 s; configured Vertex timeout ${env.VERTEX_TIMEOUT_MS / 1000}s, overall deadline ${env.EXTRACTION_DEADLINE_MS / 1000}s.`,
    );
  }

  if (cases.length === 0) {
    console.log(
      flag("init")
        ? "\nDraft labels written. Correct each .expected.json, then run again without --init to score."
        : "\nNo labelled CVs to score. Run with --init to write draft labels, correct them, then run again.",
    );
    return;
  }

  const gate = env.EXTRACTION_MIN_CONFIDENCE;
  const at = evaluate(cases, gate);
  console.log(`\nPer field at the current EXTRACTION_MIN_CONFIDENCE (${gate}), ${cases.length} labelled CV(s):`);
  for (const [k, r] of [...at.byKey].sort(([a], [b]) => a.localeCompare(b))) console.log(`  ${row(k, r)}`);
  console.log(`  ${row("ALL", at.overall)}`);

  const sweep = sweepThresholds(cases);
  console.log("\nConfidence threshold sweep (all fields):");
  for (const r of sweep) console.log(`  ${row(`>= ${r.threshold}`, r)}`);
  const best = recommendThreshold(sweep, target);
  console.log(
    best === null
      ? `\nNo threshold reaches ${target} precision on this set. The model or prompt needs work; the threshold alone cannot fix it.`
      : `\nLowest threshold with precision >= ${target}: ${best}. Set EXTRACTION_MIN_CONFIDENCE=${best} if recall (above) is acceptable.`,
  );
  if (unlabelled > 0) console.log(`${unlabelled} CV(s) had no labels and were not scored.`);

  const out = option("out");
  if (out) {
    // Metrics only: no CV names, text or values.
    const byKey = Object.fromEntries([...at.byKey].map(([k, r]) => [k, r]));
    writeFileSync(out, `${JSON.stringify({ provider: env.LLM_PROVIDER, model: env.LLM_PROVIDER === "vertex" ? env.VERTEX_MODEL : env.LOCAL_LLM_MODEL, threshold: gate, target, overall: at.overall, byKey, sweep, recommended: best, perCv }, null, 2)}\n`);
    console.log(`Report written to ${out}`);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
