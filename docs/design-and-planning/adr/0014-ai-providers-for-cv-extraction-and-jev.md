# ADR 0014: AI providers for CV extraction, and where Jev fits

Status: **Proposed** (20 Nov 2026). It narrows Open Question 4 but does not close it: the provider choices below need
business sign-off on data location before any real contractor CV is processed. Delivery is tracked in [Phase 4A](../phases/phase-04a-ai-providers-gemini-jev.md).

Builds on [ADR 0005](0005-uploads-and-ai.md) (uploads quarantined, AI constrained) and the cloud-agnostic approach of
[ADR 0012](0012-cloud-agnostic-storage-and-scanning.md) and [ADR 0013](0013-cloud-agnostic-email.md).

## Context

- **Jev AI** is the intended AI engine for LOOP: CV-to-profile extraction now, matching and ranking later.
- Today the pipeline is built but stubbed. `apps/api/src/jobs/cv-extract.job.ts` has two seams:
  `UnavailableTextExtractor` (always returns empty text, so every CV lands in "enter your details manually") and
  `MockLlmProvider` (returns no fields). Everything after them is real: `LlmOutputSchema`, `verifyExtraction` (A4:
  every field needs a verbatim excerpt and a confidence), `ExtractionRun`, contractor confirmation (A5) and the
  Phase 7 CV change review (`proposeCvChanges`, `diffCvExtraction`).
- QA item CF01 (replacement-CV comparison shows nothing to review) is blocked on this work.

## What Jev is

Jev (TypeSafe AI, released September 2026) is a **decision model, not a generative LLM**. It does not write text. It
takes some text or JSON (`state`) and a named set of typed questions, and returns typed answers with calibrated
probabilities.

| Topic | Finding |
| --- | --- |
| API and auth | `POST https://api.typesafe.ai/v1/systemone`, `Authorization: Bearer <key>` (key from console.typesafe.ai). Body `{ state, model, questions }`; response `{ model, answers, usage }`. Also resold through Vercel AI Gateway, OpenRouter, Cloudflare and others. |
| Input | Text or JSON only. A scanned (image) PDF gives it nothing, so a document-text step comes first. |
| Output | Three typed answer types only: **score** (2–10 ordered levels), **yes/no** (one probability 0–1), **choice** (one of up to 255 options, with probabilities). It cannot return free text such as a job title, a date range or a skill name that is not in a list you supply. |
| Evidence and confidence | **Confidence: yes** (calibrated probabilities are its main selling point). **Evidence: no** (it returns no excerpts). On its own it cannot satisfy A4. |
| Limits, pricing, latency | About 64k tokens per request (32k for `state` plus the longest question); USD 0.042 per million input tokens, output free; roughly 70–500 ms per call. Our `EXTRACTION_MAX_TEXT_CHARS` (60,000 chars, about 15k tokens) fits. Model aliases move (`jev-latest`), so pin a version (for example `jev-1.13.0`). |
| Data location and DPA | Hosted in the **United States**; no UK/EU region documented. TypeSafe states it does not train on customer input; its DPA covers EU/UK transfers; retention is "as long as necessary" with zero data retention for enterprise customers only. **Does not meet our UK-residency rule as it stands** (CLAUDE.md, Plan §4.7, OQ4). |
| Matching and ranking | **Its best fit.** Score questions per requirement give graded, calibrated fit scores cheaply. |

**Consequence:** Jev cannot be the CV-to-profile extraction engine on its own. It needs (1) a
document-text step and (2) a generative model that produces the field values and their verbatim excerpts. Jev then adds
value on top: checking those fields, mapping them onto fixed lists, comparing CV versions, and later matching.

## Decision

### 1. Three-stage pipeline behind three interfaces

