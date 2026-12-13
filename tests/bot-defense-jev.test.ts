/**
 * Automated Verification Suite: Hardened Local $0 System-One Bot Defense
 * Covers Cycles 1-3 + Audit Remediations (IP spoofing, DB telemetry, Mobile Range FP).
 */

import assert from "node:assert";
import {
  applyBeaconToContext,
  extractTrustedClientIp,
  getLiveBotDefenseSnapshot,
  isSessionBanned,
  parseRangeByteLength,
  recordRequestInContext,
  recordSavedMp4Bytes,
  resetBotContextStoreForTests,
  setTemporaryBan,
} from "../src/lib/security/bot-defense/context-store";
import { computeInterArrivalCv } from "../src/lib/security/bot-defense/deterministic-scorer";
import { evaluateWithLocalJevGate } from "../src/lib/security/bot-defense/jev-decision-gate";
import {
  exceedsUnverifiedMp4Bandwidth,
  getActiveTarpitSlots,
  runBoundedAsyncTarpit,
} from "../src/lib/security/bot-defense/bandwidth-and-tarpit";
import {
  extractIpPrefix,
  hashIpPrefix,
  hashVisitorSession,
  signBeaconCookie,
  verifyBeaconCookie,
} from "../src/lib/security/bot-defense/signed-beacon-cookie";

