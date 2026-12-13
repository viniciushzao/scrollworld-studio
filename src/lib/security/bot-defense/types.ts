export type BotDecision = "allow" | "throttle" | "tarpit" | "block";

export type BotClassification =
  | "VERIFIED_SEO_BOT"
  | "HUMAN"
  | "GRAY_ZONE"
  | "MALICIOUS_BOT"
  | "SCANNER_PROBE";

export interface BehavioralBeaconPayload {
  webdriver: boolean;
  pointerMoves: number;
  scrollEvents: number;
  trustedEvents: number;
  dwellMs: number;
  viewportWidth: number;
  viewportHeight: number;
  visibilityState?: string;
  isPageHide?: boolean;
  passiveLoad?: boolean;
}

export interface BotContextSnapshot {
  sessionHash: string;
  firstSeenMs: number;
  lastSeenMs: number;
  totalRequests: number;
  htmlRequests: number;
  assetRequests: number;
  mp4Requests: number;
  uniqueMp4Paths: string[];
  seenMp4Ranges: string[];
  estimatedMp4Bytes: number;
  probeHits: number;
  recentTimestampsMs: number[];
  recentPaths: string[];
  humanBeaconVerified: boolean;
  headlessSignalsDetected: boolean;
  bannedUntilMs: number;
}

export interface RequestFingerprint {
  pathname: string;
  method: string;
  userAgent: string;
  isHttps?: boolean;
  httpVersion?: string;
  hasSecFetchMode: boolean;
  hasSecChUa: boolean;
  acceptEncoding: string;
  isRangeRequest: boolean;
  rangeHeader?: string | null;
}

export interface JevGateEvaluation {
  probability: number;
  classification: BotClassification;
  decision: BotDecision;
  score: number;
  reasons: string[];
}

export interface LiveBotDefenseSnapshot {
  trackedSessions: number;
  verifiedHumanSessions: number;
  activeBans: number;
  blockedProbes: number;
  estimatedSavedMp4Bytes: number;
  recentSuspects: Array<{
    sessionHash: string;
    probeHits: number;
    mp4Requests: number;
    estimatedMp4Bytes: number;
    headlessSignalsDetected: boolean;
    lastPath: string;
    lastSeenIso: string;
  }>;
}
