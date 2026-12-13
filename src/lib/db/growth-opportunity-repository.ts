import * as fs from "node:fs";
import * as path from "node:path";
import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";
import type { GrowthChannelName } from "@/lib/growth/direct-publishers";

export type GrowthStatusName =
  | "DISCOVERED"
  | "ANALYZED"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "PUBLISHED"
  | "REJECTED"
  | "FAILED";

export interface GrowthOpportunityDTO {
  id: string;
  channel: GrowthChannelName;
  externalId: string | null;
  url: string;
  title: string;
  author: string | null;
  language: string;
  sourceSnippet: string;
  intentScore: number;
  urgency: string;
  generatedAnswer: string | null;
  utmUrl: string | null;
  status: GrowthStatusName;
  publishedAtIso: string | null;
  createdAtIso: string;
}

export interface GrowthDashboardPayload {
  counts: {
    pending: number;
    approved: number;
    published: number;
    rejected: number;
    total: number;
  };
  items: GrowthOpportunityDTO[];
}

export interface UpsertGrowthOpportunityInput {
  externalId: string;
  channel: GrowthChannelName;
  url: string;
  title: string;
  author?: string | null;
  language: string;
  sourceSnippet: string;
  intentScore: number;
  urgency: string;
  generatedAnswer: string;
  utmUrl: string;
}

interface PrismaGrowthRow {
  id: string;
  channel: GrowthChannelName;
  externalId: string | null;
  url: string;
  title: string;
  author: string | null;
  language: string;
  sourceSnippet: string;
  intentScore: number;
  urgency: string;
  generatedAnswer: string | null;
  utmUrl: string | null;
  status: GrowthStatusName;
  publishedAt: Date | null;
  createdAt: Date;
}

const LOCAL_QUEUE_FALLBACK = path.resolve(
  process.cwd(),
  "local-agent-server",
  "data",
  "growth-approval-queue.json"
);

function mapRow(row: PrismaGrowthRow): GrowthOpportunityDTO {
  return {
    id: row.id,
    channel: row.channel,
    externalId: row.externalId,
    url: row.url,
    title: row.title,
    author: row.author,
    language: row.language,
    sourceSnippet: row.sourceSnippet,
    intentScore: row.intentScore,
    urgency: row.urgency,
    generatedAnswer: row.generatedAnswer,
    utmUrl: row.utmUrl,
    status: row.status,
    publishedAtIso: row.publishedAt ? new Date(row.publishedAt).toISOString() : null,
    createdAtIso: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
  };
}

function readLocalFallbackItems(): GrowthOpportunityDTO[] {
  try {
    if (!fs.existsSync(LOCAL_QUEUE_FALLBACK)) return [];
    const raw = JSON.parse(fs.readFileSync(LOCAL_QUEUE_FALLBACK, "utf8")) as Array<{
      id: string;
      bodyText: string;
      utmUrl: string;
      status: GrowthStatusName;
      createdAtIso: string;
      publishedUrl?: string;
      opportunity: {
        channel: GrowthChannelName;
        externalId: string;
        url: string;
        title: string;
        snippet: string;
        author?: string;
        language: string;
        intentScore: number;
        urgency: string;
      };
    }>;
    if (!Array.isArray(raw)) return [];
    return raw.map((item) => ({
      id: item.id,
      channel: item.opportunity.channel,
      externalId: item.opportunity.externalId,
      url: item.publishedUrl || item.opportunity.url,
      title: item.opportunity.title,
      author: item.opportunity.author ?? null,
      language: item.opportunity.language,
      sourceSnippet: item.opportunity.snippet,
      intentScore: item.opportunity.intentScore,
      urgency: item.opportunity.urgency,
      generatedAnswer: item.bodyText,
      utmUrl: item.utmUrl,
      status: item.status,
      publishedAtIso: item.status === "PUBLISHED" ? item.createdAtIso : null,
      createdAtIso: item.createdAtIso,
    }));
  } catch {
    return [];
  }
}

