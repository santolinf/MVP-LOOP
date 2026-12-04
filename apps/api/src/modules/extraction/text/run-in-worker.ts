import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import type { ParseResult } from "./parse-document.js";
import type { WorkerInput } from "./text-extraction.worker.js";

export interface WorkerLimits {
  timeoutMs: number;
  maxMemoryMb: number;
}

export interface RunInWorkerOptions extends WorkerLimits {
  /** Worker entry. Defaults to the sibling worker file (.js in the build, .ts under tsx/Vitest). Tests inject their own. */
  entry?: URL;
}

/** Same signature as {@link runInWorker}; lets the extractor be tested without threads. */
export type DocumentRunner = (input: WorkerInput, opts: RunInWorkerOptions) => Promise<ParseResult>;

const isTs = (u: URL) => u.pathname.endsWith(".ts");

/** In the build the worker is a sibling .js file; under tsx (dev) and Vitest it is the .ts source. */
function defaultEntry(): URL {
  return new URL(isTs(new URL(import.meta.url)) ? "./text-extraction.worker.ts" : "./text-extraction.worker.js", import.meta.url);
}

/** A .ts entry needs tsx's loader in the worker too (workers do not inherit `--import` from a tsx parent reliably). */
function execArgvFor(entry: URL): string[] {
  if (!isTs(entry)) return [];
  const tsx = createRequire(import.meta.url).resolve("tsx");
  return ["--import", pathToFileURL(tsx).href];
}

/**
 * Parses a document in a worker thread with a heap limit and a wall-clock timeout, so a hostile or broken file cannot
 * hang or crash the API/worker process. The buffer is transferred, not copied (the caller must not reuse it).
 * Maps: timeout -> TIMEOUT; heap exhaustion, `error` event or exit without a result -> RESOURCE_LIMIT.
 * The worker is always terminated.
 */
export const runInWorker: DocumentRunner = (input, opts) =>
  new Promise<ParseResult>((resolve) => {
    const entry = opts.entry ?? defaultEntry();
    const bytes = input.bytes;
    const worker = new Worker(entry, {
      workerData: input,
      transferList: [bytes.buffer as ArrayBuffer],
      execArgv: execArgvFor(entry),
      resourceLimits: {
        maxOldGenerationSizeMb: opts.maxMemoryMb,
        maxYoungGenerationSizeMb: Math.max(8, Math.min(64, Math.floor(opts.maxMemoryMb / 4))),
      },
    });

    let settled = false;
    const finish = (result: ParseResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void worker.terminate();
      resolve(result);
    };
    const timer = setTimeout(() => finish({ ok: false, reason: "TIMEOUT" }), opts.timeoutMs);

    worker.once("message", (msg: ParseResult) => finish(msg));
    worker.once("error", () => finish({ ok: false, reason: "RESOURCE_LIMIT" }));
    worker.once("exit", () => finish({ ok: false, reason: "RESOURCE_LIMIT" }));
  });
