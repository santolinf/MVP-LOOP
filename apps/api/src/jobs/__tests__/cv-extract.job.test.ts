import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  upload: null as null | { id: string; contractorId: string | null; status: string; objectKey: string | null; detectedType: string | null },
  run: null as null | { cvUploadId: string; status: string; fields?: unknown; error?: string | null; createdAt?: Date },
}));

vi.mock("@loop/db", () => ({
  prisma: {
    cvUpload: { findUnique: vi.fn(async () => h.upload) },
    extractionRun: {
      findUnique: vi.fn(async () => h.run),
      upsert: vi.fn(async ({ create, update }: { create: { cvUploadId: string }; update: object }) => {
        h.run = h.run ? { ...h.run, ...update } : { ...create, status: "PENDING" };
        return h.run;
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { status: string }; data: object }) => {
        if (!h.run || h.run.status !== where.status) return { count: 0 };
        h.run = { ...h.run, ...data };
        return { count: 1 };
      }),
      update: vi.fn(async ({ data }: { data: object }) => {
        h.run = { ...(h.run as NonNullable<typeof h.run>), ...data };
        return h.run;
      }),
    },
  },
}));
vi.mock("../../config/index.js", () => ({ loadEnv: vi.fn() }));
const propose = vi.hoisted(() => vi.fn(async () => 0));
vi.mock("../../modules/cv/cv-changes.js", () => ({ proposeCvChanges: propose }));

const { runCvExtract, failExhaustedRun, MockLlmProvider } = await import("../cv-extract.job.js");
const { TextExtractionError } = await import("../../modules/extraction/text/document-text-extractor.js");
const { LlmUnavailableError } = await import("../../modules/extraction/llm/llm-errors.js");

const CV =
  "Jane Doe. Senior Platform Engineer with ten years of experience in London. Skills include Kubernetes, Terraform and TypeScript.";

function deps(text: string, llmOut: unknown) {
  return {
    text: { extract: vi.fn(async () => text) },
    llm: { extractFields: vi.fn(async () => llmOut) },
    minConfidence: 0.5,
    minChars: 20,
    maxTextChars: 10_000,
    deadlineMs: 90_000,
  };
}

beforeEach(() => {
  propose.mockClear();
  h.upload = { id: "u1", contractorId: "c1", status: "READY", objectKey: "k", detectedType: "pdf" };
  h.run = null;
});

