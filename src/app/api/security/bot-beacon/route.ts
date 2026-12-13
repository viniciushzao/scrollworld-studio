import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { BoundedMap } from "@/lib/db/BoundedMap";
import {
  applyBeaconToContext,
  extractTrustedClientIp,
} from "@/lib/security/bot-defense/context-store";
import {
  BOT_BEACON_COOKIE_NAME,
  hashIpPrefix,
  hashVisitorSession,
  signBeaconCookie,
} from "@/lib/security/bot-defense/signed-beacon-cookie";

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const beaconRateLimit = new BoundedMap<string, { count: number; resetAt: number }>(2000);

const beaconSchema = z.object({
  webdriver: z.boolean(),
  pointerMoves: z.number().int().min(0).max(5000),
  scrollEvents: z.number().int().min(0).max(5000),
  trustedEvents: z.number().int().min(0).max(5000),
  dwellMs: z.number().int().min(0).max(600000),
  viewportWidth: z.number().int().min(0).max(16000),
  viewportHeight: z.number().int().min(0).max(16000),
  visibilityState: z.enum(["visible", "hidden", "prerender"]).optional(),
  isPageHide: z.boolean().optional(),
  passiveLoad: z.boolean().optional(),
});

function matchesRequestOrigin(candidateUrl: string, reqHost: string): boolean {
  try {
    const parsed = new URL(candidateUrl);
    if (parsed.host !== reqHost) return false;
    const isLocalHost =
      parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (process.env.NODE_ENV === "production" && !isLocalHost && parsed.protocol !== "https:") {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isSameOriginBeacon(request: NextRequest): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite !== "same-origin") {
    return false;
  }

  const reqHost = request.headers.get("host") || request.nextUrl.host;
  if (!reqHost) return false;

  const origin = request.headers.get("origin");
  if (origin) {
    return matchesRequestOrigin(origin, reqHost);
  }

  const referer = request.headers.get("referer");
  if (referer) {
    return matchesRequestOrigin(referer, reqHost);
  }

  return false;
}

function isBeaconRateLimited(ipKey: string, nowMs: number = Date.now()): boolean {
  const existing = beaconRateLimit.get(ipKey);
  if (!existing || existing.resetAt <= nowMs) {
    beaconRateLimit.set(ipKey, { count: 1, resetAt: nowMs + RATE_LIMIT_WINDOW_MS });
    return false;
  }
  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) {
    return true;
  }
  beaconRateLimit.set(ipKey, { count: existing.count + 1, resetAt: existing.resetAt });
  return false;
}

export async function POST(request: NextRequest) {
  if (!isSameOriginBeacon(request)) {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  const ip = extractTrustedClientIp(request.headers);
  if (isBeaconRateLimited(ip)) {
    return NextResponse.json({ success: false, error: "Too Many Requests" }, { status: 429 });
  }

  try {
    const raw = await request.json();
    const parsed = beaconSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ success: false }, { status: 400 });
    }

    if (ip === "unknown") {
      return NextResponse.json({ success: true, humanVerified: false });
    }

    const ua = request.headers.get("user-agent") || "";
    const [sessionHash, ipHash] = await Promise.all([
      hashVisitorSession(ip, ua),
      hashIpPrefix(ip),
    ]);
    const updated = applyBeaconToContext(sessionHash, parsed.data);

    const signedCookie = await signBeaconCookie({
      ipHash,
      hv: updated.humanBeaconVerified ? 1 : 0,
      hl: updated.headlessSignalsDetected ? 1 : 0,
      exp: Math.floor(Date.now() / 1000) + 1800,
    });

    const res = NextResponse.json({
      success: true,
      humanVerified: updated.humanBeaconVerified,
    });
    res.cookies.set({
      name: BOT_BEACON_COOKIE_NAME,
      value: signedCookie,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 1800,
    });
    return res;
  } catch {
    return NextResponse.json({ success: false }, { status: 400 });
  }
}
