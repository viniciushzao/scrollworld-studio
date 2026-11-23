/**
 * PII Sanitizer & Privacy Guard for Product Analytics
 * Ensures no passwords, API keys, bearer tokens, credit cards, or raw sensitive
 * parameters are leaked to internal logs, database, PostHog, or Mixpanel.
 * Strictly adheres to Immutability (ADR Universal Guidelines).
 */

const SENSITIVE_KEY_PATTERNS = [
  /pass(word)?/i,
  /secret/i,
  /(?:auth|session|csrf|access|refresh|bearer|jwt|api)[-_]?token|^token$/i,
  /(?:api|secret|private|access|auth|encryption|signing|app)[-_]?key|^key$/i,
  /auth(orization)?/i,
  /bearer/i,
  /credit[-_]?card/i,
  /card[-_]?number/i,
  /cvv|cvc/i,
  /ssn/i,
  /(?:^|[_.-])pin(?:$|[_.-])|pin[-_]?code/i,
  /private[-_]?key/i,
  /webhook[-_]?secret/i,
];

const SENSITIVE_VALUE_REGEXES = [
  // Credit Card numbers (13-19 digits with spaces or hyphens)
  /\b(?:\d[ -]*?){13,19}\b/g,
  // Stripe-like secrets: sk_live_..., sk_test_..., whsec_...
  /\b(sk_live_[a-zA-Z0-9]{24,}|sk_test_[a-zA-Z0-9]{24,}|whsec_[a-zA-Z0-9]{24,})\b/g,
  // Bearer tokens or JWTs
  /\bBearer\s+[a-zA-Z0-9._-]+\b/gi,
  /\beyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\b/g,
];

// Email pattern to mask instead of completely obliterating
const EMAIL_REGEX = /\b([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/g;

/**
 * Masks an email string for analytics while preserving domain (e.g., j***n@example.com)
 */
export function maskEmail(email: string): string {
  return email.replace(EMAIL_REGEX, (_, user, domain) => {
    if (user.length <= 2) {
      return `${user[0]}*@${domain}`;
    }
    return `${user[0]}***${user[user.length - 1]}@${domain}`;
  });
}

/**
 * Anonymizes an IP address by zeroing the host portion (/24 for IPv4, /48 for IPv6)
 */
export function anonymizeIpAddress(ip?: string | null): string {
  if (!ip || typeof ip !== "string") {
    return "0.0.0.0";
  }

  const cleanIp = ip.trim();
  if (!cleanIp || cleanIp === "unknown") {
    return "0.0.0.0";
  }

  // IPv4 handling: zero the last octet (e.g., 192.168.1.123 -> 192.168.1.0)
  if (cleanIp.includes(".")) {
    const parts = cleanIp.split(".");
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.${parts[2]}.0`;
    }
  }

  // IPv6 handling: keep prefix /48 (first 3 hextets) and zero the rest
  if (cleanIp.includes(":")) {
    const parts = cleanIp.split(":");
    if (parts.length >= 3) {
      return `${parts[0]}:${parts[1]}:${parts[2]}::0`;
    }
  }

  return "0.0.0.0";
}

/**
 * Produces a deterministic non-reversible pseudo-identifier from an IP address.
 * Uses pure JS deterministic hashing to ensure browser and server compatibility.
 */
export function hashIpIdentifier(ip: string, salt = "scrollworld_telemetry_salt"): string {
  const normalized = anonymizeIpAddress(ip);
  const str = `${salt}:${normalized}`;
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const p1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const p2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `anon_${p1}${p2}`;
}

/**
 * Sanitizes URL strings by stripping authentication tokens and sensitive query parameters
 * Retains safe analytics parameters (UTM tags, ref, tab, etc.)
 */
export function sanitizeUrlString(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== "string") return rawUrl;

  try {
    const hasProtocol = rawUrl.startsWith("http://") || rawUrl.startsWith("https://");
    const parsed = new URL(hasProtocol ? rawUrl : `https://scrollworld.studio${rawUrl.startsWith("/") ? "" : "/"}${rawUrl}`);

    const safeSearchParams = new URLSearchParams();
    const ALLOWED_QUERY_KEYS = new Set([
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "ref",
      "tab",
      "page",
      "plan",
      "filter",
      "sort",
      "status",
    ]);

    for (const [key, value] of parsed.searchParams.entries()) {
      const lowerKey = key.toLowerCase();
      const isSensitiveKey = SENSITIVE_KEY_PATTERNS.some((p) => p.test(lowerKey));
      if (!isSensitiveKey && (ALLOWED_QUERY_KEYS.has(lowerKey) || lowerKey.startsWith("utm_"))) {
        safeSearchParams.append(key, value);
      }
    }

    parsed.search = safeSearchParams.toString();
    parsed.hash = "";

    return hasProtocol
      ? parsed.toString()
      : `${parsed.pathname}${parsed.search ? parsed.search : ""}`;
  } catch {
    return rawUrl.split("?")[0];
  }
}

/**
 * Sanitizes a primitive string value
 */
function sanitizeString(value: string): string {
  let sanitized = value;
  for (const regex of SENSITIVE_VALUE_REGEXES) {
    sanitized = sanitized.replace(regex, "[REDACTED]");
  }
  sanitized = maskEmail(sanitized);
  return sanitized;
}

/**
 * Recursively sanitizes any payload, redacting sensitive keys, URLs, and regex matches.
 * Returns a new object without mutating the original input.
 */
export function sanitizePII<T>(data: T): T {
  if (data === null || data === undefined) {
    return data;
  }

  if (typeof data === "string") {
    return sanitizeString(data) as unknown as T;
  }

  if (typeof data !== "object") {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map((item) => sanitizePII(item)) as unknown as T;
  }

  // Handle plain objects
  const sanitizedObj: Record<string, any> = {};

  for (const [key, val] of Object.entries(data as Record<string, any>)) {
    const isTokenMetric =
      /token/i.test(key) &&
      /(?:count|usage|used|total|consumed|budget|limit)/i.test(key);

    const isKeySensitive =
      !isTokenMetric &&
      SENSITIVE_KEY_PATTERNS.some((pattern) => pattern.test(key));

    const isUrlKey = /^(?:url|referrer|path|location|page_url|href)$/i.test(key);

    if (isKeySensitive) {
      sanitizedObj[key] = "[REDACTED]";
    } else if (isUrlKey && typeof val === "string") {
      sanitizedObj[key] = sanitizeUrlString(val);
    } else if (typeof val === "string") {
      sanitizedObj[key] = sanitizeString(val);
    } else if (typeof val === "object" && val !== null) {
      sanitizedObj[key] = sanitizePII(val);
    } else {
      sanitizedObj[key] = val;
    }
  }

  return sanitizedObj as T;
}
