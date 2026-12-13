-- CreateEnum (idempotent)
DO $$ BEGIN
    CREATE TYPE "GrowthChannel" AS ENUM (
        'REDDIT',
        'HUGGING_FACE',
        'KAGGLE',
        'G2_CAPTERRA',
        'TRUSTPILOT',
        'STACK_OVERFLOW',
        'HACKER_NEWS',
        'GITHUB',
        'DEVTO'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- CreateEnum (idempotent)
DO $$ BEGIN
    CREATE TYPE "OpportunityStatus" AS ENUM (
        'DISCOVERED',
        'ANALYZED',
        'PENDING_APPROVAL',
        'APPROVED',
        'PUBLISHED',
        'REJECTED',
        'FAILED'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "growth_opportunities" (
    "id" TEXT NOT NULL,
    "channel" "GrowthChannel" NOT NULL,
    "external_id" TEXT,
    "url" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "author" TEXT,
    "language" TEXT NOT NULL DEFAULT 'en',
    "source_snippet" TEXT NOT NULL,
    "intent_score" INTEGER NOT NULL,
    "urgency" TEXT NOT NULL,
    "generated_answer" TEXT,
    "utm_url" TEXT,
    "status" "OpportunityStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "published_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "growth_opportunities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "growth_opportunities_external_id_key" ON "growth_opportunities"("external_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "growth_opportunities_channel_status_idx" ON "growth_opportunities"("channel", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "growth_opportunities_intent_score_idx" ON "growth_opportunities"("intent_score" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "growth_opportunities_created_at_idx" ON "growth_opportunities"("created_at" DESC);
