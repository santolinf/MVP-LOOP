import { prisma } from "@loop/db";
import { cvReading, cvStanding, type CvStanding } from "@loop/domain";

/** Where a contractor's CV stands, from the stored (virus-checked) uploads and how reading each one went. */
export async function standingFor(contractorId: string, now = new Date()): Promise<CvStanding> {
  const uploads = await prisma.cvUpload.findMany({
    where: { contractorId, status: "READY" },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true, completedAt: true },
  });
  if (uploads.length === 0) return cvStanding([]);
  const runs = await prisma.extractionRun.findMany({
    where: { cvUploadId: { in: uploads.map((u) => u.id) } },
    select: { cvUploadId: true, status: true, error: true, createdAt: true },
  });
  const byUpload = new Map(runs.map((r) => [r.cvUploadId, r]));
  return cvStanding(
    uploads.map((u) => {
      const run = byUpload.get(u.id) ?? null;
      // A retry restarts the run's clock.
      return cvReading(run, run?.createdAt ?? u.completedAt ?? u.createdAt, now);
    }),
  );
}
