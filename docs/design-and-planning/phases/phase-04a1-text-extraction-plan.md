# Phase 4A.1 — Document text extraction: execution plan for Claude Code

> Part of [Phase 4A](phase-04a-ai-providers-gemini-jev.md). Design: [ADR 0014](../adr/0014-ai-providers-for-cv-extraction-and-jev.md).
> Written 20 Nov 2026 for a fresh Claude Code session. Self-contained: read `CLAUDE.md` first, then this file.

**Kick-off prompt for the new session:**

```text
Read CLAUDE.md, then docs/design-and-planning/phases/phase-04a1-text-extraction-plan.md and execute it.
Work on branch feature/jev-ai. Do not commit. Stop at "Stop and report" and wait for my review.
```

**Before handing this over (Frank):** this step adds two runtime dependencies, which CLAUDE.md says need sign-off.
Tick the box to approve them, or edit the list.

- [X] Approved runtime dependencies for `@loop/api`: `unpdf` (PDF) and `word-extractor` (DOC and DOCX). Fallback for
  DOCX only, if `word-extractor` fails the DOCX acceptance tests: `mammoth`.

If the box is not ticked, stop after step 0 and ask.

---

## 1. Goal

Replace `UnavailableTextExtractor` in `apps/api/src/jobs/cv-extract.job.ts` with a real `TextExtractor` that turns a
promoted (already virus-scanned) CV into plain text for PDF, DOCX and DOC, safely:

- bounded by **time, memory, page count, input size and output size**;
- run **off the main event loop in a worker thread**, so a hostile or broken file cannot hang or crash the API/worker
  process (Plan §4.5, ADR 0005);
- with a **reason code** for every file it cannot read, stored in `ExtractionRun.error` (never any CV content).

**What the user sees after this step: nothing new.** `MockLlmProvider` still returns no fields, so every run still ends
`COULD_NOT_READ`. The difference is internal: readable CVs now produce text and record no error reason, unreadable ones
record why. Gemini comes in step 4A.2.

## 2. Out of scope (do not do)

- Any LLM or Jev call, Vertex AI config, or changes to `MockLlmProvider` behaviour.
- OCR for scanned PDFs (they stay `COULD_NOT_READ`, reason `NO_TEXT`).
- UI changes, OpenAPI changes, Prisma schema changes or migrations (`ExtractionRun.error` already exists).
- Changing upload limits, accepted types or the scan pipeline.
- Commits, pushes or PRs. Frank reviews first.

## 3. Current state (read these before editing)

| File | What matters |
| --- | --- |
| `apps/api/src/jobs/cv-extract.job.ts` | `TextExtractor` interface `extract(objectKey, detectedType): Promise<string>`; `UnavailableTextExtractor` stub; `runCvExtract` (idempotent; `COULD_NOT_READ` when `isReadableCvText` fails); `registerCvExtract` builds deps with `new …` (no Nest DI). |
| `apps/api/src/jobs/__tests__/cv-extract.job.test.ts` | Mocks `@loop/db`; injects `text` and `llm` deps. Extend, don't rewrite. Note it uses `detectedType: "pdf"` (lower case) while `CvService` stores `"PDF"`, `"DOC"`, `"DOCX"`: handle both. |
| `apps/api/src/jobs/cv-rescan.job.ts` | Pattern for using `StorageService` from a job (`readStream`). Follow it to get the file bytes. |
| `apps/api/src/modules/cv/storage.service.ts` | `readStream(key)`, `readHead`, `size`. |
| `apps/api/src/modules/cv/cv.service.ts` | Upload → magic-byte check (`detectCvType`) → ClamAV → promote → enqueue `cv.extract`. Extraction only ever sees promoted files. |
| `packages/domain/src/extraction/index.ts` | `isReadableCvText`, `normaliseForMatch`, `verifyExtraction`. Pure, no I/O. |
| `packages/domain/src/cv/index.ts` | `CvFileType = "PDF" \| "DOC" \| "DOCX"`. |
| `apps/api/src/config/index.ts` | Zod env schema; existing `EXTRACTION_MIN_CHARS`, `EXTRACTION_MAX_TEXT_CHARS`, `CV_MAX_BYTES_AUTH`. |
| `apps/api/src/common/logger.ts` | `REDACT_PATHS`. Never log CV text. |
| `apps/api/test/fixtures/cv/` | **Synthetic fixtures already prepared** (see its `README.md`): text PDF/DOCX/DOC, encrypted, scanned, corrupt, fake-header, with expected results. |

