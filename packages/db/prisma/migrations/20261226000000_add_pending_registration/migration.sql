-- Account-first registration (issue #41): what was typed before the email code is accepted. Held apart from
-- "Contractor" so unverified data never takes an email or mobile, or appears in reminders, referrals or Admin.
CREATE TABLE "PendingRegistration" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "marketingOptIn" BOOLEAN NOT NULL DEFAULT false,
    "termsVersion" TEXT NOT NULL,
    "termsAcceptedAt" TIMESTAMPTZ NOT NULL,
    "eligibilityDeclared" BOOLEAN NOT NULL DEFAULT false,
    "referralCode" TEXT,
    "reminderSentAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingRegistration_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PendingRegistration_email_key" ON "PendingRegistration"("email");
CREATE INDEX "PendingRegistration_createdAt_idx" ON "PendingRegistration"("createdAt");
