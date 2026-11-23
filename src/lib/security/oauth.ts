/**
 * Enterprise OAuth 2.0 / OIDC Integration Service for Google and GitHub
 *
 * Implements:
 * 1. Cryptographic anti-CSRF state token generation and verification
 * 2. Strict base URL resolution preventing redirect_uri poisoning
 * 3. Token exchange & user profile normalization via oauth-providers
 * 4. Prisma User & Account database upsert with in-memory fallback
 */

import * as crypto from "crypto";
import { UserRepository, DBUser } from "@/lib/db/user-repository";
import { AccountRepository, DBAccount } from "@/lib/db/account-repository";
import { CreditRepository } from "@/lib/db/credit-repository";
import { sanitizeCallbackUrl, getAuthSecret, base64UrlEncode, base64UrlDecode } from "@/lib/security/auth";
import {
  OAuthProvider,
  OAuthConfigStatus,
  OAuthTokens,
  OAuthUserProfile,
  getOAuthConfigStatus,
  buildAuthorizationUrl,
  exchangeOAuthCode,
  fetchGoogleProfile,
  fetchGithubProfile,
  fetchOAuthUserProfile,
} from "./oauth-providers";

// Re-export provider types and functions
export type { OAuthProvider, OAuthConfigStatus, OAuthTokens, OAuthUserProfile };
export {
  getOAuthConfigStatus,
  buildAuthorizationUrl,
  exchangeOAuthCode,
  fetchGoogleProfile,
  fetchGithubProfile,
  fetchOAuthUserProfile,
};

/**
 * Resolves the application public base URL for OAuth callbacks.
 * In production, strictly trusts environment variables (APP_URL / NEXTAUTH_URL)
 * and ignores incoming request headers to prevent Host/redirect_uri poisoning.
 */
export function getAppBaseUrl(req?: Request): string {
  if (process.env.NEXTAUTH_URL) {
    return process.env.NEXTAUTH_URL.replace(/\/+$/, "");
  }
  if (process.env.APP_URL) {
    return process.env.APP_URL.replace(/\/+$/, "");
  }
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  }

  // In production, NEVER trust x-forwarded-host or host headers to prevent redirect_uri poisoning
  if (process.env.NODE_ENV === "production") {
    return "https://scrollworld.studio";
  }

  if (req) {
    const rawHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
    const proto = req.headers.get("x-forwarded-proto") || "http";
    if (rawHost) {
      // Strip potentially malicious characters, newlines or spaces from host header
      const cleanHost = rawHost.replace(/[^a-zA-Z0-9.:_-]/g, "");
      if (cleanHost) {
        return `${proto}://${cleanHost}`;
      }
    }
  }

  return "http://localhost:3000";
}

/**
 * Computes standard callback URL for provider
 */
export function getOAuthRedirectUri(provider: OAuthProvider, req?: Request): string {
  const baseUrl = getAppBaseUrl(req);
  return `${baseUrl}/api/auth/callback/${provider}`;
}

/**
 * Signs anti-CSRF state token containing a random nonce, provider binding, and sanitized callbackUrl
 */
export function createOAuthState(
  callbackUrl = "/studio",
  provider?: OAuthProvider
): { state: string; signedCookieValue: string } {
  const nonce = crypto.randomBytes(24).toString("hex");
  const sanitizedUrl = sanitizeCallbackUrl(callbackUrl, "/studio");
  const payload = {
    nonce,
    provider: provider || undefined,
    callbackUrl: sanitizedUrl,
    issuedAt: Date.now(),
  };

  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const secret = getAuthSecret();
  const signature = crypto.createHmac("sha256", secret).update(payloadB64).digest("base64url");
  const signedCookieValue = `${payloadB64}.${signature}`;

  return {
    state: nonce,
    signedCookieValue,
  };
}

/**
 * Verifies signed state cookie against the state query parameter from the OAuth callback.
 * Safely guards against timingSafeEqual buffer length mismatch exceptions and cross-provider replay.
 */
