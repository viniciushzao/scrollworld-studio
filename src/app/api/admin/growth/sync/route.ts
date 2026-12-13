import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getApprovedForLocalSync,
  markGrowthOpportunityPublished,
  upsertSyncedOpportunities,
} from "@/lib/db/growth-opportunity-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const channelEnum = z.enum([
  "REDDIT",
  "HUGGING_FACE",
  "KAGGLE",
  "G2_CAPTERRA",
  "TRUSTPILOT",
  "STACK_OVERFLOW",
  "HACKER_NEWS",
  "GITHUB",
  "DEVTO",
]);

const syncBodySchema = z.object({
  opportunities: z
    .array(
      z.object({
        externalId: z.string().min(2).max(160),
        channel: channelEnum,
        url: z.string().url().max(500),
        title: z.string().min(3).max(200),
        author: z.string().max(120).nullable().optional(),
        language: z.string().min(2).max(10),
        sourceSnippet: z.string().max(1200),
        intentScore: z.number().int().min(0).max(100),
        urgency: z.string().min(2).max(16),
        generatedAnswer: z.string().min(40).max(5000),
        utmUrl: z.string().url().max(500),
      })
    )
    .max(60)
    .optional(),
  results: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        success: z.boolean(),
        publishedUrl: z.string().url().max(500).optional(),
      })
    )
    .max(60)
    .optional(),
});

function verifyAgentSecret(request: NextRequest): boolean {
  const expected = process.env.AGENT_SECRET_KEY;
  const provided = request.headers.get("x-agent-secret");
  if (!expected || !provided) return false;
  const hashA = createHash("sha256").update(provided).digest();
  const hashB = createHash("sha256").update(expected).digest();
  return timingSafeEqual(hashA, hashB);
}

export async function GET(request: NextRequest) {
  if (!verifyAgentSecret(request)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const approved = await getApprovedForLocalSync(40);
  return NextResponse.json(
    { success: true, data: { approved } },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

export async function POST(request: NextRequest) {
  if (!verifyAgentSecret(request)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const raw = await request.json();
    const parsed = syncBodySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: "Invalid sync payload" }, { status: 400 });
    }

    const inserted = parsed.data.opportunities
      ? await upsertSyncedOpportunities(parsed.data.opportunities)
      : 0;

    let updatedResults = 0;
    if (parsed.data.results) {
      for (const r of parsed.data.results) {
        const res = await markGrowthOpportunityPublished(r.id, {
          success: r.success,
          publishedUrl: r.publishedUrl,
        });
        if (res) updatedResults += 1;
      }
    }

    const approved = await getApprovedForLocalSync(40);
    return NextResponse.json({
      success: true,
      data: { inserted, updatedResults, approved },
    });
  } catch (err) {
    console.error("[AdminGrowthSync] POST failed:", err);
    return NextResponse.json({ success: false, error: "Sync failed" }, { status: 500 });
  }
}
