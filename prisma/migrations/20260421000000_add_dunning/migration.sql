-- Dunning: failed-payment retry, recovery, and account suspension.
--
-- Adds suspension columns to User, plus three tables:
--   FailedPayment   — one row per unresolved charge failure (state machine)
--   DunningAttempt  — audit row per cron-driven retry step
--   DunningEmail    — audit row per notification sent

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "suspendedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "suspensionReason" TEXT,
  ADD COLUMN IF NOT EXISTS "dunningState" TEXT;

CREATE TABLE IF NOT EXISTS "FailedPayment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'whop',
    "providerPaymentId" TEXT,
    "providerMembershipId" TEXT,
    "planId" TEXT,
    "planName" TEXT,
    "amountCents" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 4,
    "nextRetryAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "firstFailedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "recoveryPaymentId" TEXT,
    "failureCode" TEXT,
    "failureMessage" TEXT,
    "rawWebhookData" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FailedPayment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "FailedPayment_userId_idx" ON "FailedPayment"("userId");
CREATE INDEX IF NOT EXISTS "FailedPayment_status_idx" ON "FailedPayment"("status");
CREATE INDEX IF NOT EXISTS "FailedPayment_nextRetryAt_idx" ON "FailedPayment"("nextRetryAt");
CREATE INDEX IF NOT EXISTS "FailedPayment_status_nextRetryAt_idx" ON "FailedPayment"("status", "nextRetryAt");
CREATE INDEX IF NOT EXISTS "FailedPayment_provider_idx" ON "FailedPayment"("provider");
CREATE INDEX IF NOT EXISTS "FailedPayment_createdAt_idx" ON "FailedPayment"("createdAt");

ALTER TABLE "FailedPayment"
  ADD CONSTRAINT "FailedPayment_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "DunningAttempt" (
    "id" TEXT NOT NULL,
    "failedPaymentId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "scheduledFor" TIMESTAMP(3) NOT NULL,
    "executedAt" TIMESTAMP(3),
    "outcome" TEXT NOT NULL DEFAULT 'pending',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DunningAttempt_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "DunningAttempt_failedPaymentId_idx" ON "DunningAttempt"("failedPaymentId");
CREATE INDEX IF NOT EXISTS "DunningAttempt_executedAt_idx" ON "DunningAttempt"("executedAt");

ALTER TABLE "DunningAttempt"
  ADD CONSTRAINT "DunningAttempt_failedPaymentId_fkey"
  FOREIGN KEY ("failedPaymentId") REFERENCES "FailedPayment"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "DunningEmail" (
    "id" TEXT NOT NULL,
    "failedPaymentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emailType" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'sent',
    "providerMessageId" TEXT,
    "error" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DunningEmail_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "DunningEmail_failedPaymentId_idx" ON "DunningEmail"("failedPaymentId");
CREATE INDEX IF NOT EXISTS "DunningEmail_userId_sentAt_idx" ON "DunningEmail"("userId", "sentAt");
CREATE INDEX IF NOT EXISTS "DunningEmail_emailType_idx" ON "DunningEmail"("emailType");

ALTER TABLE "DunningEmail"
  ADD CONSTRAINT "DunningEmail_failedPaymentId_fkey"
  FOREIGN KEY ("failedPaymentId") REFERENCES "FailedPayment"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
