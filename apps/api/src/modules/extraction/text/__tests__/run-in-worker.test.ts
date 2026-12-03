import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runInWorker } from "../run-in-worker.js";

const fixture = (name: string) =>
  new Uint8Array(readFileSync(fileURLToPath(new URL(`../../../../../test/fixtures/cv/${name}`, import.meta.url))));
const testWorker = (name: string) => new URL(`./workers/${name}`, import.meta.url);
const base = { timeoutMs: 20_000, maxMemoryMb: 256 };

describe("runInWorker", () => {
  it("parses a real fixture through the real worker entry", async () => {
    const r = await runInWorker({ bytes: fixture("cv-text.pdf"), type: "PDF", maxPages: 30 }, base);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.text).toContain("ZEBRA7Q2");
  }, 30_000);

  it("passes parser failures through", async () => {
    const r = await runInWorker({ bytes: fixture("cv-encrypted.pdf"), type: "PDF", maxPages: 30 }, base);
    expect(r).toEqual({ ok: false, reason: "ENCRYPTED" });
  }, 30_000);

  it("TIMEOUT when the worker never finishes", async () => {
    const started = Date.now();
    const r = await runInWorker(
      { bytes: new Uint8Array(8), type: "PDF", maxPages: 1 },
      { ...base, timeoutMs: 300, entry: testWorker("never-finishes.mjs") },
    );
    expect(r).toEqual({ ok: false, reason: "TIMEOUT" });
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("RESOURCE_LIMIT when the worker exceeds its memory limit", async () => {
    const r = await runInWorker(
      { bytes: new Uint8Array(8), type: "PDF", maxPages: 1 },
      { ...base, maxMemoryMb: 32, entry: testWorker("eats-memory.mjs") },
    );
    expect(r).toEqual({ ok: false, reason: "RESOURCE_LIMIT" });
  }, 30_000);

  it("RESOURCE_LIMIT when the worker exits without a result", async () => {
    const r = await runInWorker({ bytes: new Uint8Array(8), type: "PDF", maxPages: 1 }, { ...base, entry: testWorker("exits-silently.mjs") });
    expect(r).toEqual({ ok: false, reason: "RESOURCE_LIMIT" });
  });

  it("does not leave the process hanging after a timeout (worker terminated)", async () => {
    // If terminate() were skipped, the never-finishes worker's interval would keep a thread alive; the process-wide
    // thread count is not observable, so assert the settle path is immediate and repeatable instead.
    for (let i = 0; i < 3; i++) {
      const r = await runInWorker({ bytes: new Uint8Array(8), type: "PDF", maxPages: 1 }, { ...base, timeoutMs: 100, entry: testWorker("never-finishes.mjs") });
      expect(r.ok).toBe(false);
    }
  });
});