describe("runCvExtract", () => {
  it("skips uploads that are missing or not READY", async () => {
    h.upload = null;
    expect(await runCvExtract({ uploadId: "u1" }, deps(CV, {}))).toBe("SKIPPED");
    h.upload = { id: "u1", contractorId: "c1", status: "PENDING", objectKey: null, detectedType: null };
    expect(await runCvExtract({ uploadId: "u1" }, deps(CV, {}))).toBe("SKIPPED");
    expect(h.run).toBeNull();
  });

  it("leaves a terminal run alone (idempotent)", async () => {
    h.run = { cvUploadId: "u1", status: "READY" };
    const d = deps(CV, {});
    expect(await runCvExtract({ uploadId: "u1" }, d)).toBe("READY");
    expect(d.text.extract).not.toHaveBeenCalled();
    expect(propose).toHaveBeenCalledWith("u1");
  });

  it("marks COULD_NOT_READ when text is unreadable, without calling the LLM", async () => {
    const d = deps("  ", {});
    expect(await runCvExtract({ uploadId: "u1" }, d)).toBe("COULD_NOT_READ");
    expect(d.llm.extractFields).not.toHaveBeenCalled();
    expect(h.run?.status).toBe("COULD_NOT_READ");
    expect(h.run?.error).toBe("NO_TEXT");
  });

  it.each(["ENCRYPTED", "CORRUPT", "TOO_LARGE", "TIMEOUT", "RESOURCE_LIMIT", "UNSUPPORTED_TYPE"] as const)(
    "a TextExtractionError(%s) finishes COULD_NOT_READ with the reason, no LLM call, no retry",
    async (reason) => {
      const d = deps(CV, {});
      d.text.extract.mockRejectedValueOnce(new TextExtractionError(reason));
      expect(await runCvExtract({ uploadId: "u1" }, d)).toBe("COULD_NOT_READ");
      expect(h.run?.status).toBe("COULD_NOT_READ");
      expect(h.run?.error).toBe(reason);
      expect(d.llm.extractFields).not.toHaveBeenCalled();
    },
  );

  it("rethrows any other extraction error and leaves the run PENDING for pg-boss to retry", async () => {
    const d = deps(CV, {});
    d.text.extract.mockRejectedValueOnce(new Error("S3 unavailable"));
    await expect(runCvExtract({ uploadId: "u1" }, d)).rejects.toThrow("S3 unavailable");
    expect(h.run?.status).toBe("PENDING");
    expect(h.run?.error ?? null).toBeNull();
  });

  it("a retry after a transient error completes normally and clears any earlier error", async () => {
    h.run = { cvUploadId: "u1", status: "PENDING", error: "stale" };
    const out = { fields: [{ key: "currentRole", value: "Senior Platform Engineer", sourceExcerpt: "Senior Platform Engineer", confidence: 0.9 }] };
    expect(await runCvExtract({ uploadId: "u1" }, deps(CV, out))).toBe("READY");
    expect(h.run?.error).toBeNull();
  });

  it("failExhaustedRun closes a PENDING run with RETRIES_EXHAUSTED", async () => {
    h.run = { cvUploadId: "u1", status: "PENDING" };
    await failExhaustedRun("u1");
    expect(h.run?.status).toBe("COULD_NOT_READ");
    expect(h.run?.error).toBe("RETRIES_EXHAUSTED");
  });

  it("failExhaustedRun never touches a terminal run or a missing one", async () => {
    h.run = { cvUploadId: "u1", status: "READY" };
    await failExhaustedRun("u1");
    expect(h.run?.status).toBe("READY");
    h.run = null;
    await failExhaustedRun("u1");
    expect(h.run).toBeNull();
  });

  it("MockLlmProvider yields COULD_NOT_READ with NO_FIELDS (text was read, nothing verified)", async () => {
    const d = { ...deps(CV, null), llm: new MockLlmProvider() };
    expect(await runCvExtract({ uploadId: "u1" }, d)).toBe("COULD_NOT_READ");
    expect(h.run?.error).toBe("NO_FIELDS");
  });

  it("stores verified fields as READY", async () => {
    const out = { fields: [{ key: "currentRole", value: "Senior Platform Engineer", sourceExcerpt: "Senior Platform Engineer", confidence: 0.9 }] };
    expect(await runCvExtract({ uploadId: "u1" }, deps(CV, out))).toBe("READY");
    expect(h.run?.fields).toEqual([{ id: "f1", ...out.fields[0] }]);
    expect(h.run?.error).toBeNull();
    expect(propose).toHaveBeenCalledWith("u1");
  });

  it("drops fields whose excerpt is not in the CV or whose confidence is low", async () => {
    const out = {
      fields: [
        { key: "skill", value: "Rust", sourceExcerpt: "Expert in Rust", confidence: 0.99 },
        { key: "skill", value: "Terraform", sourceExcerpt: "Terraform", confidence: 0.1 },
        { key: "skill", value: "Kubernetes", sourceExcerpt: "Kubernetes", confidence: 0.8 },
      ],
    };
    expect(await runCvExtract({ uploadId: "u1" }, deps(CV, out))).toBe("READY");
    expect(h.run?.fields).toHaveLength(1);
    expect((h.run?.fields as { value: string }[])[0]?.value).toBe("Kubernetes");
  });

  it("treats invalid LLM output as no fields", async () => {
    expect(await runCvExtract({ uploadId: "u1" }, deps(CV, { fields: "nope" }))).toBe("COULD_NOT_READ");
    expect(h.run?.error).toBe("NO_FIELDS");
  });

  describe("AI failure and deadline (Phase 4A.3)", () => {
    it.each([
      ["TIMEOUT", "TIMED_OUT"],
      ["UNAVAILABLE", "AI_UNAVAILABLE"],
    ] as const)("an LLM %s ends the run as %s at once, without a queue retry", async (kind, code) => {
      const d = deps(CV, {});
      d.llm.extractFields.mockRejectedValueOnce(new LlmUnavailableError(kind, "vertex: x", false));
      expect(await runCvExtract({ uploadId: "u1" }, d)).toBe("COULD_NOT_READ");
      expect(h.run?.status).toBe("COULD_NOT_READ");
      expect(h.run?.error).toBe(code);
    });

    it("rethrows an unexpected LLM-step error so the queue retries", async () => {
      const d = deps(CV, {});
      d.llm.extractFields.mockRejectedValueOnce(new Error("database down"));
      await expect(runCvExtract({ uploadId: "u1" }, d)).rejects.toThrow("database down");
      expect(h.run?.status).toBe("PENDING");
    });

    it("gives the LLM the remaining time as an abort signal", async () => {
      const d = deps(CV, {});
      await runCvExtract({ uploadId: "u1" }, d);
      const [, options] = d.llm.extractFields.mock.calls[0] as unknown as [string, { signal: AbortSignal }];
      expect(options.signal).toBeInstanceOf(AbortSignal);
      expect(options.signal.aborted).toBe(false);
    });

    it("ends as TIMED_OUT without calling the LLM when the deadline has already passed (for example after queue retries)", async () => {
      h.run = { cvUploadId: "u1", status: "PENDING", createdAt: new Date(Date.now() - 200_000) };
      const d = deps(CV, {});
      expect(await runCvExtract({ uploadId: "u1" }, d)).toBe("COULD_NOT_READ");
      expect(d.llm.extractFields).not.toHaveBeenCalled();
      expect(h.run?.error).toBe("TIMED_OUT");
    });

    it("a late result never overwrites a run that was already closed", async () => {
      const out = { fields: [{ key: "currentRole", value: "Senior Platform Engineer", sourceExcerpt: "Senior Platform Engineer", confidence: 0.9 }] };
      const d = deps(CV, out);
      d.llm.extractFields.mockImplementationOnce(async () => {
        h.run = { ...(h.run as NonNullable<typeof h.run>), status: "COULD_NOT_READ", error: "TIMED_OUT" };
        return out;
      });
      await runCvExtract({ uploadId: "u1" }, d);
      expect(h.run?.status).toBe("COULD_NOT_READ");
      expect(h.run?.error).toBe("TIMED_OUT");
    });
  });
});
