-- AlterTable
ALTER TABLE "Contractor" ADD COLUMN "cvReminderStep" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "cvReminderSentAt" TIMESTAMPTZ,
ADD COLUMN "cvRemindersStoppedAt" TIMESTAMPTZ,
ADD COLUMN "cvUnreadableEmailedUploadId" TEXT;

-- AlterTable
ALTER TABLE "CvUploadLink" ADD COLUMN "reminderStep" INTEGER;
