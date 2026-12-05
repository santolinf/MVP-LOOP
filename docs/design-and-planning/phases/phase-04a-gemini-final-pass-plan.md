# Phase 4A — Gemini final pass: implementation plan

> Part of [Phase 4A](phase-04a-ai-providers-gemini.md). Design: [ADR 0014](../adr/0014-ai-providers-for-cv-extraction.md).
> Input: the QA brief of 5 Dec 2026 (kept locally in `requirements/`, not in the repo). **Status: implemented in the working tree (not committed); decisions taken: 60-skill limit, 45 s Vertex timeout, 90 s overall deadline, 3 manual retries. Timings still to be recorded from real runs.**
> Stopping rule from the brief: one focused pass; if the release gates pass, sign off Gemini and move on.

## 1. Findings: actual causes (read from the code, not assumed)

| Brief issue | Cause found | Evidence |
| --- | --- | --- |
| Exactly 20 skills in all three fixtures | **A deliberate cap, in three places**, not a model or token limit. (1) The prompt says "Return at most 20 skills". (2) `MAX_PROFILE_SKILLS = 20` in `selectSkills` truncates again on the client. (3) `ManualProfileSchema.skills` is `.max(20)`. | `vertex-gemini.provider.ts` SYSTEM_INSTRUCTION; `profile-selection.ts:9`; `contracts/src/consent.ts:92` |
| Trap if only the prompt is raised | Saving the profile sends skills to `PUT` manual profile, which rejects more than 20 with a validation error. The contractor would see "We couldn't save your profile". Storage (`ConfirmedProfileField` rows) and the UI have no cap. | `profile-form.tsx` `saveProfileDraft`; `profile.service.ts` |
| Skills lost (Snowflake, dbt, Terraform, Spark, DAX, ...) | Beyond the cap, the prompt itself excludes them: "last 3 roles only", "do not take skills from older roles", "not if mentioned in passing", and skills-section order wins over relevance. Dropped candidates are also invisible: `verifyExtraction` returns a `dropped` count that is never stored, so we cannot tell evidence failures from confidence-floor drops (0.5). Output-token truncation is unlikely (no `maxOutputTokens` is set) but `finishReason` is not logged, so it is unconfirmed. | prompt; `cv-extract.job.ts` |
| Reading screen for minutes (4 Dec) | **Probable cause (confirm from VM logs):** Vertex timeout is 30 s, then pg-boss retries 3 times with exponential backoff from 30 s. Worst case is about 4 x 30 s + 30/60/120 s of delay, roughly 5.5 minutes. The browser gives up at 5 minutes and shows "unavailable" while the server may still be retrying or finish later. The copy also promises "a few minutes". A `PENDING` run has no deadline of its own, so a crashed worker leaves it pending. | `VERTEX_TIMEOUT_MS=30000`; `CV_EXTRACT_SEND_OPTIONS`; `PREFILL_WAIT_MS = 5 * 60_000` |
| No Retry / Continue manually | The failure state says "go back and upload your CV again". There is no retry endpoint, terminal runs are immutable, and `COULD_NOT_READ` mixes three different causes (unreadable file, AI unavailable, nothing evidenced). The form is editable throughout, so "continue manually" works, but it is not offered. | `prefill-notice.tsx`; `extraction.service.ts getReview` |
| Overwriting deliberate edits | `applyExtraction` fills any empty field once. It cannot tell "never touched" from "contractor typed it then cleared it", so a late response can refill a deliberate clear. There is no reset path for a retry. | `prefill.ts`; `profile-step.tsx` |
| Original CV preserved | Already separate: the file stays in object storage (`ready/` key on `CvUpload`), AI output in `ExtractionRun`, confirmed values in `ConfirmedProfileField`. Authorised download exists (`GET cv/uploads/:id/download`). Needs tests proving it survives retry and manual fallback; no new policy. Anonymous, never-adopted CVs are deleted after 24 h (existing, Open Question 2). | `cv.controller.ts`; `cv-orphan-cleanup.job.ts` |

## 2. Work packages

### WP1 (P0) Bounded, observable extraction lifecycle
- **Measure first.** Extend the evaluation harness to print per-CV and p50/p95 wall time, prompt/output tokens and `finishReason` (metrics only, no CV text). Record the same from `vertex extraction finished` log lines on the DEV VM. These numbers set the timeouts below; the figures here are starting points.
- **Server:** make the Vertex timeout configurable from the measurement (start at 45 s). Replace the 3-retry/backoff policy with one automatic retry after about 5 s, only for 429/5xx/network errors, never for a timeout. Add a hard ceiling (start at 90 s, `EXTRACTION_DEADLINE_MS`) after which the run closes as `COULD_NOT_READ` with reason `TIMED_OUT`. `getReview` also treats a `PENDING` run older than the ceiling as timed out, so a crashed worker cannot leave it pending.
- **API (additive, backward compatible, `/api/v1`):** `ExtractionReview` gains `reason` (`UNREADABLE | AI_UNAVAILABLE | NO_FIELDS | TIMED_OUT`) and `retryable`. New `POST cv/uploads/:id/extraction/retry`: owner-checked like the review, rejects unless the run is terminal and retryable, resets it to `PENDING`, enqueues with a pg-boss singleton key per upload (no duplicates), capped at 3 manual retries per upload. Never re-uploads, never touches the stored CV. Run `pnpm api:generate`.
- **Client:** poll to the same ceiling (not 5 minutes), with a visible elapsed state. On failure show **Retry** and **Continue manually** (both keep every typed value, neither needs a re-upload). A `runId` guard ignores any response that belongs to an earlier attempt.
- **Copy:** replace "This can take a few minutes" with the measured expectation (target 15–30 s, "up to a minute"). Do not claim a guarantee.

