-- AlterTable
ALTER TABLE "Contractor" ADD COLUMN "cvDeferredAt" TIMESTAMPTZ,
ADD COLUMN "goLiveRequestedAt" TIMESTAMPTZ;

-- CreateTable
CREATE TABLE "CvUploadLink" (
    "id" TEXT NOT NULL,
    "contractorId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CvUploadLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CvUploadLink_tokenHash_key" ON "CvUploadLink"("tokenHash");

-- CreateIndex
CREATE INDEX "CvUploadLink_contractorId_idx" ON "CvUploadLink"("contractorId");
