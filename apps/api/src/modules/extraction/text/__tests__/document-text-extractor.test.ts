import { readFileSync } from "node:fs";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { TextExtractionFailure } from "@loop/domain";
import { DocumentTextExtractor, TextExtractionError, type ExtractionStore } from "../document-text-extractor.js";
import type { DocumentRunner } from "../run-in-worker.js";

const limits = { maxFileBytes: 1000, maxPages: 30, timeoutMs: 1000, maxMemoryMb: 64 };

const storeOf = (data: Buffer | Error, chunk = 100): ExtractionStore => ({
  async readStream() {
    if (data instanceof Error) throw data;
    const parts: Buffer[] = [];
    for (let i = 0; i < data.length; i += chunk) parts.push(data.subarray(i, i + chunk));
    return Readable.from(parts);
  },
});

const ok = (text: string): DocumentRunner => vi.fn(async () => ({ ok: true as const, text, pages: 2 }));
const reasonOf = async (p: Promise<unknown>) => {
  const err = await p.catch((e: unknown) => e);
  expect(err).toBeInstanceOf(TextExtractionError);
  return (err as TextExtractionError).reason;
};

describe("DocumentTextExtractor", () => {
  it("returns normalised text on success", async () => {
    const runner = ok("Hello\r\n\r\n\r\n\r\nWorld  \u0000");
    const x = new DocumentTextExtractor(storeOf(Buffer.alloc(250, 1)), limits, runner);
    expect(await x.extract("cv/a", "PDF")).toBe("Hello\n\nWorld");
    expect(runner).toHaveBeenCalledWith(expect.objectContaining({ type: "PDF", maxPages: 30 }), limits);
  });

  it.each([["PDF"], ["pdf"], ["docx"], ["Doc"]])("accepts detectedType %s in either case", async (t) => {
    const x = new DocumentTextExtractor(storeOf(Buffer.alloc(10)), limits, ok("text"));
    expect(await x.extract("k", t)).toBe("text");
  });

  it("passes the full file bytes to the runner", async () => {
    const seen: number[] = [];
    const runner: DocumentRunner = async (input) => {
      seen.push(input.bytes.length);
      return { ok: true, text: "x" };
    };
    await new DocumentTextExtractor(storeOf(Buffer.alloc(950), 64), limits, runner).extract("k", "PDF");
    expect(seen).toEqual([950]);
  });

  it("UNSUPPORTED_TYPE without touching storage", async () => {
    const store = { readStream: vi.fn() };
    const x = new DocumentTextExtractor(store, limits, ok("x"));
    expect(await reasonOf(x.extract("k", "RTF"))).toBe("UNSUPPORTED_TYPE");
    expect(store.readStream).not.toHaveBeenCalled();
  });

  it("TOO_LARGE is enforced while streaming, even when size() is absent or lies", async () => {
    const runner = ok("x");
    const lying: ExtractionStore = { ...storeOf(Buffer.alloc(5000)), size: async () => 10 };
    expect(await reasonOf(new DocumentTextExtractor(lying, limits, runner).extract("k", "PDF"))).toBe("TOO_LARGE");
    expect(runner).not.toHaveBeenCalled();
  });

  it("TOO_LARGE stops reading early and closes the stream", async () => {
    const stream = Readable.from(
      (function* () {
        for (let i = 0; i < 1000; i++) yield Buffer.alloc(100);
      })(),
    );
    const store: ExtractionStore = { readStream: async () => stream };
    await reasonOf(new DocumentTextExtractor(store, limits, ok("x")).extract("k", "PDF"));
    expect(stream.destroyed).toBe(true);
  });

  it("TOO_LARGE from a declared size() skips the download", async () => {
    const store = { readStream: vi.fn(), size: async () => 2000 };
    expect(await reasonOf(new DocumentTextExtractor(store, limits, ok("x")).extract("k", "PDF"))).toBe("TOO_LARGE");
    expect(store.readStream).not.toHaveBeenCalled();
  });

  it.each<TextExtractionFailure>(["ENCRYPTED", "CORRUPT", "TIMEOUT", "RESOURCE_LIMIT"])("passes through runner reason %s", async (reason) => {
    const runner: DocumentRunner = async () => ({ ok: false, reason });
    const x = new DocumentTextExtractor(storeOf(Buffer.alloc(10)), limits, runner);
    expect(await reasonOf(x.extract("k", "PDF"))).toBe(reason);
  });

  it("storage errors propagate and are not TextExtractionError (so pg-boss retries)", async () => {
    const boom = new Error("S3 unavailable");
    const x = new DocumentTextExtractor(storeOf(boom), limits, ok("x"));
    const err = await x.extract("k", "PDF").catch((e: unknown) => e);
    expect(err).toBe(boom);
    expect(err).not.toBeInstanceOf(TextExtractionError);
  });

  it("works end to end with the real worker on a real fixture", async () => {
    const pdf = readFileSync(fileURLToPath(new URL("../../../../../test/fixtures/cv/cv-text.pdf", import.meta.url)));
    const x = new DocumentTextExtractor(storeOf(pdf, 4096), { ...limits, maxFileBytes: 10_000_000, timeoutMs: 20_000 });
    expect(await x.extract("k", "PDF")).toContain("ZEBRA7Q2");
  }, 30_000);
});