## 4. Design

### 4.1 Reason codes (pure, in `packages/domain`)

Add to `packages/domain/src/extraction/` (new file `text.ts`, exported from the package index):

```ts
export const TEXT_EXTRACTION_FAILURES = [
  "UNSUPPORTED_TYPE", // detectedType not PDF/DOC/DOCX
  "TOO_LARGE",        // file bytes over EXTRACTION_MAX_FILE_BYTES
  "ENCRYPTED",        // password-protected PDF
  "CORRUPT",          // parser could not open the file
  "TIMEOUT",          // worker exceeded EXTRACTION_TIMEOUT_MS
  "RESOURCE_LIMIT",   // worker hit its memory limit or exited abnormally
  "NO_TEXT",          // parsed, but too little readable text (isReadableCvText false)
] as const;
export type TextExtractionFailure = (typeof TEXT_EXTRACTION_FAILURES)[number];

/** Tidies parser output without changing words: drops control characters (keeps \n and \t), turns \r\n and \r into
 * \n, collapses runs of spaces/tabs, trims trailing spaces per line, caps blank lines at one, trims the ends. */
export function normaliseCvText(raw: string): string;
```

`normaliseCvText` must not rewrite characters `verifyExtraction` relies on (no NFKC, quote or dash changes here;
`normaliseForMatch` already does that at comparison time). Table-driven Vitest tests in
`packages/domain/src/extraction/text.test.ts`.

### 4.2 Parsers (`apps/api/src/modules/extraction/text/`)

- `parse-document.ts`: pure-ish functions over a `Uint8Array`, no storage, no env:
  - `parsePdf(bytes, { maxPages })` using `unpdf` (`getDocumentProxy`, then text per page up to `maxPages`; join pages
    with `\n\n`). Map password errors to `ENCRYPTED` and any other open/parse error to `CORRUPT`. Pages beyond
    `maxPages` are **ignored, not an error** (a long CV still gets its first pages read).
  - `parseWord(bytes)` using `word-extractor` for both DOC and DOCX (`getBody()`; include headers/footers only if they
    are cheap to add). Errors map to `CORRUPT`.
  - `parseDocument(bytes, type, limits)` dispatches on type (case-insensitive) and returns
    `{ ok: true, text, pages? } | { ok: false, reason }`. Unknown type returns `UNSUPPORTED_TYPE`.
  - Check the libraries' current APIs and typings in their docs/README before coding; if `word-extractor` has no
    types, add a minimal `.d.ts` in `apps/api/src/types/`.