export function verifyOAuthState(
  receivedState: string | null | undefined,
  signedCookieValue: string | null | undefined,
  expectedProvider?: OAuthProvider
): { valid: boolean; callbackUrl: string } {
  const fallback = "/studio";

  if (!receivedState || !signedCookieValue) {
    return { valid: false, callbackUrl: fallback };
  }

  const parts = signedCookieValue.split(".");
  if (parts.length !== 2) {
    return { valid: false, callbackUrl: fallback };
  }

  try {
    const [payloadB64, signature] = parts;
    const secret = getAuthSecret();
    const expectedSig = crypto.createHmac("sha256", secret).update(payloadB64).digest("base64url");

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSig);

    // Prevent ERR_CRYPTO_TIMING_SAFE_EQUAL_LENGTH exception
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return { valid: false, callbackUrl: fallback };
    }

    const payload = JSON.parse(base64UrlDecode(payloadB64));
    if (!payload || typeof payload !== "object") {
      return { valid: false, callbackUrl: fallback };
    }

    // Check nonce match
    if (payload.nonce !== receivedState) {
      return { valid: false, callbackUrl: fallback };
    }

    // Check provider match if state was bound to a specific provider
    if (expectedProvider && payload.provider && payload.provider !== expectedProvider) {
      return { valid: false, callbackUrl: fallback };
    }

    // Check expiration (max 15 minutes)
    if (Date.now() - payload.issuedAt > 15 * 60 * 1000) {
      return { valid: false, callbackUrl: fallback };
    }

    return {
      valid: true,
      callbackUrl: sanitizeCallbackUrl(payload.callbackUrl, fallback),
    };
  } catch {
    return { valid: false, callbackUrl: fallback };
  }
}

/**
 * Reconciles an authenticated OAuth user with PostgreSQL Prisma models User and Account
 */
export async function reconcileOAuthUser(
  provider: OAuthProvider,
  profile: OAuthUserProfile,
  tokens: OAuthTokens
): Promise<{ user: DBUser; account: DBAccount }> {
  // 1. Check if account already exists
  const existingAccount = await AccountRepository.findByProvider(provider, profile.id);

  let userId: string;
  let userRole: import("./auth").UserRole = "CREATOR";
  let userStatus: "PENDENTE" | "ATIVO" | "BLOQUEADO" = "ATIVO";
  let emailVerifiedAt: Date = new Date();

  if (existingAccount) {
    userId = existingAccount.userId;
    const existingUser = await UserRepository.findById(userId);
    if (existingUser) {
      userRole = existingUser.role;
      userStatus = existingUser.status === "BLOQUEADO" ? "BLOQUEADO" : "ATIVO";
      emailVerifiedAt = existingUser.emailVerifiedAt || new Date();
    }
  } else {
    // 2. Check if user exists by email
    const existingUser = await UserRepository.findByEmail(profile.email);
    userId = existingUser?.id || `usr_${crypto.randomBytes(8).toString("hex")}`;
    if (existingUser) {
      userRole = existingUser.role;
      userStatus = existingUser.status === "BLOQUEADO" ? "BLOQUEADO" : "ATIVO";
      emailVerifiedAt = existingUser.emailVerifiedAt || new Date();
    }
  }

  // 3. Upsert User (preserving existing role if assigned and marking verified via OAuth)
  const user = await UserRepository.upsertUser({
    id: userId,
    email: profile.email,
    name: profile.name,
    image: profile.image,
    role: userRole,
    status: userStatus,
    emailVerifiedAt,
  });

  if (user.status === "ATIVO") {
    try {
      await CreditRepository.grantWelcomeCreditsIdempotent(user.id);
    } catch {}
  }

  // 4. Upsert Account
  const account = await AccountRepository.upsertAccount({
    userId: user.id,
    type: "oauth",
    provider,
    providerAccountId: profile.id,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    expires_at: tokens.expires_at,
    token_type: tokens.token_type,
    scope: tokens.scope,
    id_token: tokens.id_token,
  });

  return { user, account };
}
