import type { Readable } from "node:stream";
import { normaliseCvText, type TextExtractionFailure } from "@loop/domain";
import { logger } from "../../../common/logger.js";
import type { TextExtractor } from "../../../jobs/cv-extract.job.js";
import { runInWorker, type DocumentRunner } from "./run-in-worker.js";

/** A file we cannot read, with a reason code. Parse failures never retry; storage errors are NOT this type. */
export class TextExtractionError extends Error {
  constructor(readonly reason: TextExtractionFailure) {
    super(`text extraction failed: ${reason}`);
    this.name = "TextExtractionError";
  }
}

export interface ExtractionStore {
  readStream(key: string): Promise<Readable>;
  size?(key: string): Promise<number | null>;
}

export interface ExtractionLimits {
  maxFileBytes: number;
  maxPages: number;
  timeoutMs: number;
  maxMemoryMb: number;
}

/** Reads the stored object with a hard byte cap, parses it in a worker thread, and returns tidied plain text. */
export class DocumentTextExtractor implements TextExtractor {
  constructor(
    private readonly store: ExtractionStore,
    private readonly limits: ExtractionLimits,
    private readonly runner: DocumentRunner = runInWorker,
  ) {}

  async extract(objectKey: string, detectedType: string): Promise<string> {
    const started = Date.now();
    const type = detectedType.toUpperCase();
    const fail = (reason: TextExtractionFailure): never => {
      logger.info({ objectKey, type, reason, durationMs: Date.now() - started }, "cv text extraction failed");
      throw new TextExtractionError(reason);
    };

    if (type !== "PDF" && type !== "DOC" && type !== "DOCX") return fail("UNSUPPORTED_TYPE");

    // Storage errors propagate on purpose: pg-boss retries them.
    const declared = await this.store.size?.(objectKey);
    if (typeof declared === "number" && declared > this.limits.maxFileBytes) return fail("TOO_LARGE");
    const bytes = await this.readCapped(objectKey);
    if (bytes === null) return fail("TOO_LARGE");

    const result = await this.runner({ bytes, type, maxPages: this.limits.maxPages }, this.limits);
    if (!result.ok) return fail(result.reason);

    const text = normaliseCvText(result.text);
    logger.info({ objectKey, type, pages: result.pages, chars: text.length, durationMs: Date.now() - started }, "cv text extracted");
    return text;
  }

  /** Streams into one buffer, stopping as soon as the cap is exceeded. Returns null when over the cap. */
  private async readCapped(key: string): Promise<Uint8Array | null> {
    const stream = await this.store.readStream(key);
    const chunks: Buffer[] = [];
    let total = 0;
    try {
      for await (const chunk of stream) {
        const buf = typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer);
        total += buf.length;
        if (total > this.limits.maxFileBytes) return null;
        chunks.push(buf);
      }
    } finally {
      stream.destroy();
    }
    // Copy into a standalone ArrayBuffer so the worker transfer detaches only this buffer, never a pooled slab.
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }
}
