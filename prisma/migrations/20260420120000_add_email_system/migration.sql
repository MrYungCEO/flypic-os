-- Email lifecycle columns on User
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "emailPreferences" JSONB,
  ADD COLUMN IF NOT EXISTS "lastLowCreditThreshold" INTEGER,
  ADD COLUMN IF NOT EXISTS "lastWeeklySummaryAt" TIMESTAMP(3);

-- Transactional email queue
CREATE TABLE IF NOT EXISTS "EmailLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "email" TEXT NOT NULL,
    "template" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "provider" TEXT,
    "providerMessageId" TEXT,
    "lastError" TEXT,
    "payload" JSONB NOT NULL,
    "scheduledFor" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "EmailLog_status_scheduledFor_idx" ON "EmailLog"("status", "scheduledFor");
CREATE INDEX IF NOT EXISTS "EmailLog_userId_createdAt_idx" ON "EmailLog"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "EmailLog_template_idx" ON "EmailLog"("template");
CREATE INDEX IF NOT EXISTS "EmailLog_email_idx" ON "EmailLog"("email");

ALTER TABLE "EmailLog"
  ADD CONSTRAINT "EmailLog_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
