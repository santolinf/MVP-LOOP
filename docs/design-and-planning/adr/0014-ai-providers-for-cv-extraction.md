# ADR 0014: AI providers for CV extraction

Status: **Accepted** (proposed 20 Nov 2026; approved 28 Nov 2026) for Vertex AI Gemini in `europe-west2`,
which is cleared for real contractor CVs. Delivery is tracked in [Phase 4A](../phases/phase-04a-ai-providers-gemini.md).

Builds on [ADR 0005](0005-uploads-and-ai.md) (uploads quarantined, AI constrained) and the cloud-agnostic approach of
[ADR 0012](0012-cloud-agnostic-storage-and-scanning.md) and [ADR 0013](0013-cloud-agnostic-email.md).

## Context

- The pipeline in `apps/api/src/jobs/cv-extract.job.ts` has two seams: a document-to-text step and an LLM step that turns
  text into evidenced fields. Everything after them is real: `LlmOutputSchema`,
  `verifyExtraction` (A4: every field needs a verbatim excerpt and a confidence), `ExtractionRun`, contractor
  confirmation (A5) and the Phase 7 CV change review.
- QA item CF01 (replacement-CV comparison shows nothing to review) is blocked on real extraction.

## Decision

### 1. Two-stage pipeline behind two interfaces

| Stage | Interface | Adapter | Runs where |
| --- | --- | --- | --- |
| 1. Document to text | `TextExtractor` | `DocumentTextExtractor`: PDF, DOCX and DOC parsed in a bounded worker thread | In the `app` container (worker role) |
| 2. Text to evidenced fields | `LlmProvider` | `VertexGeminiProvider`; `MockLlmProvider` for dev/CI | Vertex AI, `europe-west2` (London) |

Adapters are chosen by configuration (`LLM_PROVIDER=mock|vertex|local_llm`; `local_llm` is for development and test only).

### 2. What each stage may receive (data minimisation)

- **Gemini:** the CV text only (no email, phone, user or upload IDs), capped at `EXTRACTION_MAX_TEXT_CHARS`. Fixed
  output schema, no tools, no grounding or browsing. Processing stays in `europe-west2`.
- Nothing is sent to a provider for an upload that failed the malware scan (extraction only runs on promoted uploads).

### 3. Cloud-agnostic, no cloud SDK

Vertex AI is called over REST with `fetch`; on Google Cloud the access token comes from the metadata server for the VM's
service account (`roles/aiplatform.user`), so no Google SDK enters the app. Provider specifics stay in the adapters,
`infra/` and the deploy docs (CLAUDE.md rule 14).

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
    JOB["jobs/cv-extract.job.ts<br/>runCvExtract"]

    subgraph ports["Provider interfaces"]
      TE["TextExtractor"]
      LLM["LlmProvider"]
    end

    subgraph adapters["Adapters, chosen by config"]
      PDF["DocumentTextExtractor<br/>PDF, DOCX, DOC"]
      GEM["VertexGeminiProvider"]
      MOCKL["MockLlmProvider"]
    end
  end

  subgraph pkgs["packages"]
    DOM["domain<br/>verifyExtraction, diffCvExtraction"]
    CON["contracts<br/>LlmOutputSchema"]
    DB["db (Prisma)<br/>ExtractionRun, CvChange, ConfirmedProfileField"]
  end

  UI -->|"REST /api/v1"| EXT
  UI -->|"REST /api/v1"| CVM
  CVM -->|"enqueue cv.extract"| JOB
  JOB --> TE
  JOB --> LLM
  TE -.-> PDF
  LLM -.-> GEM
  LLM -.-> MOCKL
  JOB --> DOM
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
    end
    vertex["Vertex AI Gemini<br/>europe-west2"]
  end

  user -->|"IAP tunnel :3000"| app
  user -->|"presigned upload :9000"| minio
  app --> pg
  app --> minio
  app --> clam
  app --> mail
  app -->|"CV text only, no IDs<br/>VM service account token"| vertex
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

- Gemini on Vertex AI is a managed Google Cloud service that processes in `europe-west2`, which fits the UK-residency
  rule, the existing VM (no new container) and the existing `LlmProvider` seam. Document AI's Custom Extractor was
  considered: it works on whole files rather than text (a poorer fit for our verified-text design) and its generative
  mode is only in preview in `europe-west2`. It stays an option for OCR of scanned CVs later.
- Text extraction stays in our worker (not a cloud OCR service) so a malicious file only ever reaches our bounded
  parser after the ClamAV scan, as ADR 0005 and 0012 require.

## Trade-offs / open items

- **Scanned CVs** still land in "enter your details manually" until an OCR step is added (Document AI OCR in
  `europe-west2` is the likely candidate; separate decision).
- **Field list (agreed 28 Nov 2026):** `fullName`, `currentRole` (the title), `previousRole` (up to 3, feeds preferred
  roles), `skill` (free text, not mapped to a fixed list), `location` (town or city), `roleDates`, `yearsExperience`,
  `summary`, `clearance`. `headline` is no longer requested but still parses in older runs. The join Profile review
  pre-fills only empty fields from these; the contractor confirms everything, including the location.
- **Title, roles and skills selection (QA report 3 Dec 2026):** the prompt now asks for the CV's own headline as
  `currentRole` (seniority and specialism kept), `previousRole` from the last 3 roles only with no reworded duplicates,
  and `skill` in importance order (strongest first: demonstrated experience, then recency, drawn from the whole CV; no fixed target, at most 60 as a payload guard; see the Phase 4A.3 plan), never
  business, finance or compliance capabilities. The page keeps the model's order and applies the same limits in
  `packages/domain/src/extraction/profile-selection.ts` (near-duplicate roles such as "Sr." vs "Senior" or reordered
  words are collapsed; skills stop only at the 60-skill payload limit). No contract or API change.
- **Source CV for future matching.** The extracted skills are an assistive pre-fill, not the matching record. Any future matching (agency or Jév.ai) must use the stored source CV, which is kept separately from the AI suggestions and the contractor-confirmed fields, never only the skills Gemini returned.
- The production Google Cloud architecture is still undecided (gcp-dev-environment.md); this ADR only assumes a
  workload with a service account that can call Vertex AI.

## Sources

- Vertex AI data residency: https://cloud.google.com/vertex-ai/generative-ai/docs/learn/data-residency
- Document AI regions and Custom Extractor: https://docs.cloud.google.com/document-ai/docs/regions , https://docs.cloud.google.com/document-ai/docs/custom-extractor-overview
