import { parentPort, workerData } from "node:worker_threads";
import { parseDocument, type ParseResult } from "./parse-document.js";

/** worker_threads entry: one parse, post the result, exit. Never logs. See run-in-worker.ts. */
export interface WorkerInput {
  bytes: Uint8Array;
  type: string;
  maxPages: number;
}

async function main(): Promise<void> {
  const { bytes, type, maxPages } = workerData as WorkerInput;
  let result: ParseResult;
  try {
    result = await parseDocument(bytes, type, { maxPages });
  } catch {
    result = { ok: false, reason: "CORRUPT" };
  }
  parentPort?.postMessage(result);
}

void main();
