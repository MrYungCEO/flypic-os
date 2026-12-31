-- Error monitoring — persistent error log and alert state
CREATE TABLE IF NOT EXISTS "ErrorEvent" (
    "id" TEXT NOT NULL,
    "surface" TEXT NOT NULL,
    "level" TEXT NOT NULL DEFAULT 'error',
    "message" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "errorName" TEXT,
    "stack" TEXT,
    "userId" TEXT,
    "provider" TEXT,
    "model" TEXT,
    "eventType" TEXT,
    "endpoint" TEXT,
    "statusCode" INTEGER,
    "tags" JSONB NOT NULL DEFAULT '{}',
    "extras" JSONB NOT NULL DEFAULT '{}',
    "environment" TEXT,
    "release" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ErrorEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ErrorEvent_surface_createdAt_idx" ON "ErrorEvent"("surface", "createdAt");
CREATE INDEX IF NOT EXISTS "ErrorEvent_fingerprint_createdAt_idx" ON "ErrorEvent"("fingerprint", "createdAt");
CREATE INDEX IF NOT EXISTS "ErrorEvent_userId_createdAt_idx" ON "ErrorEvent"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "ErrorEvent_provider_createdAt_idx" ON "ErrorEvent"("provider", "createdAt");
CREATE INDEX IF NOT EXISTS "ErrorEvent_level_createdAt_idx" ON "ErrorEvent"("level", "createdAt");
CREATE INDEX IF NOT EXISTS "ErrorEvent_createdAt_idx" ON "ErrorEvent"("createdAt");

CREATE TABLE IF NOT EXISTS "MonitorAlert" (
    "id" TEXT NOT NULL,
    "rule" TEXT NOT NULL,
    "surface" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "severity" TEXT NOT NULL DEFAULT 'warning',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "count" INTEGER NOT NULL DEFAULT 0,
    "threshold" INTEGER NOT NULL DEFAULT 0,
    "windowMinutes" INTEGER NOT NULL DEFAULT 10,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastNotifiedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "acknowledgedBy" TEXT,
    "extras" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "MonitorAlert_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MonitorAlert_rule_status_key" ON "MonitorAlert"("rule", "status");
CREATE INDEX IF NOT EXISTS "MonitorAlert_status_lastSeenAt_idx" ON "MonitorAlert"("status", "lastSeenAt");
CREATE INDEX IF NOT EXISTS "MonitorAlert_surface_status_idx" ON "MonitorAlert"("surface", "status");
