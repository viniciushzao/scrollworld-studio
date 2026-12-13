/**
 * Domain Mail Security Service
 *
 * Provides HMAC-SHA256 webhook verification (anti-replay 300s window),
 * constant-time agent secret checks, local-part validation (`orbitflow.space`),
 * CRLF header injection defense, LGPD one-click unsubscribe tokens, and HTML XSS sanitization.
 */

import * as crypto from "node:crypto";

const DEFAULT_MAIL_DOMAIN = "orbitflow.space";
const INBOUND_MAX_SKEW_SECONDS = 300;
const LOCAL_PART_REGEX = /^[a-z0-9][a-z0-9._+-]{0,62}$/;

export interface LocalPartValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

export function getConfiguredMailDomain(): string {
  const configured = process.env.MAIL_DOMAIN?.trim().toLowerCase();
  if (configured && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(configured)) {
    return configured;
  }
  return DEFAULT_MAIL_DOMAIN;
}

export function normalizeEmailAddress(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  const angleMatch = trimmed.match(/<([^<>@\s]+@[^<>@\s]+)>/);
  return angleMatch ? angleMatch[1] : trimmed;
}

export function isValidEmailFormat(email: string): boolean {
  const normalized = normalizeEmailAddress(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) && !/[\r\n]/.test(normalized);
}

export function validateLocalPart(localPart: string): LocalPartValidationResult {
  const normalized = localPart.trim().toLowerCase();
  if (!normalized) {
    return { valid: false, normalized, error: "Identificador da caixa é obrigatório." };
  }
  if (normalized.includes("@") || /\s/.test(normalized)) {
    return { valid: false, normalized, error: "Informe apenas o nome antes do @." };
  }
  if (normalized.includes("..")) {
    return { valid: false, normalized, error: "Pontos consecutivos não são permitidos." };
  }
  if (!LOCAL_PART_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: "Use apenas letras, números, ponto, hífen, '+' ou '_' (ex: vendas, support_).",
    };
  }
  return { valid: true, normalized };
}

export function assertSafeHeaderValue(value: string): boolean {
  if (typeof value !== "string") return false;
  return !/[\r\n\0]/.test(value);
}

export function constantTimeHexOrTextEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signInboundPayload(
  rawBody: string,
  timestampSec: number,
  secret: string
): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`${timestampSec}.${rawBody}`)
    .digest("hex");
}

export function verifyInboundSignature(
  rawBody: string,
  timestampSec: number,
  signature: string,
  secret: string | undefined,
  nowSec: number = Math.floor(Date.now() / 1000)
): boolean {
  if (!secret || !signature || !Number.isFinite(timestampSec)) {
    return false;
  }
  if (Math.abs(nowSec - timestampSec) > INBOUND_MAX_SKEW_SECONDS) {
    return false;
  }
  const cleanSig = signature.startsWith("sha256=") ? signature.slice(7) : signature;
  const expected = signInboundPayload(rawBody, timestampSec, secret);
  return constantTimeHexOrTextEqual(cleanSig.toLowerCase(), expected.toLowerCase());
}

export function verifyAgentSyncSecret(provided: string | null): boolean {
  const configured = process.env.AGENT_SECRET_KEY?.trim();
  if (!provided || !configured) return false;
  return constantTimeHexOrTextEqual(provided.trim(), configured);
}

function getUnsubscribeSecret(): string {
  const configured =
    process.env.MAIL_UNSUBSCRIBE_SECRET?.trim() ||
    process.env.OTP_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") {
    throw new Error("MAIL_UNSUBSCRIBE_SECRET, OTP_SECRET, or AUTH_SECRET must be configured in production.");
  }
  return "orbitflow-local-dev-unsubscribe-secret";
}

export function createUnsubscribeToken(email: string): string {
  const normalized = normalizeEmailAddress(email);
  const payloadB64 = Buffer.from(JSON.stringify({ email: normalized }), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getUnsubscribeSecret())
    .update(payloadB64)
    .digest("base64url");
  return `${payloadB64}.${sig}`;
}

export function verifyUnsubscribeToken(token: string): { email: string } | null {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getUnsubscribeSecret())
    .update(payloadB64)
    .digest("base64url");

  if (!constantTimeHexOrTextEqual(sig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      email?: unknown;
    };
    if (typeof parsed.email !== "string" || !isValidEmailFormat(parsed.email)) {
      return null;
    }
    return { email: normalizeEmailAddress(parsed.email) };
  } catch {
    return null;
  }
}

export function sanitizeEmailHtml(html: string): string {
  if (!html || typeof html !== "string") return "";
  let clean = html;
  clean = clean.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "");
  clean = clean.replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, "");
  clean = clean.replace(/<(?:object|embed|applet|base|meta|form)\b[^>]*>/gi, "");
  clean = clean.replace(/<\/(?:object|embed|applet|base|meta|form)>/gi, "");
  clean = clean.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  clean = clean.replace(/(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text\/html)[^"']*\2/gi, '$1=$2#$2');
  clean = clean.replace(/(href|src)\s*=\s*(?:javascript|vbscript):[^\s>]+/gi, '$1="#"');
  return clean.trim();
}
