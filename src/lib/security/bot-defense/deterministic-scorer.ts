import { BotClassification, BotContextSnapshot, RequestFingerprint } from "./types";

const VERIFIED_SEO_BOTS = [
  "googlebot",
  "bingbot",
  "applebot",
  "gptbot",
  "oai-searchbot",
  "chatgpt-user",
  "perplexitybot",
  "claudebot",
];

const SCANNER_PROBE_PATTERNS = [
  /\.php(?:$|\?|\.)/i,
  /wp-config/i,
  /wp-admin/i,
  /wp-login/i,
  /\/\.env/i,
  /\/\.git/i,
  /\.swp$/i,
  /xmlrpc\.php/i,
  /phpmyadmin/i,
];

export function isVerifiedSeoBot(userAgent: string): boolean {
  const lower = userAgent.toLowerCase();
  return VERIFIED_SEO_BOTS.some((bot) => lower.includes(bot));
}

export function isScannerProbePath(pathname: string): boolean {
  return SCANNER_PROBE_PATTERNS.some((re) => re.test(pathname));
}

export function computeInterArrivalCv(timestampsMs: number[]): number | null {
  if (timestampsMs.length < 5) return null;
  const intervals: number[] = [];
  for (let i = 1; i < timestampsMs.length; i++) {
    intervals.push(Math.max(1, timestampsMs[i] - timestampsMs[i - 1]));
  }
  const mean = intervals.reduce((sum, v) => sum + v, 0) / intervals.length;
  if (mean < 50) return null;
  const variance =
    intervals.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / intervals.length;
  return Number((Math.sqrt(variance) / mean).toFixed(3));
}

export function computeDeterministicScore(
  fp: RequestFingerprint,
  ctx: BotContextSnapshot
): { score: number; classification: BotClassification; reasons: string[] } {
  const reasons: string[] = [];

  if (isScannerProbePath(fp.pathname)) {
    return {
      score: 100,
      classification: "SCANNER_PROBE",
      reasons: ["Explicit scanner probe path detected."],
    };
  }

  if (isVerifiedSeoBot(fp.userAgent)) {
    return {
      score: 5,
      classification: "VERIFIED_SEO_BOT",
      reasons: ["Verified search or AI crawler allowlist."],
    };
  }

  if (ctx.humanBeaconVerified && !ctx.headlessSignalsDetected && ctx.probeHits === 0) {
    return {
      score: 10,
      classification: "HUMAN",
      reasons: ["Human interaction beacon verified."],
    };
  }

  let score = 0;

  if (ctx.probeHits >= 2) {
    score += 45;
    reasons.push(`Multiple scanner probes (${ctx.probeHits}).`);
  }

  const uaLower = fp.userAgent.toLowerCase();
  const isMobileOrInApp =
    uaLower.includes("; wv)") ||
    uaLower.includes("applecoremedia") ||
    uaLower.includes("android") ||
    uaLower.includes("mobile") ||
    uaLower.includes("fban") ||
    uaLower.includes("fbav") ||
    uaLower.includes("instagram") ||
    uaLower.includes("line/") ||
    uaLower.includes("micromessenger") ||
    uaLower.includes("tiktok") ||
    uaLower.includes("bytedancewebview");
  const isAppleMedia = uaLower.includes("applecoremedia");
  const claimsDesktopChromium =
    (uaLower.includes("chrome/") || uaLower.includes("edg/")) &&
    !uaLower.includes("curl") &&
    !isMobileOrInApp;

  if (claimsDesktopChromium && fp.isHttps !== false) {
    if (fp.httpVersion === "HTTP/1.1" && !fp.hasSecFetchMode) {
      score += 30;
      reasons.push("Desktop Chromium UA over HTTP/1.1 without Sec-Fetch headers.");
    } else if (!fp.hasSecFetchMode && !fp.hasSecChUa) {
      score += 20;
      reasons.push("Missing Sec-Fetch and Sec-CH-UA client hints on HTTPS.");
    }
  }

  if (uaLower.includes("python-requests") || uaLower.includes("httpx") || uaLower.includes("scrapy")) {
    score += 35;
    reasons.push("Explicit Python HTTP client User-Agent.");
  }

  if (ctx.headlessSignalsDetected) {
    score += 35;
    reasons.push("Headless browser signals (webdriver/untrusted events).");
  }

  const cv = computeInterArrivalCv(ctx.recentTimestampsMs);
  if (cv !== null && cv < 0.22 && ctx.totalRequests >= 6) {
    score += 20;
    reasons.push(`Mechanical request cadence (CV=${cv}).`);
  }

  if (ctx.mp4Requests >= 6 && !ctx.humanBeaconVerified && !isAppleMedia) {
    score += 25;
    reasons.push(`High unique .mp4 consumption (${ctx.mp4Requests}) without human beacon.`);
  }

  const clamped = Math.min(100, score);
  const classification: BotClassification =
    clamped >= 80 ? "MALICIOUS_BOT" : clamped >= 40 ? "GRAY_ZONE" : "HUMAN";

  return { score: clamped, classification, reasons };
}
