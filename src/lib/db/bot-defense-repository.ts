import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";
import { getLiveBotDefenseSnapshot } from "@/lib/security/bot-defense/context-store";
import { getActiveTarpitSlots } from "@/lib/security/bot-defense/bandwidth-and-tarpit";

export interface BotIncidentSummary {
  id: string;
  sessionHash: string;
  classification: string;
  decision: string;
  score: number;
  pathname: string;
  mp4Bytes: number;
  createdAtIso: string;
}

export interface BotDefenseTelemetryReport {
  mitigatedSessions: number;
  blockedProbes: number;
  estimatedSavedMp4Bytes: number;
  activeTarpitSlots: number;
  trackedSessions: number;
  verifiedHumanSessions: number;
  recentIncidents: BotIncidentSummary[];
}

export interface RecordBotIncidentInput {
  sessionHash: string;
  classification: string;
  decision: string;
  probability: number;
  score: number;
  pathname: string;
  mp4Bytes: number;
  reasons: string[];
}

interface BotIncidentRow {
  id: string;
  sessionHash: string;
  classification: string;
  decision: string;
  score: number;
  pathname: string;
  mp4Bytes: number;
  createdAt: Date;
}

interface DecisionGroupRow {
  decision: string;
  _count: { _all: number };
  _sum: { mp4Bytes: number | null };
}

const PG_INT4_MAX = 2_147_483_647;

export async function recordBotIncidentToDb(input: RecordBotIncidentInput): Promise<boolean> {
  if (!isDatabaseConfigured()) return true;
  const safeProbability = Number.isFinite(input.probability)
    ? Math.max(0, Math.min(1, input.probability))
    : 0;
  const safeScore = Number.isFinite(input.score)
    ? Math.max(0, Math.min(100, Math.round(input.score)))
    : 0;
  const safeMp4Bytes = Number.isFinite(input.mp4Bytes)
    ? Math.max(0, Math.min(PG_INT4_MAX, Math.round(input.mp4Bytes)))
    : 0;

  try {
    await prisma.botIncidentLog.create({
      data: {
        sessionHash: input.sessionHash.slice(0, 64),
        classification: input.classification.slice(0, 32),
        decision: input.decision.slice(0, 16),
        probability: safeProbability,
        score: safeScore,
        pathname: input.pathname.slice(0, 256),
        mp4Bytes: safeMp4Bytes,
        reasons: input.reasons.slice(0, 8),
      },
    });
    return true;
  } catch (err) {
    console.error("[BotDefenseRepository] Failed to write incident log:", err);
    return false;
  }
}

export async function getBotDefenseTelemetry(
  limit: number = 15,
  windowDays: number = 30
): Promise<BotDefenseTelemetryReport> {
  const safeLimit = Math.min(50, Math.max(1, Math.floor(limit)));
  const safeWindowDays = Math.min(90, Math.max(1, Math.floor(windowDays)));
  const since = new Date(Date.now() - safeWindowDays * 24 * 60 * 60 * 1000);

  const live = getLiveBotDefenseSnapshot();
  const activeTarpitSlots = getActiveTarpitSlots();

  let dbQueried = false;
  let dbMitigated = 0;
  let dbBlockedProbes = 0;
  let dbSavedBytes = 0;
  let dbIncidents: BotIncidentSummary[] = [];

  if (isDatabaseConfigured()) {
    try {
      const [grouped, rows] = (await Promise.all([
        prisma.botIncidentLog.groupBy({
          by: ["decision"],
          where: { createdAt: { gte: since } },
          _count: { _all: true },
          _sum: { mp4Bytes: true },
        }),
        prisma.botIncidentLog.findMany({
          where: { createdAt: { gte: since } },
          orderBy: { createdAt: "desc" },
          take: safeLimit,
          select: {
            id: true,
            sessionHash: true,
            classification: true,
            decision: true,
            score: true,
            pathname: true,
            mp4Bytes: true,
            createdAt: true,
          },
        }),
      ])) as [DecisionGroupRow[], BotIncidentRow[]];

      for (const g of grouped) {
        if (g.decision === "block" || g.decision === "tarpit" || g.decision === "throttle") {
          dbMitigated += g._count._all;
        }
        if (g.decision === "block") {
          dbBlockedProbes += g._count._all;
        }
        dbSavedBytes += g._sum.mp4Bytes ?? 0;
      }

      dbIncidents = rows.map((r: BotIncidentRow) => ({
        id: r.id,
        sessionHash: r.sessionHash,
        classification: r.classification,
        decision: r.decision,
        score: r.score,
        pathname: r.pathname,
        mp4Bytes: r.mp4Bytes,
        createdAtIso:
          r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
      }));
      dbQueried = true;
    } catch (err) {
      console.error("[BotDefenseRepository] Failed to query bot telemetry:", err);
    }
  }

  const liveIncidents: BotIncidentSummary[] = live.recentSuspects.map((s, idx) => ({
    id: `live_${s.sessionHash}_${idx}`,
    sessionHash: s.sessionHash,
    classification: s.probeHits > 0 ? "SCANNER_PROBE" : "GRAY_ZONE",
    decision: s.probeHits > 0 ? "block" : "throttle",
    score: s.probeHits > 0 ? 100 : 55,
    pathname: s.lastPath,
    mp4Bytes: s.estimatedMp4Bytes,
    createdAtIso: s.lastSeenIso,
  }));

  const recentIncidents = dbQueried ? dbIncidents : liveIncidents.slice(0, safeLimit);

  return {
    mitigatedSessions: dbQueried ? dbMitigated : live.activeBans,
    blockedProbes: dbQueried ? dbBlockedProbes : live.blockedProbes,
    estimatedSavedMp4Bytes: dbQueried ? dbSavedBytes : live.estimatedSavedMp4Bytes,
    activeTarpitSlots,
    trackedSessions: live.trackedSessions,
    verifiedHumanSessions: live.verifiedHumanSessions,
    recentIncidents,
  };
}
