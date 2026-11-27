/**
 * Authentication & Security Gateway (ADR-002 & ADR-003)
 *
 * Consolidates RBAC, JWT cryptographic signing/verification,
 * request token extraction, and Open Redirect defenses.
 */

import {
  UserRole,
  Permission,
  ROLE_PERMISSIONS,
  ROLE_HIERARCHY,
  AuthUser,
  AUTH_HEADERS,
  SESSION_COOKIES,
  hasPermission,
  hasMinimumRole,
  isGuest,
  verifyProjectOwnership,
} from "./rbac";

import {
  getAuthSecret,
  base64UrlDecode,
  base64UrlEncode,
  deriveUserIdFromEmail,
  verifyHmacSha256,
  signHmacSha256,
  verifyJwtHs256,
  verifyAuthToken,
  createAuthToken,
} from "./jwt";
import {
  getUserSecurityOverrideAsync,
  isTokenSignatureRevokedAsync,
} from "./session-revocation-store";

// Re-export all RBAC primitives & constants
export type { UserRole, Permission, AuthUser };
export {
  ROLE_PERMISSIONS,
  ROLE_HIERARCHY,
  AUTH_HEADERS,
  SESSION_COOKIES,
  hasPermission,
  hasMinimumRole,
  isGuest,
  verifyProjectOwnership,
};

// Re-export all JWT & Cryptographic primitives
export {
  getAuthSecret,
  base64UrlDecode,
  base64UrlEncode,
  deriveUserIdFromEmail,
  verifyHmacSha256,
  signHmacSha256,
  verifyJwtHs256,
  verifyAuthToken,
  createAuthToken,
};

/**
 * Extracts session token from cookies, Authorization header, or API key header
 */
export function extractTokenFromRequest(
  headers: Headers,
  cookies?: { get: (name: string) => { value: string } | undefined }
): string | null {
  // 1. Check Authorization header
  const authHeader = headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.substring(7).trim();
  }

  // 2. Check x-api-key header
  const apiKey = headers.get("x-api-key");
  if (apiKey) {
    return apiKey.trim();
  }

  // 3. Check Auth.js & NextAuth Cookies
  if (cookies) {
    for (const cookieName of SESSION_COOKIES) {
      const cookie = cookies.get(cookieName);
      if (cookie?.value) {
        return cookie.value;
      }
    }
  } else {
    // Parse cookie string from headers
    const cookieHeader = headers.get("cookie");
    if (cookieHeader) {
      const pairs = cookieHeader.split(";");
      for (const pair of pairs) {
        const [rawName, rawVal] = pair.trim().split("=");
        if (rawName && rawVal && (SESSION_COOKIES as readonly string[]).includes(rawName)) {
          return decodeURIComponent(rawVal);
        }
      }
    }
  }

  return null;
}

/**
 * Extracts verified user identity injected by middleware in request headers
 */
export function getAuthenticatedUser(headers: Headers): AuthUser | null {
  const userId = headers.get(AUTH_HEADERS.USER_ID);
  if (!userId) return null;

  const roleHeader = (headers.get(AUTH_HEADERS.USER_ROLE) || "CREATOR").toUpperCase();
  const role: UserRole = ["GUEST", "CREATOR", "PRO", "ADMIN"].includes(roleHeader)
    ? (roleHeader as UserRole)
    : "CREATOR";

  const email = headers.get(AUTH_HEADERS.USER_EMAIL) || undefined;
  const rawStatus = headers.get(AUTH_HEADERS.USER_STATUS)?.toUpperCase();
  const status: "PENDENTE" | "ATIVO" | "BLOQUEADO" | undefined =
    rawStatus === "PENDENTE" || rawStatus === "ATIVO" || rawStatus === "BLOQUEADO"
      ? (rawStatus as "PENDENTE" | "ATIVO" | "BLOQUEADO")
      : undefined;

  if (status === "BLOQUEADO") {
    return null;
  }

  return {
    id: userId,
    role,
    email,
    ...(status ? { status } : {}),
    isAnonymous: userId.startsWith("guest_") || role === "GUEST",
  };
}

