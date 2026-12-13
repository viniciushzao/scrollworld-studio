import { BoundedMap } from "@/lib/db/BoundedMap";
import {
  BehavioralBeaconPayload,
  BotContextSnapshot,
  LiveBotDefenseSnapshot,
} from "./types";

const WINDOW_TTL_MS = 30 * 60 * 1000;
const MAX_TRACKED_SESSIONS = 10000;
const MAX_ACTIVE_BANS = 5000;

const contextStore = new BoundedMap<string, BotContextSnapshot>(MAX_TRACKED_SESSIONS);
const activeBanStore = new BoundedMap<string, number>(MAX_ACTIVE_BANS);
let savedMp4BytesCounter = 0;

function safeSecretEqual(a: string | null, b: string | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function extractTrustedClientIp(headers: Headers): string {
  const trustCf = process.env.TRUST_CLOUDFLARE_HEADERS === "true";
  const expectedCfSecret = process.env.CLOUDFLARE_ORIGIN_SECRET;
  const cfSecretMatches =
    !expectedCfSecret || safeSecretEqual(headers.get("x-cf-origin-secret"), expectedCfSecret);

  if (trustCf && cfSecretMatches) {
    const cfIp = headers.get("cf-connecting-ip")?.trim();
    if (cfIp) return cfIp;
  }

  const vercelFwd = headers.get("x-vercel-forwarded-for");
  if (vercelFwd) {
    const vParts = vercelFwd.split(",").map((p) => p.trim()).filter(Boolean);
    if (vParts.length > 0) {
      return vParts[vParts.length - 1];
    }
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const rawHops = Number(process.env.TRUSTED_PROXY_HOPS);
    const hops = Number.isFinite(rawHops) && rawHops >= 1 ? Math.floor(rawHops) : 1;
    const parts = xff.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) {
      return parts[Math.max(0, parts.length - hops)];
    }
  }
  return "unknown";
}

export function parseRangeByteLength(rangeHeader?: string | null): number {
  if (!rangeHeader) return 1_000_000;
  const match = /bytes=(\d+)-(\d*)/i.exec(rangeHeader);
  if (!match) return 262_144;
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : NaN;
  if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
    return Math.min(10_000_000, end - start + 1);
  }
  return 262_144;
}

function pruneExpiredSessions(nowMs: number): void {
  let checked = 0;
  for (const [key, val] of contextStore.entries()) {
    if (checked >= 16) break;
    checked += 1;
    if (nowMs - val.lastSeenMs > WINDOW_TTL_MS) {
      contextStore.delete(key);
    }
  }
}

export function isSessionBanned(sessionHash: string, nowMs: number = Date.now()): boolean {
  const until = activeBanStore.get(sessionHash);
  if (!until) return false;
  if (until <= nowMs) {
    activeBanStore.delete(sessionHash);
    return false;
  }
  return true;
}

export function getOrCreateBotContext(sessionHash: string, nowMs: number = Date.now()): BotContextSnapshot {
  const existing = contextStore.get(sessionHash);
  if (existing && nowMs - existing.lastSeenMs <= WINDOW_TTL_MS) {
    return existing;
  }

  pruneExpiredSessions(nowMs);
  const fresh: BotContextSnapshot = {
    sessionHash,
    firstSeenMs: nowMs,
    lastSeenMs: nowMs,
    totalRequests: 0,
    htmlRequests: 0,
    assetRequests: 0,
    mp4Requests: 0,
    uniqueMp4Paths: [],
    seenMp4Ranges: [],
    estimatedMp4Bytes: 0,
    probeHits: 0,
    recentTimestampsMs: [],
    recentPaths: [],
    humanBeaconVerified: false,
    headlessSignalsDetected: false,
    bannedUntilMs: activeBanStore.get(sessionHash) ?? 0,
  };
  contextStore.set(sessionHash, fresh);
  return fresh;
}

export function recordRequestInContext(
  sessionHash: string,
  pathname: string,
  isProbe: boolean,
  nowMs: number = Date.now(),
  rangeHeader?: string | null
): BotContextSnapshot {
  const ctx = getOrCreateBotContext(sessionHash, nowMs);
  const isMp4 = pathname.endsWith(".mp4");
  const isRange = Boolean(rangeHeader);
  const isAsset =
    pathname.startsWith("/_next/static") ||
    pathname.endsWith(".js") ||
    pathname.endsWith(".css") ||
    pathname.endsWith(".svg") ||
    pathname.endsWith(".png") ||
    pathname.endsWith(".woff2");

  const nextTimestamps =
    isMp4 && isRange ? ctx.recentTimestampsMs : [...ctx.recentTimestampsMs, nowMs].slice(-20);
  const nextPaths = [...ctx.recentPaths, pathname].slice(-20);

  const uniqueMp4 =
    isMp4 && !ctx.uniqueMp4Paths.includes(pathname)
      ? [...ctx.uniqueMp4Paths, pathname].slice(-20)
      : ctx.uniqueMp4Paths;

  const rangeKey = isMp4 ? `${pathname}:${rangeHeader || "full"}` : "";
  const isDuplicateRange = isMp4 && isRange && ctx.seenMp4Ranges.includes(rangeKey);
  const nextSeenRanges =
    isMp4 && !isDuplicateRange
      ? [...ctx.seenMp4Ranges, rangeKey].slice(-32)
      : ctx.seenMp4Ranges;

  const mp4BytesDelta = isMp4 && !isDuplicateRange ? parseRangeByteLength(rangeHeader) : 0;
  const mp4CountDelta = isMp4 && (!isRange || !ctx.uniqueMp4Paths.includes(pathname)) ? 1 : 0;

  const updated: BotContextSnapshot = {
    ...ctx,
    lastSeenMs: nowMs,
    totalRequests: ctx.totalRequests + 1,
    htmlRequests: ctx.htmlRequests + (!isAsset && !isMp4 ? 1 : 0),
    assetRequests: ctx.assetRequests + (isAsset ? 1 : 0),
    mp4Requests: ctx.mp4Requests + mp4CountDelta,
    uniqueMp4Paths: uniqueMp4,
    seenMp4Ranges: nextSeenRanges,
    estimatedMp4Bytes: ctx.estimatedMp4Bytes + mp4BytesDelta,
    probeHits: ctx.probeHits + (isProbe ? 1 : 0),
    recentTimestampsMs: nextTimestamps,
    recentPaths: nextPaths,
    bannedUntilMs: activeBanStore.get(sessionHash) ?? ctx.bannedUntilMs,
  };
  contextStore.set(sessionHash, updated);
  return updated;
}

