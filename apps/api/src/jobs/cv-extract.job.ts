import type { PgBoss } from "pg-boss";
import { prisma } from "@loop/db";
import { isReadableCvText, verifyExtraction } from "@loop/domain";
import { LlmOutputSchema, type LlmOutput } from "@loop/contracts";
import { loadEnv } from "../config/index.js";
import { proposeCvChanges } from "../modules/cv/cv-changes.js";
import { StorageService } from "../modules/cv/storage.service.js";
import { LocalLlmProvider } from "../modules/extraction/llm/local-llm.provider.js";
import { VertexGeminiProvider } from "../modules/extraction/llm/vertex-gemini.provider.js";
import { DocumentTextExtractor, TextExtractionError } from "../modules/extraction/text/document-text-extractor.js";

export const CV_EXTRACT_JOB = "cv.extract";

export interface CvExtractJobData {
  uploadId: string;
}

/** Retry policy applied when enqueuing (see CvService.complete). */
export const CV_EXTRACT_SEND_OPTIONS = { retryLimit: 3, retryDelay: 30, retryBackoff: true } as const;

/** Turns a stored CV object into plain text. */
export interface TextExtractor {
  extract(objectKey: string, detectedType: string): Promise<string>;
}

/** Sends CV text (and nothing else, for data minimisation) to an LLM and returns candidate fields. */
export interface LlmProvider {
  extractFields(cvText: string): Promise<unknown>;
}

/**
 * MVP stub: the real LLM call is out of scope for now. Returns no fields, so every run lands in
 * the "enter your details manually" state. Swap for a real provider behind this interface.
 */
export class MockLlmProvider implements LlmProvider {
  async extractFields(): Promise<LlmOutput> {
    return { fields: [] };
  }
}

export interface CvExtractDeps {
  text: TextExtractor;
  llm: LlmProvider;
  minConfidence: number;
  minChars: number;
  maxTextChars: number;
}

/** Job-level reason: text was read but the LLM produced no verified fields (distinct from a text-extraction failure). */
export const NO_FIELDS = "NO_FIELDS";

const TERMINAL = new Set(["READY", "COULD_NOT_READ"]);

/**
 * Idempotent: a run already in a terminal state is left alone. CV text is untrusted, so the
 * provider output is Zod-validated and every field must carry a verbatim excerpt from the CV (A4).
 * Never logs CV content.
 */
export async function runCvExtract(data: CvExtractJobData, deps: CvExtractDeps): Promise<string> {
  const upload = await prisma.cvUpload.findUnique({ where: { id: data.uploadId } });
  if (!upload || upload.status !== "READY" || !upload.objectKey || !upload.detectedType) return "SKIPPED";

  const existing = await prisma.extractionRun.findUnique({ where: { cvUploadId: upload.id } });
  if (existing && TERMINAL.has(existing.status)) {
    // The proposal step is idempotent, so a retry after a failure between "READY" and here still completes it.
    if (existing.status === "READY") await proposeCvChanges(upload.id);
    return existing.status;
  }

  await prisma.extractionRun.upsert({
    where: { cvUploadId: upload.id },
    create: { cvUploadId: upload.id, contractorId: upload.contractorId, status: "PENDING" },
    update: { status: "PENDING", error: null },
  });

  // `error` is only ever a reason code (never CV content); success clears it.
  const finish = (status: string, fields: unknown[] = [], error: string | null = null) =>
    prisma.extractionRun.update({
      where: { cvUploadId: upload.id },
      data: { status, fields: fields as never, error, completedAt: new Date() },
    });

  let raw: string;
  try {
    raw = await deps.text.extract(upload.objectKey, upload.detectedType);
  } catch (err) {
    // A file we cannot read will never become readable, so do not retry. Anything else (storage, network) rethrows:
    // the run stays PENDING and pg-boss retries.
    if (err instanceof TextExtractionError) {
      await finish("COULD_NOT_READ", [], err.reason);
      return "COULD_NOT_READ";
    }
    throw err;
  }
  const cvText = raw.slice(0, deps.maxTextChars);
  if (!isReadableCvText(cvText, deps.minChars)) {
    await finish("COULD_NOT_READ", [], "NO_TEXT");
    return "COULD_NOT_READ";
  }

  const parsed = LlmOutputSchema.safeParse(await deps.llm.extractFields(cvText));
  const candidates = parsed.success ? parsed.data.fields : [];
  const verified = verifyExtraction(candidates, cvText, deps.minConfidence);
  if (verified.fields.length === 0) {
    await finish("COULD_NOT_READ", [], NO_FIELDS);
    return "COULD_NOT_READ";
  }

  await finish(
    "READY",
    verified.fields.map((f, i) => ({ id: `f${i + 1}`, ...f })),
  );
  await proposeCvChanges(upload.id);
  return "READY";
}

/**
 * Called when the final retry fails: a run left PENDING would make the UI poll for ever, so close it. Only touches
 * PENDING runs (never a terminal one) and records a reason code, never the error message.
 */
export async function failExhaustedRun(uploadId: string): Promise<void> {
  await prisma.extractionRun.updateMany({
    where: { cvUploadId: uploadId, status: "PENDING" },
    data: { status: "COULD_NOT_READ", error: "RETRIES_EXHAUSTED", completedAt: new Date() },
  });
}

/** mock unless LLM_PROVIDER is vertex or local_llm (config validation guarantees their settings are then set). */
function buildLlmProvider(env: ReturnType<typeof loadEnv>): LlmProvider {
  if (env.LLM_PROVIDER === "local_llm" && env.LOCAL_LLM_URL)
    return new LocalLlmProvider({ baseUrl: env.LOCAL_LLM_URL, model: env.LOCAL_LLM_MODEL, timeoutMs: env.LOCAL_LLM_TIMEOUT_MS });
  if (env.LLM_PROVIDER !== "vertex" || !env.VERTEX_PROJECT) return new MockLlmProvider();
  return new VertexGeminiProvider({
    project: env.VERTEX_PROJECT,
    location: env.VERTEX_LOCATION,
    model: env.VERTEX_MODEL,
    timeoutMs: env.VERTEX_TIMEOUT_MS,
  });
}

export async function registerCvExtract(boss: PgBoss): Promise<void> {
  const env = loadEnv();
  const deps: CvExtractDeps = {
    text: new DocumentTextExtractor(new StorageService(env), {
      maxFileBytes: env.EXTRACTION_MAX_FILE_BYTES,
      maxPages: env.EXTRACTION_MAX_PAGES,
      timeoutMs: env.EXTRACTION_TIMEOUT_MS,
      maxMemoryMb: env.EXTRACTION_MAX_MEMORY_MB,
    }),
    llm: buildLlmProvider(env),
    minConfidence: env.EXTRACTION_MIN_CONFIDENCE,
    minChars: env.EXTRACTION_MIN_CHARS,
    maxTextChars: env.EXTRACTION_MAX_TEXT_CHARS,
  };
  await boss.createQueue(CV_EXTRACT_JOB);
  await boss.work<CvExtractJobData>(CV_EXTRACT_JOB, async (jobs) => {
    for (const job of jobs) {
      try {
        await runCvExtract(job.data, deps);
      } catch (err) {
        if (job.retryCount >= CV_EXTRACT_SEND_OPTIONS.retryLimit) await failExhaustedRun(job.data.uploadId);
        throw err; // pg-boss records the failure and retries while attempts remain
      }
    }
  });
}
