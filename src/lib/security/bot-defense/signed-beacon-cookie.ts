import { getAuthSecret, base64UrlEncodeBytes } from "@/lib/security/jwt";

export const BOT_BEACON_COOKIE_NAME = "of_bot_hb";

export interface SignedBeaconClaims {
  ipHash: string;
  hv: 0 | 1;
  hl: 0 | 1;
  exp: number;
}

export function extractIpPrefix(ip: string): string {
  const trimmed = ip.trim();
  if (!trimmed || trimmed.toLowerCase() === "unknown") {
    return "unknown";
  }

  const ipv4Candidate = trimmed.startsWith("::ffff:") ? trimmed.slice(7) : trimmed;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ipv4Candidate)) {
    const octets = ipv4Candidate.split(".");
    return `${octets[0]}.${octets[1]}.${octets[2]}.0/24`;
  }

  if (trimmed.includes(":")) {
    const groups = trimmed.split(":").slice(0, 3);
    return `${groups.join(":")}::/48`;
  }

  return trimmed;
}

async function computeHmacBytes(data: string): Promise<Uint8Array> {
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(getAuthSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await globalThis.crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return new Uint8Array(sig);
}

export async function hmacPseudonym(input: string, prefix: string): Promise<string> {
  const digest = await computeHmacBytes(input);
  let hex = "";
  for (let i = 0; i < 16; i++) {
    hex += digest[i].toString(16).padStart(2, "0");
  }
  return `${prefix}_${hex}`;
}

export async function hashIpPrefix(ip: string): Promise<string> {
  const prefix = extractIpPrefix(ip);
  if (prefix === "unknown") {
    return "unknown";
  }
  return hmacPseudonym(prefix, "ip");
}

export async function hashVisitorSession(ip: string, userAgent: string): Promise<string> {
  return hmacPseudonym(`${ip.trim()}|${userAgent.trim()}`, "bfp");
}

function encodeBase64UrlString(input: string): string {
  return base64UrlEncodeBytes(new TextEncoder().encode(input));
}

function decodeBase64UrlString(b64u: string): string | null {
  try {
    const padded = b64u.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64u.length + 3) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

async function computeHmacBase64Url(data: string): Promise<string> {
  const digest = await computeHmacBytes(data);
  return base64UrlEncodeBytes(digest);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function signBeaconCookie(claims: SignedBeaconClaims): Promise<string> {
  const payload = encodeBase64UrlString(JSON.stringify(claims));
  const sig = await computeHmacBase64Url(payload);
  return `${payload}.${sig}`;
}

export async function verifyBeaconCookie(
  rawCookie: string | undefined,
  expectedIpHash: string,
  nowSec: number = Math.floor(Date.now() / 1000)
): Promise<SignedBeaconClaims | null> {
  if (!rawCookie || !expectedIpHash || expectedIpHash === "unknown") {
    return null;
  }
  const dotIdx = rawCookie.indexOf(".");
  if (dotIdx <= 0 || dotIdx >= rawCookie.length - 1) return null;

  const payloadB64 = rawCookie.slice(0, dotIdx);
  const sig = rawCookie.slice(dotIdx + 1);
  const expectedSig = await computeHmacBase64Url(payloadB64);
  if (!constantTimeEqual(sig, expectedSig)) return null;

  const decoded = decodeBase64UrlString(payloadB64);
  if (!decoded) return null;

  try {
    const parsed = JSON.parse(decoded) as SignedBeaconClaims;
    if (
      !parsed.ipHash ||
      parsed.ipHash === "unknown" ||
      parsed.ipHash !== expectedIpHash ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= nowSec
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
