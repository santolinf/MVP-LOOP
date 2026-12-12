-- One reminder may now go out on several channels and devices, still at most once on each.
ALTER TABLE "Message" ADD COLUMN "deviceKey" TEXT NOT NULL DEFAULT '';
DROP INDEX "Message_reminderId_key";
CREATE UNIQUE INDEX "Message_reminderId_channel_deviceKey_key" ON "Message"("reminderId", "channel", "deviceKey");

-- The contractor's own push switch.
ALTER TABLE "Contractor" ADD COLUMN "pushRemindersEnabled" BOOLEAN NOT NULL DEFAULT true;
