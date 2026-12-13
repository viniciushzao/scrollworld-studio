import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { executeCompleteRetentionPurge } from "@/lib/retention/purge-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isAuthorizedCron(request: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return false;
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const provided = authHeader.slice(7).trim();
  const digestA = createHash("sha256").update(provided).digest();
  const digestB = createHash("sha256").update(cronSecret).digest();
  return timingSafeEqual(digestA, digestB);
}

async function handleRetentionCron(request: NextRequest) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const summary = await executeCompleteRetentionPurge();
  const status = summary.failedModels.length > 0 ? 500 : 200;
  return NextResponse.json({ success: summary.failedModels.length === 0, summary }, { status });
}

export async function GET(request: NextRequest) {
  return handleRetentionCron(request);
}

export async function POST(request: NextRequest) {
  return handleRetentionCron(request);
}
