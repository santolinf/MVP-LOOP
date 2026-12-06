import type { PgBoss } from "pg-boss";
import { prisma } from "@loop/db";
import { RUN_ERROR_AI_UNAVAILABLE, RUN_ERROR_NO_FIELDS, RUN_ERROR_TIMED_OUT, isReadableCvText, verifyExtraction } from "@loop/domain";
import { LlmOutputSchema, type LlmOutput } from "@loop/contracts";
import { logger } from "../common/logger.js";
import { loadEnv } from "../config/index.js";
import { proposeCvChanges } from "../modules/cv/cv-changes.js";
import { StorageService } from "../modules/cv/storage.service.js";
import { buildRealLlmProvider } from "../modules/extraction/llm/build-llm-provider.js";
import { LlmUnavailableError, type LlmCallOptions } from "../modules/extraction/llm/llm-errors.js";
import { DocumentTextExtractor, TextExtractionError } from "../modules/extraction/text/document-text-extractor.js";

export const CV_EXTRACT_JOB = "cv.extract";

export interface CvExtractJobData {
  uploadId: string;
}

/**
 * Retry policy applied when enqueuing (see CvService.complete). Only for failures outside the AI call (storage, the
 * database): an AI failure or timeout ends the run at once as a recoverable state, so the contractor is never left
 * waiting through minutes of queue backoff (Phase 4A.3).
 */
export const CV_EXTRACT_SEND_OPTIONS = { retryLimit: 2, retryDelay: 5, retryBackoff: false } as const;

/** Turns a stored CV object into plain text. */
export interface TextExtractor {
  extract(objectKey: string, detectedType: string): Promise<string>;
}

/** Sends CV text (and nothing else, for data minimisation) to an LLM and returns candidate fields. */
export interface LlmProvider {
  /** Throws LlmUnavailableError when the model cannot answer in time; `options.signal` carries the overall deadline. */
  extractFields(cvText: string, options?: LlmCallOptions): Promise<unknown>;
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
  /** Whole-run budget (text, LLM and its retry). Past it the run ends as TIMED_OUT. */
  deadlineMs: number;
}

/** Job-level reason: text was read but the LLM produced no verified fields (distinct from a text-extraction failure). */
export const NO_FIELDS = RUN_ERROR_NO_FIELDS;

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

  const run = await prisma.extractionRun.upsert({
    where: { cvUploadId: upload.id },
    create: { cvUploadId: upload.id, contractorId: upload.contractorId, status: "PENDING" },
    update: { status: "PENDING", error: null },
  });
  const startedAt = run?.createdAt ? new Date(run.createdAt).getTime() : Date.now();

  // `error` is only ever a reason code (never CV content); success clears it. Only a PENDING run is closed, so a run
  // already ended as timed out (or reset by a retry) is never overwritten by a late result from an earlier attempt.
  const finish = (status: string, fields: unknown[] = [], error: string | null = null) =>
    prisma.extractionRun.updateMany({
      where: { cvUploadId: upload.id, status: "PENDING" },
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

  const remainingMs = deps.deadlineMs - (Date.now() - startedAt);
  if (remainingMs <= 0) {
    await finish("COULD_NOT_READ", [], RUN_ERROR_TIMED_OUT);
    return "COULD_NOT_READ";
  }
  let output: unknown;
  try {
    output = await deps.llm.extractFields(cvText, { signal: AbortSignal.timeout(remainingMs) });
  } catch (err) {
    // The model could not answer in time or at all: end the run now as a state the contractor can retry or work around.
    if (err instanceof LlmUnavailableError) {
      await finish("COULD_NOT_READ", [], err.kind === "TIMEOUT" ? RUN_ERROR_TIMED_OUT : RUN_ERROR_AI_UNAVAILABLE);
      return "COULD_NOT_READ";
    }
    throw err;
  }
  const parsed = LlmOutputSchema.safeParse(output);
  const candidates = parsed.success ? parsed.data.fields : [];
  const verified = verifyExtraction(candidates, cvText, deps.minConfidence);
  // Counts only, never values: shows whether a missing skill failed evidence, confidence or de-duplication.
  logger.info({ uploadId: upload.id, candidates: candidates.length, kept: verified.fields.length, droppedByReason: verified.droppedByReason }, "cv extraction verified");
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

export async function registerCvExtract(boss: PgBoss): Promise<void> {
  const env = loadEnv();
  const deps: CvExtractDeps = {
    text: new DocumentTextExtractor(new StorageService(env), {
      maxFileBytes: env.EXTRACTION_MAX_FILE_BYTES,
      maxPages: env.EXTRACTION_MAX_PAGES,
      timeoutMs: env.EXTRACTION_TIMEOUT_MS,
      maxMemoryMb: env.EXTRACTION_MAX_MEMORY_MB,
    }),
    llm: buildRealLlmProvider(env) ?? new MockLlmProvider(),
    minConfidence: env.EXTRACTION_MIN_CONFIDENCE,
    minChars: env.EXTRACTION_MIN_CHARS,
    maxTextChars: env.EXTRACTION_MAX_TEXT_CHARS,
    deadlineMs: env.EXTRACTION_DEADLINE_MS,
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
