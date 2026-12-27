import { prisma } from "@loop/db";
import { cvReading, cvStanding, type CvStanding } from "@loop/domain";

/** Where each contractor's CV stands, from the stored (virus-checked) uploads and how reading each one went. */
export async function standingsFor(contractorIds: string[], now = new Date()): Promise<Map<string, CvStanding & { latestUploadId: string | null; latestUploadedAt: Date | null }>> {
  const uploads = contractorIds.length
    ? await prisma.cvUpload.findMany({
        where: { contractorId: { in: contractorIds }, status: "READY" },
        orderBy: { createdAt: "desc" },
        select: { id: true, contractorId: true, createdAt: true, completedAt: true },
      })
    : [];
  const runs = uploads.length
    ? await prisma.extractionRun.findMany({
        where: { cvUploadId: { in: uploads.map((u) => u.id) } },
        select: { cvUploadId: true, status: true, error: true, createdAt: true },
      })
    : [];
  const byUpload = new Map(runs.map((r) => [r.cvUploadId, r]));
  return new Map(
    contractorIds.map((id) => {
      const own = uploads.filter((u) => u.contractorId === id);
      const standing = cvStanding(
        own.map((u) => {
          const run = byUpload.get(u.id) ?? null;
          // A retry restarts the run's clock.
          return cvReading(run, run?.createdAt ?? u.completedAt ?? u.createdAt, now);
        }),
      );
      return [id, { ...standing, latestUploadId: own[0]?.id ?? null, latestUploadedAt: own[0]?.createdAt ?? null }];
    }),
  );
}

export async function standingFor(contractorId: string, now = new Date()): Promise<CvStanding> {
  const s = (await standingsFor([contractorId], now)).get(contractorId);
  return { state: s?.state ?? "NONE", problem: s?.problem ?? null };
}