- `text-extraction.worker.ts`: `worker_threads` entry. Receives `{ bytes, type, maxPages }` via `workerData` (transfer
  the buffer, don't copy), calls `parseDocument`, posts the result, exits.
- `run-in-worker.ts`: starts the worker with `resourceLimits` (`maxOldGenerationSizeMb` from
  `EXTRACTION_MAX_MEMORY_MB`, a proportionate young-generation limit), races it against `EXTRACTION_TIMEOUT_MS`, and
  always `terminate()`s it. Timeout gives `TIMEOUT`; an `error` event, `ERR_WORKER_OUT_OF_MEMORY` or a non-zero exit
  without a message gives `RESOURCE_LIMIT`. Make the worker entry injectable so tests can point it at a deliberately
  slow or memory-hungry test worker.
- **Worker entry resolution is the main technical risk.** It must work in all three places: Vitest, `pnpm dev`
  (`tsx watch`, so the entry is `.ts`) and the built image (`node dist/main.js`, entry is `.js`). Resolve with
  `new URL("./text-extraction.worker.js", import.meta.url)` in the build, and in dev/test use the `.ts` file with
  `execArgv: ["--import", "tsx"]` (or whatever the installed tsx version documents). Prove each of the three in
  section 6. If one cannot be made to work cleanly, **stop and report**; do not quietly drop the worker isolation.

### 4.3 The extractor (`document-text-extractor.ts`)

```ts
export class TextExtractionError extends Error {
  constructor(readonly reason: TextExtractionFailure) { super(`text extraction failed: ${reason}`); }
}

export class DocumentTextExtractor implements TextExtractor {
  constructor(store: { readStream(key: string): Promise<Readable>; size?(key: string): Promise<number | null> },
              limits: { maxFileBytes: number; maxPages: number; timeoutMs: number; maxMemoryMb: number },
              runner = runInWorker) {}
  async extract(objectKey: string, detectedType: string): Promise<string>;
}
```

- Read the object into memory with a hard byte cap (stop reading and throw `TextExtractionError("TOO_LARGE")` past
  `maxFileBytes`; don't trust `size()` alone).
- Run `parseDocument` in the worker; on `{ ok: false }` throw `TextExtractionError(reason)`; on success return
  `normaliseCvText(text)`.
- **Storage/network errors are not `TextExtractionError`.** Let them propagate so pg-boss retries the job.
- Log at most: upload/object key, type, reason, page count, character count, duration. Never text, never file bytes.

### 4.4 Job changes (`cv-extract.job.ts`)

- `registerCvExtract`: build `DocumentTextExtractor` with a `StorageService` (as `cv-rescan.job.ts` does) and the new
  limits from `loadEnv()`. Delete `UnavailableTextExtractor` and its TODO.
- `runCvExtract`:
  - wrap `deps.text.extract(...)` in try/catch: a `TextExtractionError` finishes the run as `COULD_NOT_READ` with
    `error = reason`; anything else rethrows (run stays `PENDING`, pg-boss retries);
  - when `isReadableCvText` fails, finish `COULD_NOT_READ` with `error = "NO_TEXT"`;
  - when extraction succeeded but the LLM produced no verified fields, keep today's `COULD_NOT_READ` and set
    `error = "NO_FIELDS"` so the two cases can be told apart (add `"NO_FIELDS"` as a separate job-level code, not a
    text-extraction failure);
  - extend `finish(...)` to take the optional error code; success clears it to `null`.
- Keep idempotency exactly as it is (terminal runs are left alone).
- **Check and report, don't fix:** what happens to an `ExtractionRun` left `PENDING` after pg-boss exhausts its
  retries (the UI would poll for ever). Record what you find under "Follow-ups" in your report.

### 4.5 Configuration

Add to the env schema in `apps/api/src/config/index.ts`, each with a `TODO(spec)` saying the value is a placeholder
until OQ2/OQ4 are settled:

| Variable | Default | Meaning |
| --- | --- | --- |
| `EXTRACTION_MAX_FILE_BYTES` | `10485760` (same as `CV_MAX_BYTES_AUTH`) | Hard cap on bytes read for parsing |
| `EXTRACTION_MAX_PAGES` | `30` | PDF pages read; later pages ignored |
| `EXTRACTION_TIMEOUT_MS` | `20000` | Wall-clock limit per file |
| `EXTRACTION_MAX_MEMORY_MB` | `256` | Worker old-generation heap limit |

Document them (commented, with defaults) in `.env.example`, `.env.prod.example` and `.env.vm-dev.example`. Leave the
old `LLM_API_KEY` / `LLM_MODEL` lines alone (step 4A.2 replaces them).

## 5. Work order

0. **Pre-flight.** `git status` (clean, branch `feature/jev-ai`); `pnpm install`; `docker compose up -d`;
   `pnpm lint && pnpm typecheck && pnpm test` green before any change (note any pre-existing failures and do not fix
   unrelated ones). Check the dependency box above.
1. **Dependencies.** Add `unpdf` and `word-extractor` to `@loop/api` only. Before adding, check each package's licence
   (must be permissive: MIT, Apache-2.0, BSD), last release date and open security advisories (`pnpm audit`). If pnpm
   refuses a version because of `minimumReleaseAge`, pick the newest version that passes rather than adding an
   exclusion; ask before adding any exclusion. Report versions chosen.
2. **Domain:** `text.ts` + tests (section 4.1).
3. **Parsers:** `parse-document.ts` + tests against every fixture in `apps/api/test/fixtures/cv/` (expected results
   are in its README), including the page cap (`maxPages: 1` returns `ZEBRA7Q2` but not `PAGETWOONLY`). If
   `word-extractor` fails the DOCX cases, switch DOCX to `mammoth` (`extractRawText`) and say so in the report.
4. **Worker runner:** `text-extraction.worker.ts`, `run-in-worker.ts` + tests: a normal parse through the real worker;
   `TIMEOUT` with a test worker that never finishes (use a short timeout); `RESOURCE_LIMIT` with a test worker that
   allocates past a small memory limit; worker always terminated.
5. **Extractor:** `document-text-extractor.ts` + tests with an in-memory fake store: success, `TOO_LARGE` (cap
   enforced while streaming), each failure reason passed through, storage error propagates (not a
   `TextExtractionError`), lower/upper-case `detectedType`.
6. **Job:** changes in section 4.4 + extend `cv-extract.job.test.ts`: `TextExtractionError` → `COULD_NOT_READ` with
   the reason in `error`; unreadable text → `NO_TEXT`; text but no fields → `NO_FIELDS`; generic error rethrown and run
   left `PENDING`; existing tests still pass.
7. **Config and env examples** (section 4.5).
8. **Docs:** in `docs/cloud-environment/gcp-dev-environment.md`, update the "Real LLM extraction is not wired" lines
   to say text extraction is real and the LLM is still a mock; tick 4A.1 as implemented (pending review) in
   `docs/design-and-planning/phases/phase-04a-ai-providers-gemini-jev.md` **and** the matching section of
   `docs/design-and-planning/LOOP_V33_Phased_Implementation_Plan.md` (the phase file is an extract of the master plan).

## 6. Verification

1. `pnpm lint && pnpm typecheck && pnpm test` all green.
2. **Worker in dev:** with `pnpm dev` running against `docker compose`, upload `apps/api/test/fixtures/cv/cv-text.pdf`,
   `.docx` and `.doc` through the join journey (or the API) and `cv-encrypted.pdf` and `cv-scanned.pdf`. Query
   `ExtractionRun` (status, error only; do not select or print `fields` content beyond its length) and confirm:
   readable files → `COULD_NOT_READ` with `error = "NO_FIELDS"`; encrypted → `ENCRYPTED`; scanned → `NO_TEXT`.
   Upload quotas: anonymous uploads are limited per IP (`CV_ANON_UPLOADS_PER_IP_PER_HOUR`), raise it locally if needed.
3. **Worker in the built image:** `pnpm build && docker build .`, then run the image (or
   `docker compose -f docker-compose.vm-dev.yml --env-file <a local test env> up -d --build`) and repeat one PDF and one
   DOC upload. This proves the `.js` worker entry resolves inside `dist/` and that the libraries are in the pruned
   runtime image (`pnpm deploy --prod`).
4. Check logs from 2 and 3 contain no CV text (search them for `ZEBRA7Q2` and `Morgan`; there must be no match).
5. `pnpm e2e` only if a user journey changed (it should not have).

## 7. Acceptance criteria

- [ ] PDF, DOCX and DOC fixtures produce text containing their markers; normalised text has no control characters.
- [ ] Encrypted, scanned, corrupt and fake-header fixtures produce the reason codes in the fixtures README.
- [ ] PDF page cap honoured; byte cap enforced while reading; timeout and memory limit enforced by the worker.
- [ ] Storage errors still cause pg-boss retries; parse failures never do.
- [ ] `ExtractionRun.error` holds only reason codes; no CV text in logs, errors or audit events.
- [ ] Worker proven in Vitest, `pnpm dev` and the built Docker image.
- [ ] No new runtime dependencies beyond the approved ones; no schema, OpenAPI or UI changes.
- [ ] Lint, typecheck and tests green.

## 8. Stop and report

Stop here and do not start step 4A.2. Report to Frank, briefly:

1. What changed (files), dependency versions and licences, and whether DOCX uses `word-extractor` or `mammoth`.
2. Verification results for each item in section 6, with the `ExtractionRun` status/error table.
3. Anything that deviated from this plan and why.
4. Follow-ups found (at least the stuck-`PENDING` question from 4.4), each as a `TODO(spec):` or a suggested issue.
5. Suggested commit message(s), split by concern (domain, api, docs). Do not commit.
