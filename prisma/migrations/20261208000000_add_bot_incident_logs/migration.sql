-- CreateTable
CREATE TABLE IF NOT EXISTS "bot_incident_logs" (
    "id" TEXT NOT NULL,
    "session_hash" TEXT NOT NULL,
    "classification" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "probability" DOUBLE PRECISION NOT NULL,
    "score" INTEGER NOT NULL,
    "pathname" TEXT NOT NULL,
    "mp4_bytes" INTEGER NOT NULL DEFAULT 0,
    "reasons" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bot_incident_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "bot_incident_logs_created_at_idx" ON "bot_incident_logs"("created_at" DESC);
