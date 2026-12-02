/**
 * Verified Email Account Guard Middleware (`PENDENTE` vs `ATIVO`)
 *
 * Enforces SPEC.md Section 1.1 & AGENTS.md:
 * - Blocks authenticated users whose account status is `'PENDENTE'` from accessing
 *   `/studio` or critical AI generation / rendering routes.
 * - Redirects browser navigation requests (`/studio`, `/dashboard`) to `/verify-email`.
 * - Rejects API requests (`/api/render`, `/api/intake`, `/api/projects`, etc.) with
 *   `HTTP 403 Forbidden` (`EMAIL_NOT_VERIFIED`).
 */

import { NextRequest, NextResponse } from "next/server";
import { AuthUser } from "./rbac";
import { buildPublicUrl } from "./public-url";

export function isPendingVerificationUser(
  user: AuthUser | null | undefined
): boolean {
  if (!user || user.role === "GUEST" || user.isAnonymous) {
    return false;
  }
  return user.status === "PENDENTE";
}

export function isBlockedAccountUser(
  user: AuthUser | null | undefined
): boolean {
  if (!user || user.role === "GUEST" || user.isAnonymous) {
    return false;
  }
  return user.status === "BLOQUEADO";
}

/**
 * Evaluates whether an authenticated user has a verified email (`status !== 'PENDENTE'`).
 * Returns a redirect `NextResponse` (for UI routes) or `403 JSON` (for API routes) when blocked,
 * or `null` when the request is allowed to proceed.
 */
export function enforceVerifiedEmailGuard(
  request: NextRequest,
  authUser: AuthUser | null | undefined,
  isApiRoute: boolean
): NextResponse | null {
  if (!authUser || authUser.role === "GUEST" || authUser.isAnonymous) {
    return null;
  }

  if (isBlockedAccountUser(authUser)) {
    if (isApiRoute) {
      return NextResponse.json(
        {
          success: false,
          error: "Account Blocked",
          code: "ACCOUNT_BLOCKED",
          message:
            "Sua conta foi bloqueada devido a falha permanente de verificação ou denúncia de spam.",
        },
        {
          status: 403,
          headers: {
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "SAMEORIGIN",
            "Referrer-Policy": "strict-origin-when-cross-origin",
            "Cross-Origin-Opener-Policy": "same-origin",
          },
        }
      );
    }

    const loginUrl = buildPublicUrl("/login", request);
    loginUrl.searchParams.set("error", "ACCOUNT_BLOCKED");
    return NextResponse.redirect(loginUrl);
  }

  if (isPendingVerificationUser(authUser)) {
    if (isApiRoute) {
      return NextResponse.json(
        {
          success: false,
          error: "Email Not Verified",
          code: "EMAIL_NOT_VERIFIED",
          requiresEmailVerification: true,
          verifyUrl: "/verify-email",
          message:
            "Sua conta está aguardando verificação de e-mail (status PENDENTE). Valide o código de 6 dígitos enviado para sua caixa de entrada.",
        },
        {
          status: 403,
          headers: {
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "SAMEORIGIN",
            "Referrer-Policy": "strict-origin-when-cross-origin",
            "Cross-Origin-Opener-Policy": "same-origin",
          },
        }
      );
    }

    const verifyUrl = buildPublicUrl("/verify-email", request);
    if (authUser.email) {
      verifyUrl.searchParams.set("email", authUser.email);
    }
    return NextResponse.redirect(verifyUrl);
  }

  return null;
}
