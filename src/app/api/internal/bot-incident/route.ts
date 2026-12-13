import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { recordBotIncidentToDb } from "@/lib/db/bot-defense-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 4096;
const MAX_WRITES_PER_SEC = 30;
let writeWindowSec = 0;
let writeWindowCount = 0;

const incidentSchema = z.object({
  sessionHash: z.string().min(4).max(64),
  classification: z.enum([
    "VERIFIED_SEO_BOT",
    "HUMAN",
    "GRAY_ZONE",
    "MALICIOUS_BOT",
    "SCANNER_PROBE",
  ]),
  decision: z.enum(["allow", "throttle", "tarpit", "block"]),
  probability: z.number().min(0).max(1),
  score: z.number().int().min(0).max(100),
  pathname: z.string().min(1).max(256),
  mp4Bytes: z.number().int().min(0).max(2_147_483_647),
  reasons: z.array(z.string().max(200)).max(8),
});

function constantTimeSha256Compare(
  provided: string | null,
  expected: string | undefined
): boolean {
  if (!provided || !expected) return false;
  const digestA = createHash("sha256").update(provided).digest();
  const digestB = createHash("sha256").update(expected).digest();
  return timingSafeEqual(digestA, digestB);
}

function isAuthorizedIngest(request: NextRequest): boolean {
  const dedicatedSecret = process.env.BOT_INCIDENT_INGEST_SECRET;
  if (dedicatedSecret) {
    const provided =
      request.headers.get("x-bot-incident-secret") ||
      request.headers.get("x-internal-secret");
    return constantTimeSha256Compare(provided, dedicatedSecret);
  }
  return constantTimeSha256Compare(
    request.headers.get("x-internal-secret"),
    process.env.INTERNAL_API_SECRET
  );
}

function allowWriteBudget(): boolean {
  const nowSec = Math.floor(Date.now() / 1000);
  if (nowSec !== writeWindowSec) {
    writeWindowSec = nowSec;
    writeWindowCount = 0;
  }
  if (writeWindowCount >= MAX_WRITES_PER_SEC) {
    return false;
  }
  writeWindowCount += 1;
  return true;
}

export async function POST(request: NextRequest) {
  if (!isAuthorizedIngest(request)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const contentLen = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(contentLen) && contentLen > MAX_BODY_BYTES) {
    return NextResponse.json({ success: false, error: "Payload Too Large" }, { status: 413 });
  }

  if (!allowWriteBudget()) {
    return NextResponse.json({ success: false, error: "Too Many Requests" }, { status: 429 });
  }

  try {
    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
      return NextResponse.json({ success: false, error: "Payload Too Large" }, { status: 413 });
    }

    const parsed = incidentSchema.safeParse(JSON.parse(rawText));
    if (!parsed.success) {
      return NextResponse.json({ success: false }, { status: 400 });
    }

    const persisted = await recordBotIncidentToDb(parsed.data);
    if (!persisted) {
      return NextResponse.json(
        { success: false, error: "Database unavailable" },
        { status: 503 }
      );
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false }, { status: 400 });
  }
}
