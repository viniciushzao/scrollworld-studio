import { NextRequest, NextResponse } from "next/server";
import { BoundedMap } from "@/lib/db/BoundedMap";
import {
  extractTrustedClientIp,
  isSessionBanned,
  parseRangeByteLength,
  recordRequestInContext,
  recordSavedMp4Bytes,
  setTemporaryBan,
} from "./context-store";
import { isScannerProbePath } from "./deterministic-scorer";
import { evaluateWithLocalJevGate } from "./jev-decision-gate";
import {
  exceedsUnverifiedMp4Bandwidth,
  runBoundedAsyncTarpit,
} from "./bandwidth-and-tarpit";
import {
  BOT_BEACON_COOKIE_NAME,
  hashIpPrefix,
  hashVisitorSession,
  verifyBeaconCookie,
} from "./signed-beacon-cookie";
import { BotClassification, BotDecision } from "./types";

const LOG_COOLDOWN_MS = 60_000;
const MAX_LOGS_PER_SEC = 20;
const incidentLogCooldown = new BoundedMap<string, number>(5000);
let logBucketWindowSec = 0;
let logBucketCount = 0;

function canDispatchIncidentLog(sessionHash: string, nowMs: number): boolean {
  const lastLogged = incidentLogCooldown.get(sessionHash);
  if (lastLogged && nowMs - lastLogged < LOG_COOLDOWN_MS) {
    return false;
  }
  const currentSec = Math.floor(nowMs / 1000);
  if (currentSec !== logBucketWindowSec) {
    logBucketWindowSec = currentSec;
    logBucketCount = 0;
  }
  if (logBucketCount >= MAX_LOGS_PER_SEC) {
    return false;
  }
  logBucketCount += 1;
  incidentLogCooldown.set(sessionHash, nowMs);
  return true;
}

function resolveInternalBaseUrl(request: NextRequest): string | null {
  const configured =
    process.env.INTERNAL_API_BASE_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV !== "production") {
    return request.nextUrl.origin;
  }
  return null;
}

function dispatchIncidentLog(
  request: NextRequest,
  waitUntil: ((promise: Promise<unknown>) => void) | undefined,
  nowMs: number,
  payload: {
    sessionHash: string;
    classification: BotClassification;
    decision: BotDecision;
    probability: number;
    score: number;
    pathname: string;
    mp4Bytes: number;
    reasons: string[];
  }
): void {
  const ingestSecret =
    process.env.BOT_INCIDENT_INGEST_SECRET || process.env.INTERNAL_API_SECRET;
  const baseUrl = resolveInternalBaseUrl(request);
  if (!ingestSecret || !baseUrl) return;
  if (!canDispatchIncidentLog(payload.sessionHash, nowMs)) return;

  try {
    const endpoint = new URL("/api/internal/bot-incident", baseUrl);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (process.env.BOT_INCIDENT_INGEST_SECRET) {
      headers["x-bot-incident-secret"] = ingestSecret;
    } else {
      headers["x-internal-secret"] = ingestSecret;
    }

    const reqPromise = fetch(endpoint.toString(), {
      method: "POST",
      headers,
      body: JSON.stringify({
        ...payload,
        pathname: payload.pathname.slice(0, 256),
      }),
      signal: AbortSignal.timeout(1500),
    }).catch(() => {});

    if (waitUntil) {
      waitUntil(reqPromise);
    }
  } catch {
    // Non-blocking best-effort telemetry dispatch
  }
}

/**
 * Evaluates incoming requests with the $0 local System-One bot guard.
 * Hydrates human/headless flags from the signed HttpOnly cookie across Edge/Node & AppleCoreMedia.
 */
