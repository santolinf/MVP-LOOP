CREATE TABLE "FunnelTotal" (
    "month" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "device" TEXT NOT NULL,
    "reminderStep" INTEGER NOT NULL DEFAULT -1,
    "count" INTEGER NOT NULL,

    CONSTRAINT "FunnelTotal_pkey" PRIMARY KEY ("month","step","source","device","reminderStep")
);