export function applyBeaconToContext(
  sessionHash: string,
  payload: BehavioralBeaconPayload,
  nowMs: number = Date.now()
): BotContextSnapshot {
  const ctx = getOrCreateBotContext(sessionHash, nowMs);
  const isHiddenTab = payload.visibilityState === "hidden";
  const zeroViewportWhileVisible =
    !isHiddenTab &&
    !payload.isPageHide &&
    payload.viewportWidth === 0 &&
    payload.viewportHeight === 0;

  const headless =
    payload.webdriver ||
    zeroViewportWhileVisible ||
    (payload.pointerMoves + payload.scrollEvents > 0 && payload.trustedEvents === 0);

  const activeHumanLike =
    !headless &&
    payload.trustedEvents >= 1 &&
    (payload.pointerMoves >= 1 || payload.scrollEvents >= 1) &&
    payload.dwellMs >= 200;

  const passiveHumanLike =
    !headless &&
    !payload.webdriver &&
    payload.passiveLoad === true &&
    payload.dwellMs >= 2000 &&
    payload.viewportWidth > 0 &&
    payload.viewportHeight > 0 &&
    ctx.probeHits === 0;

  const clearTransientHeadless =
    !payload.webdriver &&
    payload.trustedEvents >= 2 &&
    payload.viewportWidth > 0 &&
    payload.viewportHeight > 0;

  const updated: BotContextSnapshot = {
    ...ctx,
    lastSeenMs: nowMs,
    humanBeaconVerified: ctx.humanBeaconVerified || activeHumanLike || passiveHumanLike,
    headlessSignalsDetected: clearTransientHeadless
      ? false
      : ctx.headlessSignalsDetected || headless,
  };
  contextStore.set(sessionHash, updated);
  return updated;
}

export function recordSavedMp4Bytes(bytes: number): void {
  if (Number.isFinite(bytes) && bytes > 0) {
    savedMp4BytesCounter += bytes;
  }
}

export function setTemporaryBan(sessionHash: string, durationMs: number, nowMs: number = Date.now()): void {
  const until = Math.max(activeBanStore.get(sessionHash) ?? 0, nowMs + durationMs);
  activeBanStore.set(sessionHash, until);
  const ctx = getOrCreateBotContext(sessionHash, nowMs);
  contextStore.set(sessionHash, { ...ctx, bannedUntilMs: until });
}

export function getLiveBotDefenseSnapshot(nowMs: number = Date.now()): LiveBotDefenseSnapshot {
  let trackedSessions = 0;
  let verifiedHumanSessions = 0;
  let blockedProbes = 0;
  const suspects: LiveBotDefenseSnapshot["recentSuspects"] = [];

  for (const ctx of contextStore.values()) {
    if (nowMs - ctx.lastSeenMs > WINDOW_TTL_MS) continue;
    trackedSessions += 1;
    if (ctx.humanBeaconVerified) verifiedHumanSessions += 1;
    blockedProbes += ctx.probeHits;
    if (ctx.probeHits > 0 || ctx.headlessSignalsDetected || ctx.mp4Requests >= 4) {
      suspects.push({
        sessionHash: ctx.sessionHash,
        probeHits: ctx.probeHits,
        mp4Requests: ctx.mp4Requests,
        estimatedMp4Bytes: ctx.estimatedMp4Bytes,
        headlessSignalsDetected: ctx.headlessSignalsDetected,
        lastPath: ctx.recentPaths[ctx.recentPaths.length - 1] || "/",
        lastSeenIso: new Date(ctx.lastSeenMs).toISOString(),
      });
    }
  }

  let activeBans = 0;
  for (const until of activeBanStore.values()) {
    if (until > nowMs) activeBans += 1;
  }

  suspects.sort((a, b) => b.probeHits - a.probeHits || b.estimatedMp4Bytes - a.estimatedMp4Bytes);
  return {
    trackedSessions,
    verifiedHumanSessions,
    activeBans,
    blockedProbes,
    estimatedSavedMp4Bytes: savedMp4BytesCounter,
    recentSuspects: suspects.slice(0, 15),
  };
}

export function resetBotContextStoreForTests(): void {
  contextStore.clear();
  activeBanStore.clear();
  savedMp4BytesCounter = 0;
}