export async function evaluateBotDefenseMiddleware(
  request: NextRequest,
  waitUntil?: (promise: Promise<unknown>) => void
): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl;
  const isExempt =
    pathname.startsWith("/api/webhooks") ||
    pathname === "/api/security/bot-beacon" ||
    pathname === "/api/internal/bot-incident" ||
    pathname === "/api/admin/growth/sync" ||
    pathname === "/api/cron/retention" ||
    pathname === "/api/health";

  if (isExempt) {
    return null;
  }

  const clientIp = extractTrustedClientIp(request.headers);
  const userAgent = request.headers.get("user-agent") || "";
  const [sessionHash, ipPrefixRaw] = await Promise.all([
    hashVisitorSession(clientIp, userAgent),
    hashIpPrefix(clientIp),
  ]);
  const ipPrefixHash = ipPrefixRaw !== "unknown" ? ipPrefixRaw : null;
  const nowMs = Date.now();

  if (
    isSessionBanned(sessionHash, nowMs) ||
    (ipPrefixHash !== null && isSessionBanned(ipPrefixHash, nowMs))
  ) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const isProbe = isScannerProbePath(pathname);
  const rangeHeader = request.headers.get("range");

  if (isProbe) {
    recordRequestInContext(sessionHash, pathname, true, nowMs, rangeHeader);
    setTemporaryBan(sessionHash, 15 * 60 * 1000, nowMs);
    if (ipPrefixHash) {
      setTemporaryBan(ipPrefixHash, 15 * 60 * 1000, nowMs);
    }
    dispatchIncidentLog(request, waitUntil, nowMs, {
      sessionHash,
      classification: "SCANNER_PROBE",
      decision: "block",
      probability: 0.99,
      score: 100,
      pathname,
      mp4Bytes: 0,
      reasons: ["Explicit scanner probe path detected."],
    });
    return new NextResponse("Forbidden", { status: 403 });
  }

  let botCtx = recordRequestInContext(sessionHash, pathname, false, nowMs, rangeHeader);

  const signedCookie = request.cookies.get(BOT_BEACON_COOKIE_NAME)?.value;
  if (signedCookie && ipPrefixHash !== null) {
    const claims = await verifyBeaconCookie(signedCookie, ipPrefixHash);
    if (claims) {
      botCtx = {
        ...botCtx,
        humanBeaconVerified: botCtx.humanBeaconVerified || (claims.hv === 1 && claims.hl === 0),
        headlessSignalsDetected: botCtx.headlessSignalsDetected || claims.hl === 1,
      };
    }
  }

  const isHttps =
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https";

  const evaluation = evaluateWithLocalJevGate(
    {
      pathname,
      method: request.method,
      userAgent,
      isHttps,
      httpVersion: request.headers.get("x-http-version") || undefined,
      hasSecFetchMode: request.headers.has("sec-fetch-mode"),
      hasSecChUa: request.headers.has("sec-ch-ua"),
      acceptEncoding: request.headers.get("accept-encoding") || "",
      isRangeRequest: Boolean(rangeHeader),
      rangeHeader,
    },
    botCtx
  );

  if (evaluation.decision === "block") {
    dispatchIncidentLog(request, waitUntil, nowMs, {
      sessionHash,
      classification: evaluation.classification,
      decision: "block",
      probability: evaluation.probability,
      score: evaluation.score,
      pathname,
      mp4Bytes: 0,
      reasons: evaluation.reasons,
    });
    return new NextResponse("Too Many Requests", {
      status: 429,
      headers: { "Retry-After": "120" },
    });
  }

  if (
    evaluation.decision === "throttle" &&
    pathname.endsWith(".mp4") &&
    exceedsUnverifiedMp4Bandwidth(botCtx)
  ) {
    const savedBytes = parseRangeByteLength(rangeHeader);
    recordSavedMp4Bytes(savedBytes);
    dispatchIncidentLog(request, waitUntil, nowMs, {
      sessionHash,
      classification: evaluation.classification,
      decision: "throttle",
      probability: evaluation.probability,
      score: evaluation.score,
      pathname,
      mp4Bytes: savedBytes,
      reasons: evaluation.reasons,
    });
    return new NextResponse("Bandwidth Limit Exceeded", {
      status: 429,
      headers: { "Retry-After": "60" },
    });
  }

  if (evaluation.decision === "tarpit") {
    dispatchIncidentLog(request, waitUntil, nowMs, {
      sessionHash,
      classification: evaluation.classification,
      decision: "tarpit",
      probability: evaluation.probability,
      score: evaluation.score,
      pathname,
      mp4Bytes: 0,
      reasons: evaluation.reasons,
    });
    const slot = await runBoundedAsyncTarpit(350, 800, request.signal);
    if (!slot.acquired) {
      return new NextResponse("Too Many Requests", {
        status: 429,
        headers: { "Retry-After": "30" },
      });
    }
  }

  return null;
}
