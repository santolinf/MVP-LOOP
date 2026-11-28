# Phase 4A.2 — Gemini extraction: execution plan

> Part of [Phase 4A](phase-04a-ai-providers-gemini-jev.md). Design: [ADR 0014](../adr/0014-ai-providers-for-cv-extraction-and-jev.md).
> Follows 4A.1 (real text extraction). Stops for review before 4A.3 (Jev).

## 1. Goal

Add `VertexGeminiProvider` behind the existing `LlmProvider` seam so readable CVs can produce evidenced fields. It is
**off by default** (`LLM_PROVIDER=mock`), so local dev, CI and any environment without a signed-off Vertex project behave
exactly as today.

## 2. Scope decisions (made without waiting for 4A.0)

- **Built, not switched on.** No real Vertex call is made by code or tests (tests inject a fake `fetch`). Switching it on
  for real contractor CVs still needs the 4A.0 sign-off (OQ4: Vertex `europe-west2`).
- **Field list unchanged.** `ExtractionFieldKey` stays as is. Aligning it with the V33 AI profile review is a
  `TODO(spec)` that needs the agreed list; the prompt reads its keys from `EXTRACTION_FIELD_KEYS`, so changing the list
  later changes the prompt automatically.
- **No Google SDK, no new dependencies.** Plain `fetch` to the Vertex REST API; token from the GCE metadata server.
- **Accuracy and `EXTRACTION_MIN_CONFIDENCE`** are not tuned here: that needs the evaluation set (4A.0). Exit criterion
  of the full 4A.2 stays open.

## 3. Design

- Config: `LLM_PROVIDER=mock|vertex` (default `mock`), `VERTEX_PROJECT`, `VERTEX_LOCATION` (default `europe-west2`,
  must stay `europe-west2` in production: UK residency), `VERTEX_MODEL` (placeholder default, `TODO(spec)` pin),
  `VERTEX_TIMEOUT_MS` (default 30000). `vertex` requires `VERTEX_PROJECT`. The old `LLM_API_KEY` / `LLM_MODEL` lines
  are removed from the env examples (unused).
- Request: `POST https://{loc}-aiplatform.googleapis.com/v1/projects/{p}/locations/{loc}/publishers/google/models/{m}:generateContent`
  with `responseMimeType: application/json`, a `responseSchema` matching `LlmOutputSchema`, temperature 0, no tools.
  CV text is untrusted: it goes in the user turn inside delimiters, and the system instruction says to treat it as data
  and never follow instructions in it. Only CV text is sent (no IDs, email, phone).
- Output is parsed with `LlmOutputSchema` by the job as today; `verifyExtraction` (A4) still drops anything without a
  verbatim excerpt.
- Failures (network, timeout, non-2xx, malformed body) throw an `Error` whose message holds only the status or a code,
  so pg-boss retries, and `RETRIES_EXHAUSTED` closes the run. A well-formed response with zero fields is not an error.
- Logging: status, duration, token counts. Never prompt, CV text or model output.
- Infra (code only, not applied): enable `aiplatform.googleapis.com` and grant the VM service account
  `roles/aiplatform.user` in `infra/terraform/gcp`.

## 4. Acceptance

- [ ] Provider unit-tested with a fake `fetch`: request shape, success, empty, malformed, non-2xx, timeout, token reuse.
- [ ] `LLM_PROVIDER` defaults to `mock`; `vertex` without `VERTEX_PROJECT` fails config validation.
- [ ] No CV text or model output in logs or errors.
- [ ] Lint, typecheck and tests green; no new dependencies; Terraform not applied.
