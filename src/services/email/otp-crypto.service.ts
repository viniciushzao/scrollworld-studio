/**
 * Cryptographic OTP Generation & Constant-Time Verification Service
 *
 * Security Invariants (AGENTS.md & SPEC.md):
 * 1. Exclusively uses `crypto.randomInt(100000, 999999)` from `node:crypto` (Math.random is strictly forbidden).
 * 2. Never persists or returns plaintext OTP hashes; computes 64-character hex HMAC-SHA256 digests.
 * 3. Validates hashes using `crypto.timingSafeEqual` to prevent timing attacks.
 */

import * as crypto from "node:crypto";

const DEFAULT_DEV_OTP_SECRET = "scrollworld_studio_otp_hmac_secret_2026_default_key_32chars";

export function getOtpSecret(): string {
  const secret = process.env.OTP_SECRET || process.env.AUTH_SECRET;
  if (secret && secret.trim().length > 0) {
    return secret.trim();
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("CRITICAL: OTP_SECRET environment variable must be configured in production");
  }
  return DEFAULT_DEV_OTP_SECRET;
}

/**
 * Generates a cryptographically secure 6-digit numeric OTP code between 100000 and 999999.
 */
export function generateOtpCode(): string {
  return crypto.randomInt(100000, 999999).toString();
}

/**
 * Computes a 64-character hexadecimal HMAC-SHA256 digest of the 6-digit OTP code.
 */
export function hashOtpCode(code: string, secretOverride?: string): string {
  const cleanCode = code.trim();
  const secret = secretOverride || getOtpSecret();
  return crypto.createHmac("sha256", secret).update(cleanCode).digest("hex");
}

/**
 * Validates a plaintext 6-digit code against a stored hexadecimal HMAC-SHA256 hash
 * using constant-time buffer comparison (`crypto.timingSafeEqual`).
 */
export function verifyOtpCode(
  candidateCode: string,
  storedCodeHash: string,
  secretOverride?: string
): boolean {
  if (!candidateCode || !storedCodeHash) {
    return false;
  }

  try {
    const candidateHash = hashOtpCode(candidateCode, secretOverride);
    if (candidateHash.length !== storedCodeHash.length) {
      return false;
    }

    const candidateBuffer = Buffer.from(candidateHash, "utf-8");
    const storedBuffer = Buffer.from(storedCodeHash, "utf-8");

    if (candidateBuffer.length !== storedBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(candidateBuffer, storedBuffer);
  } catch {
    return false;
  }
}

/**
 * Constant-time string comparison for webhook secret tokens.
 */
export function verifySecretTokenTimingSafe(
  providedToken: string | null | undefined,
  expectedSecret: string | null | undefined
): boolean {
  if (!providedToken || !expectedSecret) {
    return false;
  }

  try {
    const cleanProvided = providedToken.trim();
    const cleanExpected = expectedSecret.trim();
    if (!cleanProvided || !cleanExpected) {
      return false;
    }

    const hashProvided = crypto.createHash("sha256").update(cleanProvided).digest();
    const hashExpected = crypto.createHash("sha256").update(cleanExpected).digest();

    if (hashProvided.length !== hashExpected.length) {
      return false;
    }

    return crypto.timingSafeEqual(hashProvided, hashExpected);
  } catch {
    return false;
  }
}