async function runSuite(): Promise<void> {
  console.log("🛡️ RUNNING HARDENED LOCAL $0 BOT DEFENSE VERIFICATION SUITE");
  resetBotContextStoreForTests();

  // 1. Verified Human with 128-bit Keyed HMAC Session
  const humanHash = await hashVisitorSession("203.0.113.10", "Mozilla/5.0 Chrome/130.0");
  assert.ok(humanHash.startsWith("bfp_") && humanHash.length === 36);
  recordRequestInContext(humanHash, "/", false, 1000);
  applyBeaconToContext(
    humanHash,
    {
      webdriver: false,
      pointerMoves: 12,
      scrollEvents: 5,
      trustedEvents: 17,
      dwellMs: 2500,
      viewportWidth: 1920,
      viewportHeight: 1080,
      visibilityState: "visible",
    },
    3500
  );
  const humanCtx = recordRequestInContext(humanHash, "/generated/demo.mp4", false, 4000, "bytes=0-1");
  const humanEval = evaluateWithLocalJevGate(
    {
      pathname: "/generated/demo.mp4",
      method: "GET",
      userAgent: "Mozilla/5.0 Chrome/130.0",
      isHttps: true,
      hasSecFetchMode: true,
      hasSecChUa: true,
      acceptEncoding: "gzip, deflate, br, zstd",
      isRangeRequest: true,
      rangeHeader: "bytes=0-1",
    },
    humanCtx
  );
  assert.strictEqual(humanEval.classification, "HUMAN");
  assert.strictEqual(humanEval.decision, "allow");
  assert.strictEqual(exceedsUnverifiedMp4Bandwidth(humanCtx), false);
  console.log("  ✓ [1] Verified human allowed with 128-bit HMAC pseudonymization");

  // 2. SEO/GEO Bots Allowed & In-Doubt Conservative Fallback
  const newVisitorHash = await hashVisitorSession("203.0.113.20", "Mozilla/5.0 Safari/605.1.15");
  const newCtx = recordRequestInContext(newVisitorHash, "/", false, 1000);
  const newEval = evaluateWithLocalJevGate(
    {
      pathname: "/",
      method: "GET",
      userAgent: "Mozilla/5.0 Safari/605.1.15",
      isHttps: true,
      hasSecFetchMode: true,
      hasSecChUa: false,
      acceptEncoding: "gzip, deflate, br",
      isRangeRequest: false,
    },
    newCtx
  );
  assert.strictEqual(newEval.decision, "allow");

  const seoHash = await hashVisitorSession("66.249.66.1", "Mozilla/5.0 (compatible; Googlebot/2.1)");
  const seoCtx = recordRequestInContext(seoHash, "/llms.txt", false, 1000);
  const seoEval = evaluateWithLocalJevGate(
    {
      pathname: "/llms.txt",
      method: "GET",
      userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)",
      isHttps: true,
      hasSecFetchMode: false,
      hasSecChUa: false,
      acceptEncoding: "gzip",
      isRangeRequest: false,
    },
    seoCtx
  );
  assert.strictEqual(seoEval.classification, "VERIFIED_SEO_BOT");
  assert.strictEqual(seoEval.decision, "allow");
  console.log("  ✓ [2] Conservative in-doubt & Googlebot SEO checks passed");

  // 3. Scanner Probe Blocked & IP-Prefix Ban Resists UA Rotation
  const probeIp = "195.178.110.94";
  const probeHash = await hashVisitorSession(probeIp, "python-requests/2.31.0");
  const probePrefix = await hashIpPrefix(probeIp);
  const probeCtx = recordRequestInContext(probeHash, "/wp-config.php.save", true, 1000);
  const probeEval = evaluateWithLocalJevGate(
    {
      pathname: "/wp-config.php.save",
      method: "GET",
      userAgent: "python-requests/2.31.0",
      isHttps: true,
      httpVersion: "HTTP/1.1",
      hasSecFetchMode: false,
      hasSecChUa: false,
      acceptEncoding: "gzip, deflate",
      isRangeRequest: false,
    },
    probeCtx
  );
  assert.strictEqual(probeEval.classification, "SCANNER_PROBE");
  assert.strictEqual(probeEval.decision, "block");
  setTemporaryBan(probeHash, 15 * 60 * 1000, 1000);
  setTemporaryBan(probePrefix, 15 * 60 * 1000, 1000);
  assert.strictEqual(isSessionBanned(probePrefix, 2000), true);
  assert.strictEqual(isSessionBanned(probePrefix, 1000 + 16 * 60 * 1000), false);
  assert.strictEqual(isSessionBanned(probeHash, 1000 + 16 * 60 * 1000), false);
  console.log("  ✓ [3] Scanner probe banned at both session and IP-prefix levels");

  // 4. Safari Range Burst Deduplication & AppleCoreMedia Logit Parity
  const safariIp = "198.51.100.42";
  const safariUa = "AppleCoreMedia/1.0.0.21F90 (iPhone; U; CPU OS 17_5 like Mac OS X; en_us)";
  const acmHash = await hashVisitorSession(safariIp, safariUa);
  assert.strictEqual(parseRangeByteLength("bytes=0-"), 262_144);
  let acmCtx = recordRequestInContext(acmHash, "/generated/hero.mp4", false, 10_000, "bytes=0-131071");
  const firstBytes = acmCtx.estimatedMp4Bytes;
  // Re-fetching identical byte range deduplicates bytes
  acmCtx = recordRequestInContext(acmHash, "/generated/hero.mp4", false, 10_100, "bytes=0-131071");
  assert.strictEqual(acmCtx.estimatedMp4Bytes, firstBytes);
  // Even 7 AppleCoreMedia requests with no beacon do not trigger +0.9 mp4 logit or block
  for (let i = 1; i <= 7; i++) {
    acmCtx = recordRequestInContext(
      acmHash,
      `/generated/hero-${i}.mp4`,
      false,
      10_100 + i * 200,
      "bytes=0-131071"
    );
  }
  const acmEval = evaluateWithLocalJevGate(
    {
      pathname: "/generated/hero-7.mp4",
      method: "GET",
      userAgent: safariUa,
      isHttps: true,
      httpVersion: "HTTP/2.0",
      hasSecFetchMode: false,
      hasSecChUa: false,
      acceptEncoding: "identity",
      isRangeRequest: true,
      rangeHeader: "bytes=0-131071",
    },
    acmCtx
  );
  assert.strictEqual(acmEval.decision, "allow", `AppleCoreMedia must stay allowed, got ${acmEval.decision}`);
  console.log("  ✓ [4] Identical Range deduplication & AppleCoreMedia guard verified");

  // 5. Mobile IP Handoff (/24 IPv4 & /48 IPv6) & "unknown" Rejection
  assert.strictEqual(extractIpPrefix("198.51.100.42"), "198.51.100.0/24");
  assert.strictEqual(extractIpPrefix("2001:db8:abcd:1234::5"), "2001:db8:abcd::/48");
  assert.strictEqual(await hashIpPrefix("unknown"), "unknown");

  const prefixA = await hashIpPrefix("198.51.100.42");
  const prefixB = await hashIpPrefix("198.51.100.199");
  assert.strictEqual(prefixA, prefixB);
  const nowSec = Math.floor(Date.now() / 1000);
  const cookieToken = await signBeaconCookie({ ipHash: prefixA, hv: 1, hl: 0, exp: nowSec + 1800 });
  const handoffClaims = await verifyBeaconCookie(cookieToken, prefixB, nowSec + 10);
  assert.ok(handoffClaims && handoffClaims.hv === 1);
  assert.strictEqual(await verifyBeaconCookie(cookieToken, "unknown", nowSec + 10), null);
  console.log("  ✓ [5] Mobile /24 + /48 IP-prefix handoff & 'unknown' rejection passed");

  // 6. Parallel 1ms Burst (CV null), Android In-App Browsers Safe, PageHide & Passive Load
  assert.strictEqual(computeInterArrivalCv([1000, 1001, 1001, 1002, 1002]), null);

  const igHash = await hashVisitorSession("203.0.113.70", "Mozilla/5.0 Instagram 310.0 Android Chrome/120.0.0.0 Mobile");
  let igCtx = recordRequestInContext(igHash, "/", false, 1000);
  igCtx = applyBeaconToContext(
    igHash,
    {
      webdriver: false,
      pointerMoves: 0,
      scrollEvents: 0,
      trustedEvents: 0,
      dwellMs: 2500,
      viewportWidth: 390,
      viewportHeight: 844,
      visibilityState: "visible",
      passiveLoad: true,
    },
    3500
  );
  assert.strictEqual(igCtx.humanBeaconVerified, true);
  const igEval = evaluateWithLocalJevGate(
    {
      pathname: "/generated/preview.mp4",
      method: "GET",
      userAgent: "Mozilla/5.0 Instagram 310.0 Android Chrome/120.0.0.0 Mobile",
      isHttps: true,
      hasSecFetchMode: false,
      hasSecChUa: false,
      acceptEncoding: "gzip",
      isRangeRequest: true,
    },
    igCtx
  );
  assert.strictEqual(igEval.classification, "HUMAN");
  assert.strictEqual(igEval.decision, "allow");

  const pageHideHash = await hashVisitorSession("203.0.113.71", "Mozilla/5.0 Safari/605.1.15");
  const phCtx = applyBeaconToContext(
    pageHideHash,
    {
      webdriver: false,
      pointerMoves: 1,
      scrollEvents: 0,
      trustedEvents: 1,
      dwellMs: 400,
      viewportWidth: 0,
      viewportHeight: 0,
      visibilityState: "visible",
      isPageHide: true,
    },
    2000
  );
  assert.strictEqual(phCtx.headlessSignalsDetected, false);
  assert.strictEqual(phCtx.humanBeaconVerified, true);
  console.log("  ✓ [6] Parallel burst CV null, Android In-App, passive load & pagehide safe");

  // 7. Python Webdriver Remains Blocked & Trusted IP Extraction Ignores Spoofed CF Header
  const pyBotHash = await hashVisitorSession("45.148.10.62", "Mozilla/5.0 Chrome/130.0.0.0");
  let pyCtx = recordRequestInContext(pyBotHash, "/", false, 1000);
  for (let i = 1; i <= 7; i++) {
    pyCtx = recordRequestInContext(pyBotHash, `/generated/commercial-${i}.mp4`, false, 1000 + i * 500);
  }
  pyCtx = applyBeaconToContext(
    pyBotHash,
    {
      webdriver: true,
      pointerMoves: 4,
      scrollEvents: 2,
      trustedEvents: 6,
      dwellMs: 600,
      viewportWidth: 1280,
      viewportHeight: 720,
      visibilityState: "visible",
    },
    5000
  );
  const pyEval = evaluateWithLocalJevGate(
    {
      pathname: "/generated/commercial-7.mp4",
      method: "GET",
      userAgent: "Mozilla/5.0 Chrome/130.0.0.0",
      isHttps: true,
      httpVersion: "HTTP/1.1",
      hasSecFetchMode: false,
      hasSecChUa: false,
      acceptEncoding: "gzip, deflate",
      isRangeRequest: false,
    },
    pyCtx
  );
  assert.strictEqual(pyEval.classification, "MALICIOUS_BOT");
  assert.strictEqual(pyEval.decision, "block");

  delete process.env.TRUST_CLOUDFLARE_HEADERS;
  process.env.TRUSTED_PROXY_HOPS = "abc";
  assert.strictEqual(
    extractTrustedClientIp(
      new Headers({
        "cf-connecting-ip": "1.2.3.4",
        "x-vercel-forwarded-for": "9.9.9.9, 198.51.100.77",
        "x-real-ip": "203.0.113.88",
      })
    ),
    "198.51.100.77"
  );
  assert.strictEqual(
    extractTrustedClientIp(
      new Headers({
        "cf-connecting-ip": "1.2.3.4",
        "x-forwarded-for": "9.9.9.9, 198.51.100.55",
      })
    ),
    "198.51.100.55"
  );
  delete process.env.TRUSTED_PROXY_HOPS;
  console.log("  ✓ [7] Webdriver blocked; spoofed cf-connecting-ip & invalid hops guarded");

  // 8. Bounded Tarpit Semaphore + AbortSignal + Live Telemetry Counters
  const slots = await Promise.all(Array.from({ length: 65 }, () => runBoundedAsyncTarpit(15, 25)));
  assert.strictEqual(slots.filter((s) => s.acquired).length, 50);
  assert.strictEqual(slots.filter((s) => !s.acquired).length, 15);
  assert.strictEqual(getActiveTarpitSlots(), 0);

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 30);
  await runBoundedAsyncTarpit(350, 800, ac.signal);
  clearTimeout(timer);
  assert.strictEqual(getActiveTarpitSlots(), 0);

  setTemporaryBan("active_ban_test_hash", 60_000, 1000);
  recordSavedMp4Bytes(1_048_576);
  const snap = getLiveBotDefenseSnapshot(2000);
  assert.ok(snap.trackedSessions >= 5 && snap.verifiedHumanSessions >= 3);
  assert.strictEqual(snap.activeBans, 1);
  assert.strictEqual(snap.blockedProbes, 1);
  assert.strictEqual(snap.estimatedSavedMp4Bytes, 1_048_576);
  console.log("  ✓ [8] Tarpit semaphore, AbortSignal, and telemetry counters verified");
  console.log("🎉 ALL HARDENED BOT DEFENSE TESTS PASSED!");
}

runSuite().catch((err) => {
  console.error("❌ Bot defense test failed:", err);
  process.exit(1);
});
