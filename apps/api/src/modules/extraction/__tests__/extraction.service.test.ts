import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  created: [] as Array<Record<string, unknown>>,
  version: null as null | { versionNumber: number },
  upload: { id: "u1", status: "READY", contractorId: "c9", createdAt: new Date(), completedAt: new Date() } as Record<string, unknown>,
  run: null as null | Record<string, unknown>,
  retriesUsed: 0,
  uploadWrite: vi.fn(async () => ({})),
  updateMany: vi.fn(async () => ({ count: 1 })),
  runCreate: vi.fn(async () => ({})),
}));

vi.mock("@loop/db", () => ({
  prisma: {
    cvUpload: { findFirst: vi.fn(async () => h.upload), update: h.uploadWrite, updateMany: h.uploadWrite, delete: h.uploadWrite, deleteMany: h.uploadWrite },
    auditEvent: { count: vi.fn(async () => h.retriesUsed) },
    cvVersion: { findUnique: vi.fn(async () => h.version) },
    extractionRun: {
      findUnique: vi.fn(async () => h.run),
      updateMany: h.updateMany,
      create: h.runCreate,
    },
    confirmedProfileField: {
      findUnique: vi.fn(async () => null),
      upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => {
        h.created.push(create);
        return { id: "c1", value: create.value, edited: create.edited };
      }),
    },
  },
}));

const { ExtractionService } = await import("../extraction.service.js");
const audit = { record: vi.fn(async () => undefined) };
const jobs = { send: vi.fn(async () => undefined) };
const svc = new ExtractionService(audit as never, jobs as never, { EXTRACTION_DEADLINE_MS: 90_000, EXTRACTION_MANUAL_RETRIES: 3 });

const READY_RUN = {
  id: "r1",
  status: "READY",
  createdAt: new Date(),
  fields: [{ id: "f1", key: "headline", value: "Senior Dev", sourceExcerpt: "Senior Dev", confidence: 0.9 }],
};

beforeEach(() => {
  h.created.length = 0;
  h.version = null;
  h.run = { ...READY_RUN };
  h.upload = { id: "u1", status: "READY", contractorId: "c9", createdAt: new Date(), completedAt: new Date() };
  h.retriesUsed = 0;
  h.updateMany.mockClear();
  h.uploadWrite.mockClear();
  h.updateMany.mockImplementation(async () => ({ count: 1 }));
  h.runCreate.mockClear();
  audit.record.mockClear();
  jobs.send.mockClear();
});

describe("ExtractionService.confirmField", () => {
  it("stores a draft owner's confirmation against the draft, not a contractor", async () => {
    const out = await svc.confirmField({ draftId: "d1" }, "u1", "f1", undefined);
    expect(h.created[0]).toMatchObject({ contractorId: null, draftId: "d1", value: "Senior Dev", edited: false });
    expect(out.confirmedValue).toBe("Senior Dev");
    expect(out.suggestedValue).toBe("Senior Dev");
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ actorId: undefined }));
  });

  it("stores a signed-in contractor's edit against the contractor and marks it edited", async () => {
    await svc.confirmField({ contractorId: "c9" }, "u1", "f1", "Lead Dev");
    expect(h.created[0]).toMatchObject({ contractorId: "c9", draftId: null, value: "Lead Dev", edited: true });
  });

  it("lets the first CV through the normal review", async () => {
    h.version = { versionNumber: 1 };
    await svc.confirmField({ contractorId: "c9" }, "u1", "f1", undefined);
    expect(h.created).toHaveLength(1);
  });

  it("refuses to write confirmed data straight from a replacement CV (A5)", async () => {
    h.version = { versionNumber: 2 };
    await expect(svc.confirmField({ contractorId: "c9" }, "u1", "f1", undefined)).rejects.toThrow("Review the changes");
    expect(h.created).toHaveLength(0);
  });
});