export async function listGrowthOpportunities(filters?: {
  status?: GrowthStatusName;
  channel?: GrowthChannelName;
  limit?: number;
}): Promise<GrowthDashboardPayload> {
  const safeLimit = Math.min(100, Math.max(1, filters?.limit ?? 60));

  if (isDatabaseConfigured()) {
    try {
      const where: Record<string, unknown> = {};
      if (filters?.status) where.status = filters.status;
      if (filters?.channel) where.channel = filters.channel;

      const [grouped, rows] = (await Promise.all([
        prisma.growthOpportunity.groupBy({
          by: ["status"],
          _count: { _all: true },
        }),
        prisma.growthOpportunity.findMany({
          where,
          orderBy: [{ intentScore: "desc" }, { createdAt: "desc" }],
          take: safeLimit,
        }),
      ])) as [Array<{ status: GrowthStatusName; _count: { _all: number } }>, PrismaGrowthRow[]];

      const counts = { pending: 0, approved: 0, published: 0, rejected: 0, total: 0 };
      for (const g of grouped) {
        counts.total += g._count._all;
        if (g.status === "PENDING_APPROVAL") counts.pending += g._count._all;
        if (g.status === "APPROVED") counts.approved += g._count._all;
        if (g.status === "PUBLISHED") counts.published += g._count._all;
        if (g.status === "REJECTED") counts.rejected += g._count._all;
      }
      return { counts, items: rows.map(mapRow) };
    } catch (err) {
      console.error("[GrowthOpportunityRepository] DB list failed:", err);
    }
  }

  const allLocal = readLocalFallbackItems();
  const counts = {
    pending: allLocal.filter((i) => i.status === "PENDING_APPROVAL").length,
    approved: allLocal.filter((i) => i.status === "APPROVED").length,
    published: allLocal.filter((i) => i.status === "PUBLISHED").length,
    rejected: allLocal.filter((i) => i.status === "REJECTED").length,
    total: allLocal.length,
  };
  const filtered = allLocal
    .filter((i) => (!filters?.status || i.status === filters.status))
    .filter((i) => (!filters?.channel || i.channel === filters.channel))
    .slice(0, safeLimit);

  return { counts, items: filtered };
}

export async function getGrowthOpportunityById(id: string): Promise<GrowthOpportunityDTO | null> {
  if (!isDatabaseConfigured()) {
    return readLocalFallbackItems().find((i) => i.id === id) ?? null;
  }
  const row = (await prisma.growthOpportunity.findUnique({ where: { id } })) as PrismaGrowthRow | null;
  return row ? mapRow(row) : null;
}

export async function countPublishedTodayByChannel(channel: GrowthChannelName): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  const startOfUtcDay = new Date();
  startOfUtcDay.setUTCHours(0, 0, 0, 0);
  const count = (await prisma.growthOpportunity.count({
    where: {
      channel,
      status: "PUBLISHED",
      publishedAt: { gte: startOfUtcDay },
    },
  })) as number;
  return count;
}

export async function upsertSyncedOpportunities(
  items: UpsertGrowthOpportunityInput[]
): Promise<number> {
  if (!isDatabaseConfigured() || items.length === 0) return 0;
  let inserted = 0;
  for (const item of items) {
    try {
      const existing = (await prisma.growthOpportunity.findUnique({
        where: { externalId: item.externalId },
        select: { id: true },
      })) as { id: string } | null;
      if (existing) continue;

      await prisma.growthOpportunity.create({
        data: {
          externalId: item.externalId,
          channel: item.channel,
          url: item.url,
          title: item.title.slice(0, 200),
          author: item.author ?? null,
          language: item.language.slice(0, 10),
          sourceSnippet: item.sourceSnippet.slice(0, 1200),
          intentScore: Math.max(0, Math.min(100, Math.round(item.intentScore))),
          urgency: item.urgency.slice(0, 16),
          generatedAnswer: item.generatedAnswer,
          utmUrl: item.utmUrl,
          status: "PENDING_APPROVAL",
        },
      });
      inserted += 1;
    } catch (err) {
      console.error("[GrowthOpportunityRepository] Upsert item failed:", err);
    }
  }
  return inserted;
}

export async function updateGrowthOpportunityDecision(
  id: string,
  status: Extract<GrowthStatusName, "APPROVED" | "REJECTED" | "PENDING_APPROVAL">,
  editedAnswer?: string
): Promise<GrowthOpportunityDTO | null> {
  if (!isDatabaseConfigured()) return null;
  const data: Record<string, unknown> = { status };
  if (typeof editedAnswer === "string" && editedAnswer.trim().length > 0) {
    data.generatedAnswer = editedAnswer.trim();
  }
  const updated = (await prisma.growthOpportunity.update({
    where: { id },
    data,
  })) as PrismaGrowthRow;
  return mapRow(updated);
}

export async function markGrowthOpportunityPublished(
  id: string,
  outcome: { success: boolean; publishedUrl?: string }
): Promise<GrowthOpportunityDTO | null> {
  if (!isDatabaseConfigured()) return null;
  const data: Record<string, unknown> = outcome.success
    ? {
        status: "PUBLISHED",
        publishedAt: new Date(),
        ...(outcome.publishedUrl ? { url: outcome.publishedUrl } : {}),
      }
    : { status: "FAILED" };
  const updated = (await prisma.growthOpportunity.update({
    where: { id },
    data,
  })) as PrismaGrowthRow;
  return mapRow(updated);
}

export async function getApprovedForLocalSync(limit: number = 30): Promise<GrowthOpportunityDTO[]> {
  if (!isDatabaseConfigured()) return [];
  const rows = (await prisma.growthOpportunity.findMany({
    where: { status: "APPROVED" },
    orderBy: [{ intentScore: "desc" }, { createdAt: "asc" }],
    take: Math.min(50, Math.max(1, limit)),
  })) as PrismaGrowthRow[];
  return rows.map(mapRow);
}