| Stage | Interface (in `cv-extract.job.ts` / `apps/api`) | Adapter | Runs where |
| --- | --- | --- | --- |
| 1. Document to text | `TextExtractor` (exists) | `DocumentTextExtractor` (new): PDF, DOCX and DOC parsed in the worker, bounded by time, memory, pages and output size | In the `app` container (worker role) |
| 2. Text to evidenced fields | `LlmProvider` (exists) | `VertexGeminiProvider` (new); `MockLlmProvider` stays for dev/CI | Vertex AI, `europe-west2` (London) |
| 3. Check, map, compare, match | `DecisionProvider` (new) | `JevProvider` (new, HTTPS); `MockDecisionProvider` (new) for dev/CI | TypeSafe API (US), **only if OQ4 approves** |

Adapters are chosen by configuration (`LLM_PROVIDER=mock|vertex`, `JEV_PROVIDER=off|mock|http`). The names keep the
existing seams; the change plan's proposed `ExtractionProvider.extractProfile(...)` is covered by `TextExtractor` +
`LlmProvider` together.

### 2. What each stage may receive (data minimisation)

- **Gemini:** the CV text only (no email, phone, user or upload IDs), capped at `EXTRACTION_MAX_TEXT_CHARS`. Fixed
  output schema (`LlmOutputSchema`), no tools, no grounding or browsing. Processing stays in `europe-west2`.
- **Jev:** never the raw CV. Only the extracted values and their short excerpts (step 3 checks), or the contractor's
  **confirmed** profile without contact details (matching). Requests are pinned to one model version.
- Nothing is sent to either provider for an upload that failed the malware scan (unchanged: extraction only runs on
  promoted uploads).

### 3. Where Jev is used

