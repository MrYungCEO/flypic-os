-- CreateTable
CREATE TABLE "LocalWorker" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "machineId" TEXT NOT NULL,
    "name" TEXT,
    "platform" TEXT,
    "appVersion" TEXT,
    "models" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'online',
    "comfyuiUp" BOOLEAN NOT NULL DEFAULT false,
    "gpu" JSONB,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LocalWorker_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LocalWorker_userId_machineId_key" ON "LocalWorker"("userId", "machineId");

-- CreateIndex
CREATE INDEX "LocalWorker_userId_lastSeenAt_idx" ON "LocalWorker"("userId", "lastSeenAt");
