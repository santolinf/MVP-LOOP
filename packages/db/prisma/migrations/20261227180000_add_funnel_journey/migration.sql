-- AlterTable
ALTER TABLE "PendingRegistration" ADD COLUMN "journeyId" TEXT;

-- CreateTable
CREATE TABLE "FunnelJourney" (
    "id" TEXT NOT NULL,
    "visitorId" TEXT,
    "contractorId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "device" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "linkOpenedAt" TIMESTAMPTZ,
    "detailsSavedAt" TIMESTAMPTZ,
    "emailVerifiedAt" TIMESTAMPTZ,
    "cvUploadedAt" TIMESTAMPTZ,
    "cvDeferredAt" TIMESTAMPTZ,
    "cvAddedLaterAt" TIMESTAMPTZ,
    "reminderStep" INTEGER,
    "completedAt" TIMESTAMPTZ,
    "liveAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FunnelJourney_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FunnelJourney_visitorId_key" ON "FunnelJourney"("visitorId");
CREATE UNIQUE INDEX "FunnelJourney_contractorId_key" ON "FunnelJourney"("contractorId");
CREATE INDEX "FunnelJourney_createdAt_idx" ON "FunnelJourney"("createdAt");