1. **Field checks in `cv.extract`.** After `verifyExtraction`, one yes/no question per field ("Does this excerpt state
   that the current role is 'X'?"). A pure function in `packages/domain` combines Gemini's confidence with Jev's
   probability; the threshold stays `EXTRACTION_MIN_CONFIDENCE`.
2. **Mapping to fixed lists.** Choice questions map skills to the LOOP skills list and answer security clearance as
   **Yes/No** (the V33 spec's model). Mapped values are suggestions like any other field (A5).
3. **CV version comparison (Phase 7, CF01).** Map both the confirmed and the new values to the same list entries (or
   ask "are these the same skill/role?") before `diffCvExtraction`, so "AWS" vs "Amazon Web Services" is not reported
   as one removal and one addition.
4. **Matching (later, behind the agency flag).** Score questions per role requirement, combined in
   `packages/domain/matching`. Availability colour is never decided by Jev; it stays a domain rule (B2/B3).

**Jev is optional.** If it is switched off, times out or errors, the job falls back to Gemini's confidence and never
blocks a CV. The pipeline works end to end without it.

### 4. Cloud-agnostic, no cloud SDK

Vertex AI is called over its REST API with `fetch`; on Google Cloud the access token comes from the GCE/Cloud Run
metadata server for the VM's service account (`roles/aiplatform.user`), so no Google SDK enters the app. Jev is a plain
HTTPS call. Provider specifics stay in the adapters, `infra/` and the deploy docs (CLAUDE.md rule 14).

### 5. Mocks at three levels

`MockLlmProvider` / `MockDecisionProvider` for unit tests and `pnpm dev`; a fake Jev HTTP server
(`infra/jev-mock`, no dependencies) for local Docker and the dev VM; and a `jev.contract.test.ts` that always runs
against the fake and also against real Jev when `JEV_CONTRACT_URL` and `JEV_CONTRACT_KEY` are set (same pattern as the
ClamAV scanner contract test).

## Diagrams

### Component structure

```mermaid
flowchart TB
  subgraph clients["apps/web and apps/admin"]
    UI["AI profile review<br/>CV change review<br/>Admin low-confidence queue"]
  end

  subgraph api["apps/api (NestJS, one image)"]
    EXT["extraction module<br/>ExtractionService"]
    CVM["cv module<br/>CvService, cv-changes.ts"]
    MATCH["matching module (new, behind flag)"]
    JOB["jobs/cv-extract.job.ts<br/>runCvExtract"]

    subgraph ports["Provider interfaces"]
      TE["TextExtractor"]
      LLM["LlmProvider"]
      DEC["DecisionProvider (new)"]
    end

    subgraph adapters["Adapters, chosen by config"]
      PDF["DocumentTextExtractor (new)<br/>PDF, DOCX, DOC"]
      GEM["VertexGeminiProvider (new)"]
      MOCKL["MockLlmProvider"]
      JEV["JevProvider (new, HTTPS)"]
      MOCKD["MockDecisionProvider (new)"]
    end
  end

  subgraph pkgs["packages"]
    DOM["domain<br/>verifyExtraction, diffCvExtraction<br/>combineConfidence (new), matchScore (new)"]
    CON["contracts<br/>LlmOutputSchema, decision.ts (new)"]
    DB["db (Prisma)<br/>ExtractionRun, CvChange, ConfirmedProfileField"]
  end

  UI -->|"REST /api/v1"| EXT
  UI -->|"REST /api/v1"| CVM
  UI -->|"REST /api/v1"| MATCH
  CVM -->|"enqueue cv.extract"| JOB
  JOB --> TE
  JOB --> LLM
  JOB --> DEC
  CVM --> DEC
  MATCH --> DEC
  TE -.-> PDF
  LLM -.-> GEM
  LLM -.-> MOCKL
  DEC -.-> JEV
  DEC -.-> MOCKD
  JOB --> DOM
  MATCH --> DOM
  JOB --> CON
  JOB --> DB
  EXT --> DB
```

### System architecture (dev VM on Google Cloud)

```mermaid
flowchart TB
  user["Contractor or admin browser"]

  subgraph gcp["Google Cloud, europe-west2 (London)"]
    subgraph vm["GCE VM loop-dev, Docker compose"]
      app["app container<br/>API + web + admin + worker<br/>APP_ROLE=all"]
      pg[("postgres<br/>data + pg-boss queue")]
      minio[("minio<br/>CV files")]
      clam["clamav-scanner<br/>POST /scan"]
      mail["mailpit"]
      jevmock["jev-mock (new, dev only)"]
    end
    vertex["Vertex AI Gemini<br/>europe-west2"]
  end

  subgraph usa["United States"]
    jev["TypeSafe Jev API<br/>api.typesafe.ai"]
  end

  user -->|"IAP tunnel :3000"| app
  user -->|"presigned upload :9000"| minio
  app --> pg
  app --> minio
  app --> clam
  app --> mail
  app -->|"CV text only, no IDs<br/>VM service account token"| vertex
  app -->|"JEV_BASE_URL in dev"| jevmock
  app -.->|"values + excerpts only<br/>if OQ4 approves"| jev
```

### Sequence: one CV upload

```mermaid
sequenceDiagram
  autonumber
  actor C as Contractor
  participant API as app (API)
  participant S3 as MinIO / GCS
  participant AV as clamav-scanner
  participant Q as pg-boss
  participant W as app (worker)
  participant G as Gemini (UK)
  participant J as Jev (US)
  participant DB as Postgres

  C->>API: POST /cv/uploads
  API-->>C: presigned PUT URL
  C->>S3: PUT CV file (quarantine)
  C->>API: POST /cv/uploads/:id/complete
  API->>S3: read quarantined file
  API->>AV: POST /scan
  AV-->>API: clean
  API->>S3: promote to private bucket
  API->>Q: enqueue cv.extract (uploadId)
  API-->>C: upload READY
  Q->>W: deliver job
  W->>S3: read CV
  W->>W: parse PDF / DOCX / DOC to text (bounded)
  alt unreadable (scanned, encrypted, corrupt)
    W->>DB: ExtractionRun COULD_NOT_READ
  else readable
    W->>G: CV text only
    G-->>W: fields, excerpts, confidence
    W->>W: verifyExtraction (A4)
    opt JEV_PROVIDER enabled
      W->>J: values + excerpts, no contact details
      alt answered
        J-->>W: probabilities, mapped skills, clearance yes/no
      else timeout, 429 or 5xx
        W->>W: fall back to Gemini confidence
      end
    end
    W->>W: combineConfidence (domain)
    W->>DB: ExtractionRun READY
    W->>DB: CvChange proposals (CV version 2+)
  end
  loop until not PENDING
    C->>API: GET /cv/uploads/:id/extraction
    API-->>C: PENDING, READY fields or COULD_NOT_READ
  end
  C->>API: POST .../fields/:fieldId/confirm
  API->>DB: ConfirmedProfileField + AuditEvent
```

## Why

- Jev cannot read files or produce free-text values with excerpts, so using it as the only engine would break A4
  ("AI never invents data"; every field carries a verbatim excerpt). A generative model is unavoidable for stage 2.
- Gemini on Vertex AI is a managed Google Cloud service that processes in `europe-west2`, which fits the UK-residency
  rule, the existing VM (no new container) and the existing `LlmProvider` seam. Document AI's Custom Extractor was
  considered: it works on whole files rather than text (a poorer fit for our verified-text design) and its generative
  mode is only in preview in `europe-west2`. It stays an option for OCR of scanned CVs later.
- Jev's calibrated probabilities make confidence thresholds measurable, and its cheap score questions suit matching.
  Keeping it optional, and sending it only extracted values, gets most of the benefit with the least personal data
  leaving the UK.
- Text extraction stays in our worker (not a cloud OCR service) so a malicious file only ever reaches our bounded
  parser after the ClamAV scan, as ADR 0005 and 0012 require.

## Trade-offs / open items

- **OQ4 (blocking real data):** approve Vertex AI `europe-west2` for CV text; decide whether Jev's US hosting is
  acceptable for extracted values (needs the TypeSafe DPA, a UK transfer mechanism such as the IDTA or UK Addendum, a
  zero-data-retention agreement if possible, and an entry in the sub-processor register). If not approved, run with
  `JEV_PROVIDER=off`; nothing else changes.
- **Two AI vendors** instead of one: two contracts, two failure modes, two version pins to re-test.
- **New runtime dependencies** for document parsing (Phase 4A step 1) need sign-off under CLAUDE.md.
- **Scanned CVs** still land in "enter your details manually" until an OCR step is added (Document AI OCR in
  `europe-west2` is the likely candidate; separate decision).
- **Field list:** the V33 AI profile review lists name, professional title, up to three preferred roles, at least five
  key skills, additional roles, town/city and evidenced work history; `ExtractionFieldKey` today is `headline`,
  `currentRole`, `skill`, `location`, `yearsExperience`, `summary`, `roleDates`, `clearance`. Align them in step 2.
  **TODO(spec):** confirm the field list.
- **Facts about Jev come from TypeSafe's published material and third-party write-ups as of 20 Nov 2026.** Verify the
  exact request/response field names against TypeSafe's API reference and one captured real response before building
  `JevProvider` and the fake server.
- The production Google Cloud architecture is still undecided (gcp-dev-environment.md); this ADR only assumes a
  workload with a service account that can call Vertex AI.

## Sources (checked 20 Nov 2026)

- TypeSafe AI documentation: https://docs.typesafe.ai/introduction
- Jev walkthrough (API shape, question types, limits, pricing): https://www.freecodecamp.org/news/build-an-ai-resume-screening-tool-with-next-js-supabase-and-typesafe-jev/
- Jev on Vercel AI Gateway: https://vercel.com/ai-gateway/models/typesafe-ai/jev
- TypeSafe DPA: https://typesafe.ai/legal/data-processing
- Jev hosting and data handling summaries: https://innfactory.ai/en/ai-models/typesafe-jev/ , https://neuraltrust.ai/blog/jev-typesafe-ai-security
- Vertex AI data residency: https://cloud.google.com/vertex-ai/generative-ai/docs/learn/data-residency
- Document AI regions and Custom Extractor: https://docs.cloud.google.com/document-ai/docs/regions , https://docs.cloud.google.com/document-ai/docs/custom-extractor-overview
