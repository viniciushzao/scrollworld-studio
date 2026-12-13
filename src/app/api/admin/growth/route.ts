import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticateUserFromRequest } from "@/lib/security/auth";
import {
  countPublishedTodayByChannel,
  getGrowthOpportunityById,
  GrowthStatusName,
  listGrowthOpportunities,
  markGrowthOpportunityPublished,
  updateGrowthOpportunityDecision,
} from "@/lib/db/growth-opportunity-repository";
import {
  GrowthChannelName,
  publishGrowthDirectlyFromServer,
} from "@/lib/growth/direct-publishers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAILY_DIRECT_CAPS: Partial<Record<GrowthChannelName, number>> = {
  DEVTO: 3,
  GITHUB: 3,
  HUGGING_FACE: 2,
};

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

const statusEnum = z.enum([
  "DISCOVERED",
  "ANALYZED",
  "PENDING_APPROVAL",
  "APPROVED",
  "PUBLISHED",
  "REJECTED",
  "FAILED",
]);

const patchSchema = z.object({
  id: z.string().min(1).max(120),
  status: z.enum(["APPROVED", "REJECTED", "PENDING_APPROVAL"]),
  generatedAnswer: z.string().min(80).max(5000).optional(),
  publishNow: z.boolean().optional(),
});

async function requireAdmin(request: NextRequest): Promise<NextResponse | null> {
  const user = await authenticateUserFromRequest(request.headers, request.cookies);
  if (!user || user.role === "GUEST") {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  if (user.role !== "ADMIN") {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }
  return null;
}

export async function GET(request: NextRequest) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const { searchParams } = new URL(request.url);
  const rawStatus = searchParams.get("status");
  const rawChannel = searchParams.get("channel");
  const parsedStatus = rawStatus ? statusEnum.safeParse(rawStatus) : null;
  const parsedChannel = rawChannel ? channelEnum.safeParse(rawChannel) : null;

  const data = await listGrowthOpportunities({
    status: parsedStatus?.success ? (parsedStatus.data as GrowthStatusName) : undefined,
    channel: parsedChannel?.success ? (parsedChannel.data as GrowthChannelName) : undefined,
    limit: 80,
  });

  return NextResponse.json(
    { success: true, data },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

export async function PATCH(request: NextRequest) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    const raw = await request.json();
    const parsed = patchSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const existing = await getGrowthOpportunityById(parsed.data.id);
    if (!existing) {
      return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
    }
    if (existing.status === "PUBLISHED") {
      return NextResponse.json(
        { success: false, error: "Opportunity already published." },
        { status: 409 }
      );
    }

    const updated = await updateGrowthOpportunityDecision(
      parsed.data.id,
      parsed.data.status,
      parsed.data.generatedAnswer
    );
    if (!updated) {
      return NextResponse.json(
        { success: false, error: "Database unavailable for update." },
        { status: 503 }
      );
    }

    const shouldPublishDirect =
      parsed.data.status === "APPROVED" &&
      parsed.data.publishNow !== false &&
      (updated.channel === "DEVTO" ||
        updated.channel === "GITHUB" ||
        updated.channel === "HUGGING_FACE");

    if (!shouldPublishDirect) {
      return NextResponse.json({
        success: true,
        data: updated,
        directPublish: { attempted: false, queuedForLocalSync: parsed.data.status === "APPROVED" },
      });
    }

    const dailyCap = DAILY_DIRECT_CAPS[updated.channel] ?? 2;
    const sentToday = await countPublishedTodayByChannel(updated.channel);
    if (sentToday >= dailyCap) {
      return NextResponse.json({
        success: true,
        data: updated,
        directPublish: {
          attempted: false,
          queuedForLocalSync: true,
          message: `Daily cap (${sentToday}/${dailyCap}) reached for ${updated.channel}; kept as APPROVED for next day.`,
        },
      });
    }

    const pubResult = await publishGrowthDirectlyFromServer({
      id: updated.id,
      channel: updated.channel,
      title: updated.title,
      bodyText: updated.generatedAnswer || updated.sourceSnippet,
      utmUrl: updated.utmUrl || "https://orbitflow.space/?utm_source=parasite_seo",
    });

    if (pubResult.success) {
      const publishedItem = await markGrowthOpportunityPublished(updated.id, {
        success: true,
        publishedUrl: pubResult.publishedUrl,
      });
      return NextResponse.json({
        success: true,
        data: publishedItem ?? updated,
        directPublish: {
          attempted: true,
          success: true,
          publishedUrl: pubResult.publishedUrl,
        },
      });
    }

    if (pubResult.requiresLocalSync) {
      return NextResponse.json({
        success: true,
        data: updated,
        directPublish: {
          attempted: false,
          queuedForLocalSync: true,
          message: pubResult.error,
        },
      });
    }

    const failedItem = await markGrowthOpportunityPublished(updated.id, { success: false });
    return NextResponse.json({
      success: true,
      data: failedItem ?? updated,
      directPublish: {
        attempted: true,
        success: false,
        error: pubResult.error,
      },
    });
  } catch (err) {
    console.error("[AdminGrowthAPI] PATCH failed:", err);
    return NextResponse.json(
      { success: false, error: "Failed to update growth opportunity." },
      { status: 500 }
    );
  }
}
