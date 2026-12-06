# Evaluating CV field extraction

The evaluation harness (Phase 4A.0 / 4A.2) runs a folder of CVs through the same text parsing and LLM provider as the
app, compares the fields the app would keep with labels you write by hand, and reports precision and recall per field. It
also shows how the result changes with `EXTRACTION_MIN_CONFIDENCE` and suggests a value. Use it to agree the accuracy
target and to re-check whenever the model, the prompt or the field list changes.

Real CVs stay on your machine: keep them in `requirements/CVs/` (git-ignored). Nothing is uploaded except to the
provider you configured (`local_llm` or Vertex).

## 1. Choose the provider

Set `LLM_PROVIDER` in `.env` (`local_llm`, see [local-llm.md](local-llm.md), or `vertex`). `mock` is refused because it
extracts nothing. For `local_llm`, one CV takes 1-3 minutes on CPU, so start with a few.

## 2. Label the CVs

For each `Name.docx` (or `.pdf`, `.doc`) write `Name.expected.json` beside it, listing what the CV really says:

```json
{
  "fullName": "Morgan Testcase",
  "currentRole": "Senior Platform Engineer",
  "previousRole": ["Platform Engineer", "DevOps Engineer"],
  "skill": ["Kubernetes", "Terraform", "Go"],
  "location": "Leeds"
}
```

- Keys are the extraction field keys (`fullName`, `currentRole`, `previousRole`, `skill`, `location`, `roleDates`,
  `yearsExperience`, `summary`, `clearance`). Leave out a key the CV does not state.
- `skill` and `previousRole` are lists; the others are one string. Values are compared ignoring case and spacing, so write
  them as the CV words them (an abbreviation the CV never states will not match).
- To save typing, let the model draft the labels, then correct them by hand:

```powershell
pnpm --filter @loop/api eval:extraction --init
```

`--init` writes `Name.expected.json` only where none exists, marked `_note: DRAFT`. **Review every line before trusting
the scores**: a label copied from the model makes the model look perfect.

## 3. Score

```powershell
pnpm --filter @loop/api eval:extraction                 # folder defaults to requirements/CVs
pnpm --filter @loop/api eval:extraction --details       # also list which fields were wrong or missed per CV
pnpm --filter @loop/api eval:extraction path\to\folder --target 0.9 --out report.json
```

The output has per-field and overall precision (P), recall (R) and F1, then a sweep over confidence thresholds and the
lowest threshold that reaches the precision target (default 0.9). `--out` writes metrics only (no CV names, text or
values), so it can be shared or committed.

## Reading the result

- Precision is "of what we filled in, how much was right"; recall is "of what the CV states, how much did we find". For a
  review form the contractor corrects, precision matters more: a wrong pre-fill is worse than a blank.
- If no threshold reaches the target, the model or prompt needs work; the threshold cannot fix it. Try another model,
  tighten the prompt in `vertex-gemini.provider.ts`, or accept a lower target.
- Aim for 30-50 varied CVs (PDF and Word, different layouts and seniority) before settling a target. A handful only shows
  the pipeline works.
- Re-run on the real provider (Gemini) before relying on any number: a small local model scores very differently, and even
  with temperature 0 two runs can differ slightly.

## What the profile review does with the result

The extraction returns previous roles most recent first and skills in importance order. The join Profile review keeps that
order (it does not re-sort by confidence), collapses near-duplicate roles, and caps skills at 60 (a payload guard, not a quality cut) and preferred roles at 3
(`profile-selection.ts`). When labelling a CV, list `previousRole` and `skill` in that same order so the eval reflects
what a contractor would see.

Scoring logic lives in `packages/domain/src/extraction/evaluation.ts` (unit-tested); the runner is
`apps/api/src/scripts/eval-extraction.ts`.
