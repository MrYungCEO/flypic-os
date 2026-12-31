-- CreateTable StatusService
CREATE TABLE "StatusService" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "group" TEXT,
    "probeKind" TEXT NOT NULL DEFAULT 'manual',
    "probeTarget" TEXT,
    "status" TEXT NOT NULL DEFAULT 'operational',
    "isPublic" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "lastCheckAt" TIMESTAMP(3),
    "lastCheckMs" INTEGER,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StatusService_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StatusService_key_key" ON "StatusService"("key");
CREATE INDEX "StatusService_isPublic_sortOrder_idx" ON "StatusService"("isPublic", "sortOrder");

-- CreateTable StatusCheck
CREATE TABLE "StatusCheck" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "latencyMs" INTEGER,
    "statusCode" INTEGER,
    "error" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StatusCheck_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StatusCheck_serviceId_checkedAt_idx" ON "StatusCheck"("serviceId", "checkedAt");
CREATE INDEX "StatusCheck_checkedAt_idx" ON "StatusCheck"("checkedAt");
ALTER TABLE "StatusCheck" ADD CONSTRAINT "StatusCheck_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "StatusService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable Incident
CREATE TABLE "Incident" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "impact" TEXT NOT NULL DEFAULT 'minor',
    "status" TEXT NOT NULL DEFAULT 'investigating',
    "isMaintenance" BOOLEAN NOT NULL DEFAULT false,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "scheduledFor" TIMESTAMP(3),
    "scheduledUntil" TIMESTAMP(3),
    "createdByEmail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Incident_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Incident_status_startedAt_idx" ON "Incident"("status", "startedAt");
CREATE INDEX "Incident_startedAt_idx" ON "Incident"("startedAt");

-- CreateTable IncidentService
CREATE TABLE "IncidentService" (
    "incidentId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    CONSTRAINT "IncidentService_pkey" PRIMARY KEY ("incidentId", "serviceId")
);
CREATE INDEX "IncidentService_serviceId_idx" ON "IncidentService"("serviceId");
ALTER TABLE "IncidentService" ADD CONSTRAINT "IncidentService_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IncidentService" ADD CONSTRAINT "IncidentService_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "StatusService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable IncidentUpdate
CREATE TABLE "IncidentUpdate" (
    "id" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "authorEmail" TEXT,
    "notifySubscribers" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IncidentUpdate_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "IncidentUpdate_incidentId_createdAt_idx" ON "IncidentUpdate"("incidentId", "createdAt");
ALTER TABLE "IncidentUpdate" ADD CONSTRAINT "IncidentUpdate_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable StatusSubscriber
CREATE TABLE "StatusSubscriber" (
    "id" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'email',
    "address" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "verifyToken" TEXT,
    "unsubscribeToken" TEXT NOT NULL,
    "serviceKeys" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMP(3),
    "lastNotifiedAt" TIMESTAMP(3),
    CONSTRAINT "StatusSubscriber_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StatusSubscriber_verifyToken_key" ON "StatusSubscriber"("verifyToken");
CREATE UNIQUE INDEX "StatusSubscriber_unsubscribeToken_key" ON "StatusSubscriber"("unsubscribeToken");
CREATE UNIQUE INDEX "StatusSubscriber_channel_address_key" ON "StatusSubscriber"("channel", "address");
CREATE INDEX "StatusSubscriber_verified_idx" ON "StatusSubscriber"("verified");

-- CreateTable StatusNotification
CREATE TABLE "StatusNotification" (
    "id" TEXT NOT NULL,
    "subscriberId" TEXT NOT NULL,
    "incidentId" TEXT,
    "updateId" TEXT,
    "channel" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "subject" TEXT,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StatusNotification_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StatusNotification_subscriberId_createdAt_idx" ON "StatusNotification"("subscriberId", "createdAt");
CREATE INDEX "StatusNotification_incidentId_idx" ON "StatusNotification"("incidentId");
