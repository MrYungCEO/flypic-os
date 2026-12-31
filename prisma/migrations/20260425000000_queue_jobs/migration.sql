-- Generation queue: extend the Job table to act as a durable per-user queue
-- with per-plan concurrency + rate limits enforced via DB counts.

ALTER TABLE "Job"
  ADD COLUMN IF NOT EXISTS "priority"        INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "params"          JSONB,
  ADD COLUMN IF NOT EXISTS "resultUrl"       TEXT,
  ADD COLUMN IF NOT EXISTS "resultText"      TEXT,
  ADD COLUMN IF NOT EXISTS "resultScenarios" JSONB,
  ADD COLUMN IF NOT EXISTS "error"           TEXT,
  ADD COLUMN IF NOT EXISTS "errorCode"       TEXT,
  ADD COLUMN IF NOT EXISTS "attempts"        INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "startedAt"       TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "finishedAt"      TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Job_userId_status_idx"
  ON "Job" ("userId", "status");

CREATE INDEX IF NOT EXISTS "Job_status_priority_createdAt_idx"
  ON "Job" ("status", "priority", "createdAt");