describe("ExtractionService.getReview failure states (Phase 4A.3)", () => {
  const failed = (error: string | null) => ({ id: "r1", status: "COULD_NOT_READ", error, fields: [], createdAt: new Date() });

  it.each([
    ["TIMED_OUT", "TIMED_OUT", true],
    ["AI_UNAVAILABLE", "AI_UNAVAILABLE", true],
    ["RETRIES_EXHAUSTED", "AI_UNAVAILABLE", true],
    ["NO_FIELDS", "NO_FIELDS", true],
    ["ENCRYPTED", "UNREADABLE", false],
  ])("%s is reported as %s (retryable %s)", async (error, reason, retryable) => {
    h.run = failed(error);
    expect(await svc.getReview({ contractorId: "c9" }, "u1")).toMatchObject({ status: "COULD_NOT_READ", reason, retryable, retriesLeft: 3 });
  });

  it("is no longer retryable once the manual retries are used up", async () => {
    h.run = failed("TIMED_OUT");
    h.retriesUsed = 3;
    expect(await svc.getReview({ contractorId: "c9" }, "u1")).toMatchObject({ retryable: false, retriesLeft: 0 });
  });

  it("keeps a young PENDING run pending", async () => {
    h.run = { id: "r1", status: "PENDING", createdAt: new Date(Date.now() - 30_000), fields: [] };
    expect(await svc.getReview({ contractorId: "c9" }, "u1")).toEqual({ uploadId: "u1", status: "PENDING", fields: [], waitMs: 150_000 });
  });

  it("reports a run that is still PENDING long after the deadline as timed out, so the screen never hangs", async () => {
    h.run = { id: "r1", status: "PENDING", createdAt: new Date(Date.now() - 200_000), fields: [] };
    expect(await svc.getReview({ contractorId: "c9" }, "u1")).toMatchObject({ status: "COULD_NOT_READ", reason: "TIMED_OUT", retryable: true });
  });

  it("treats a missing run for an old READY upload (job never queued) as timed out too", async () => {
    h.run = null;
    h.upload = { ...h.upload, completedAt: new Date(Date.now() - 300_000) };
    expect(await svc.getReview({ contractorId: "c9" }, "u1")).toMatchObject({ reason: "TIMED_OUT" });
  });
});

describe("ExtractionService.retry", () => {
  const failedRun = (error: string) => ({ id: "r1", status: "COULD_NOT_READ", error, fields: [], createdAt: new Date(Date.now() - 100_000) });

  it("resets a failed run to PENDING, queues one job keyed by the upload and audits it, without touching the stored CV", async () => {
    h.run = failedRun("TIMED_OUT");
    const out = await svc.retry({ contractorId: "c9" }, "u1");
    expect(h.updateMany).toHaveBeenCalledWith({
      where: { id: "r1", status: "COULD_NOT_READ" },
      data: expect.objectContaining({ status: "PENDING", error: null, completedAt: null }),
    });
    expect(jobs.send).toHaveBeenCalledWith("cv.extract", { uploadId: "u1" }, expect.objectContaining({ singletonKey: "u1" }));
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ entityType: "CvUpload", entityId: "u1", action: "EXTRACTION_RETRIED" }));
    expect(out.uploadId).toBe("u1");
  });

  it("never writes to the stored CV or the contractor's confirmed values (the original CV is preserved)", async () => {
    h.run = failedRun("TIMED_OUT");
    await svc.retry({ contractorId: "c9" }, "u1");
    expect(h.uploadWrite).not.toHaveBeenCalled();
    expect(h.created).toHaveLength(0);
  });

  it("works for an anonymous draft owner", async () => {
    h.run = failedRun("AI_UNAVAILABLE");
    await svc.retry({ draftId: "d1" }, "u1");
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ actorId: undefined }));
    expect(jobs.send).toHaveBeenCalledOnce();
  });

  it("can restart a run that is stuck PENDING past the deadline", async () => {
    h.run = { id: "r1", status: "PENDING", createdAt: new Date(Date.now() - 200_000), fields: [] };
    await svc.retry({ contractorId: "c9" }, "u1");
    expect(jobs.send).toHaveBeenCalledOnce();
  });

  it("creates the run when none exists and the upload is stuck", async () => {
    h.run = null;
    h.upload = { ...h.upload, completedAt: new Date(Date.now() - 300_000) };
    await svc.retry({ contractorId: "c9" }, "u1");
    expect(h.runCreate).toHaveBeenCalledOnce();
    expect(jobs.send).toHaveBeenCalledOnce();
  });

  it.each([
    ["a run still in progress", { id: "r1", status: "PENDING", createdAt: new Date(), fields: [] }],
    ["a successful run", { id: "r1", status: "READY", createdAt: new Date(), fields: [] }],
    ["an unreadable file", failedRun("ENCRYPTED")],
  ])("refuses to retry %s", async (_n, run) => {
    h.run = run;
    await expect(svc.retry({ contractorId: "c9" }, "u1")).rejects.toThrow("cannot be retried");
    expect(jobs.send).not.toHaveBeenCalled();
  });

  it("refuses once the manual retries are used up (HTTP 429)", async () => {
    h.run = failedRun("TIMED_OUT");
    h.retriesUsed = 3;
    await expect(svc.retry({ contractorId: "c9" }, "u1")).rejects.toMatchObject({ status: 429 });
    expect(jobs.send).not.toHaveBeenCalled();
  });

  it("a second quick press loses the conditional reset and queues nothing", async () => {
    h.run = failedRun("TIMED_OUT");
    h.updateMany.mockImplementationOnce(async () => ({ count: 0 }));
    await expect(svc.retry({ contractorId: "c9" }, "u1")).rejects.toThrow("already being read");
    expect(jobs.send).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it("refuses an upload that is not READY yet", async () => {
    h.upload = { ...h.upload, status: "SCANNING" };
    await expect(svc.retry({ contractorId: "c9" }, "u1")).rejects.toThrow("not ready");
  });
});
