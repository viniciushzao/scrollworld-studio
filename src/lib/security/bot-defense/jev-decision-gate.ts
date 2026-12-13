import { BotContextSnapshot, JevGateEvaluation, RequestFingerprint } from "./types";
import { computeDeterministicScore, computeInterArrivalCv } from "./deterministic-scorer";

/**
 * Local System-One Probabilistic Decision Gate ($0.00, < 2ms, zero external API keys).
 * Conservative policy: when in doubt, never block a real human user.
 */
function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

export function evaluateWithLocalJevGate(
  fp: RequestFingerprint,
  ctx: BotContextSnapshot
): JevGateEvaluation {
  const det = computeDeterministicScore(fp, ctx);

  if (det.classification === "SCANNER_PROBE") {
    return {
      probability: 0.99,
      classification: det.classification,
      decision: "block",
      score: det.score,
      reasons: det.reasons,
    };
  }

  if (det.classification === "VERIFIED_SEO_BOT") {
    const isAbusiveMp4 = fp.pathname.endsWith(".mp4") && ctx.mp4Requests > 4;
    return {
      probability: 0.1,
      classification: det.classification,
      decision: isAbusiveMp4 ? "throttle" : "allow",
      score: det.score,
      reasons: isAbusiveMp4
        ? [...det.reasons, "Throttling heavy .mp4 fetch for crawler."]
        : det.reasons,
    };
  }

  if (det.classification === "HUMAN") {
    return {
      probability: 0.08,
      classification: det.classification,
      decision: "allow",
      score: det.score,
      reasons: det.reasons,
    };
  }

  const cv = computeInterArrivalCv(ctx.recentTimestampsMs);
  const isAppleMedia = fp.userAgent.toLowerCase().includes("applecoremedia");
  const linearLogit =
    -2.2 +
    (det.score / 100) * 3.1 +
    (ctx.headlessSignalsDetected ? 1.1 : 0) +
    (ctx.humanBeaconVerified ? -2.5 : 0) +
    (cv !== null && cv < 0.25 ? 0.8 : -0.3) +
    (ctx.mp4Requests >= 6 && !isAppleMedia ? 0.9 : 0);

  const probability = Number(sigmoid(linearLogit).toFixed(4));

  // Conservative thresholds: only block when confidence >= 0.88 and zero human beacon
  if (probability >= 0.88 && !ctx.humanBeaconVerified && ctx.totalRequests >= 4) {
    return {
      probability,
      classification: "MALICIOUS_BOT",
      decision: "block",
      score: det.score,
      reasons: [...det.reasons, `System-One probability=${probability} (>= 0.88).`],
    };
  }

  if (probability >= 0.72 && !ctx.humanBeaconVerified && ctx.totalRequests >= 4) {
    return {
      probability,
      classification: "GRAY_ZONE",
      decision: "tarpit",
      score: det.score,
      reasons: [...det.reasons, `Gray zone tarpit (p=${probability}).`],
    };
  }

  if (probability >= 0.55 && fp.pathname.endsWith(".mp4") && !ctx.humanBeaconVerified) {
    return {
      probability,
      classification: "GRAY_ZONE",
      decision: "throttle",
      score: det.score,
      reasons: [...det.reasons, `Light .mp4 bandwidth protection (p=${probability}).`],
    };
  }

  // When in doubt, always allow the user cleanly
  return {
    probability,
    classification: det.classification,
    decision: "allow",
    score: det.score,
    reasons: [...det.reasons, `In-doubt human-safe allow (p=${probability}).`],
  };
}
