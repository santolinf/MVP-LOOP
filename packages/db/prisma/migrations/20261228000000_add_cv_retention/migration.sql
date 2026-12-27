-- The default also stamps existing accounts, so their 30 days start when this is released.
ALTER TABLE "Contractor" ADD COLUMN "cvRetentionFrom" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Contractor" ADD COLUMN "cvDeletionWarnedAt" TIMESTAMPTZ;