### WP2 (P0) Never overwrite deliberate edits
- Track which profile fields the contractor has touched (typed, edited or cleared). Apply suggestions only to untouched, empty fields; a cleared field stays cleared. Keep "applied once per run" and reset it only when a retry starts a new run. Pure logic stays in `packages/domain` (`applyExtraction` moves its "which fields may be filled" rule there), with table-driven tests: edit-then-late-response, clear-then-late-response, retry-after-edit, two quick responses.

### WP3 (P1) Skills completeness and relevance
- One documented limit, **proposed 60** (`MAX_PROFILE_SKILLS` in domain, mirrored literal in `contracts` because contracts depends only on zod, plus a test that fails if they differ). Removes the 20 cap in all three places together. Each skill stays at most 60 characters. No DB change.
- Prompt rewrite (same safety rules: evidence excerpt, no invention, CV is untrusted data): read the whole CV including recent roles; include technologies and professional/technical competencies evidenced by what the candidate did; order by demonstrated experience, then recency, then relevance, strongest five first; keep the rest; one entry per skill; common-name normalisation (for example "MS SQL Server", "SQL Server" to one form) through a small tested alias table in `packages/domain`, never inventing a technology; incidental or "exposure to" mentions excluded. Keep the business/soft-skill exclusion already agreed.
- Store `dropped` counts by reason (counts only) on the run so omissions are explainable. Log `finishReason`. Do not raise a token limit unless `MAX_TOKENS` is actually observed.
- `selectSkills` keeps order and de-duplication; the comma-in-value rule stays.

### WP4 (P2) Roles
- No further work beyond confirming the current behaviour in the regression run (up to three distinct roles, fewer is fine). The prompt rewrite must not undo the existing de-duplication or the employment-type stripping.

### WP5 (P2) Loading, success and failure presentation
- Reading, filled and failed callouts get distinct states on a solid LOOP lime treatment with dark text (check at least 4.5:1 contrast, mobile and desktop widths). Keep the four required phrases exactly.
- One persistent live region whose text changes, so screen readers announce transitions (inserting a new `role="status"` element is often not announced); failure uses `role="alert"`; Retry and Continue manually are real buttons, reachable by keyboard, with focus moved sensibly. Respect `prefers-reduced-motion` (already done for the spinner). Never show "pre-filled" while pending.

### WP6 (P1) Original CV and confirmed profile
- Tests only, no new policy: after a failed run, a retry, and a manual continue, the `CvUpload` is still `READY` with its `objectKey`, the download endpoint returns a short-lived URL for the owner and 404/401 for anyone else, `ExtractionRun` and `ConfirmedProfileField` remain separate, and adoption by the new account carries the upload with it.
- Add one sentence to ADR 0014: future matching must use the source CV, not only extracted skills. No Jév.ai code.

## 3. Tests and evidence
- **Unit (domain):** skill limit parity, `selectSkills` beyond 20, alias table, prefill touched-field rules.
- **API unit/integration:** prompt/provider (mock `fetch`: slow, timeout, 429, 5xx, malformed), single retry policy, deadline, retry endpoint (owner, cap, idempotent, not on non-retryable), `getReview` reason mapping, 60-skill save round trip.
- **Web:** polling to the ceiling, Retry and Continue manually, stale-response guard, no overwrite after edit or clear, announcements.
- **E2E (Playwright, mocked extraction):** slow, failed, retried and manual paths with typed input intact; required fields still enforced.
- **Real-model retest (evidence for the gates):** the three authorised fixtures plus the existing local labelled CVs through the evaluation harness on Vertex; record skill counts, omissions, timings. Fixtures stay in `requirements/CVs/`; nothing real is committed. Existing regression suite: `pnpm lint && pnpm typecheck && pnpm test`, then `pnpm e2e`.

## 4. Order of work
1. WP1 measurement (harness timings, `finishReason`, `dropped`), run on the VM. 2. WP3 limit and prompt, re-run fixtures. 3. WP1 lifecycle and retry endpoint. 4. WP2 and WP5 client. 5. WP6 tests and ADR note. 6. Full regression and write-up (changed files, timings, limitations).

## 5. Decisions needed from you
1. **Skill limit:** 60 proposed. Alternatives: 40 or 100.
2. **Deadlines:** start at Vertex timeout 45 s and overall ceiling 90 s, adjusted after the WP1 measurement. Acceptable?
3. **Manual retries:** cap of 3 per upload.
4. **Fixtures:** please place the three authorised CVs (and hand-written `.expected.json` labels if you have them) in `requirements/CVs/`. The brief's fixtures A to C are not in the repo.
5. **Real-model runs:** I would run the harness and read logs on the DEV VM against Vertex; say if you would rather run those yourself.

## 6. Out of scope (per the brief)
Jév.ai calls, scoring or vacancy matching; agency features; legal wording; mandatory questions; availability rules; a new retention policy or public CV access; chasing perfect extraction.

## 7. Known limitations to report
Retry reuses the same CV text and prompt; a deterministic failure (for example a model refusal on a given file) will fail again, so the manual path remains the fallback. Timing targets are aspirational, based on measured samples, not guarantees.