/**
 * Resolves user from request headers (injected by middleware or direct Bearer/API token)
 */
export async function authenticateUserFromRequest(
  headers: Headers,
  cookies?: { get: (name: string) => { value: string } | undefined }
): Promise<AuthUser | null> {
  const token = extractTokenFromRequest(headers, cookies);
  const direct = getAuthenticatedUser(headers);
  if (direct && direct.role !== "GUEST") {
    if (direct.status === "BLOQUEADO") {
      return null;
    }
    if (token) {
      const parts = token.trim().replace(/^Bearer\s+/i, "").split(".");
      if (parts.length === 3 && parts[2]) {
        if (await isTokenSignatureRevokedAsync(parts[2])) {
          return null;
        }
      }
    }
    const override = await getUserSecurityOverrideAsync(direct.id);
    if (override) {
      if (override.status === "BLOQUEADO") {
        return null;
      }
      if (override.revokedBeforeMs && token) {
        const parts = token.trim().replace(/^Bearer\s+/i, "").split(".");
        if (parts.length === 3 && parts[1]) {
          try {
            const payload = JSON.parse(base64UrlDecode(parts[1])) as { iat?: unknown };
            const iatSec = typeof payload.iat === "number" ? payload.iat : 0;
            const revokedBeforeSec = Math.floor(override.revokedBeforeMs / 1000);
            if (revokedBeforeSec > 0 && (iatSec <= 0 || iatSec < revokedBeforeSec)) {
              return null;
            }
          } catch {
            return null;
          }
        }
      }
      const effectiveStatus = override.status ?? direct.status;
      return {
        ...direct,
        role: override.role ?? direct.role,
        ...(effectiveStatus ? { status: effectiveStatus } : {}),
      };
    }
    return direct;
  }
  if (token) {
    const verified = await verifyAuthToken(token);
    if (verified && verified.status === "BLOQUEADO") {
      return null;
    }
    return verified;
  }
  return null;
}

/**
 * Open Redirect Defense:
 * Validates that callbackUrl is a relative path starting with / and prevents protocol-relative,
 * backslash, CRLF, and recursive /login or /register loops.
 */
export function sanitizeCallbackUrl(
  url?: string | null,
  fallback = "/studio"
): string {
  if (!url || typeof url !== "string") return fallback;
  const trimmed = url.trim();

  // Reject empty string
  if (!trimmed) return fallback;

  // Reject control characters, carriage returns, newlines, null bytes (CRLF / header injection defense)
  if (/[\x00-\x1F\x7F]/.test(trimmed)) {
    return fallback;
  }

  // Must begin with a single slash; reject // (protocol-relative) and /\ (backslash bypass)
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback;
  }

  // Reject any backslashes in raw path (common Windows / browser normalization exploit)
  if (trimmed.includes("\\")) {
    return fallback;
  }

  // Reject anything containing URL schemes like "http:", "https:", "javascript:", "data:", "vbscript:"
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return fallback;
  }

  // Decoded check: defense against URL-encoded backslash (%5C), forward slash (%2F), protocol-relative (%2F%2F) bypasses
  try {
    let decoded = trimmed;
    // Decode up to 2 times to prevent double-encoding evasion (%252F -> %2F -> /)
    for (let i = 0; i < 2; i++) {
      if (decoded.includes("%")) {
        decoded = decodeURIComponent(decoded);
      }
    }

    if (
      decoded.startsWith("//") ||
      decoded.startsWith("/\\") ||
      decoded.includes("\\") ||
      /[\x00-\x1F\x7F]/.test(decoded) ||
      /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(decoded) ||
      /^\/(login|register)([/?#;]|$)/i.test(decoded)
    ) {
      return fallback;
    }
  } catch {
    // Malformed URI encoding -> reject immediately to fallback
    return fallback;
  }

  // Reject redirect loops back to login or register (case-insensitive and covers ?, /, #, ;, or end-of-path)
  if (/^\/(login|register)([/?#;]|$)/i.test(trimmed)) {
    return fallback;
  }

  return trimmed;
}
