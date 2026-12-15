import { NextRequest, NextResponse } from "next/server";
import {
  extractTokenFromRequest,
  verifyAuthToken,
  AUTH_HEADERS,
  AuthUser,
  UserRole,
  hasMinimumRole,
  sanitizeCallbackUrl,
  SESSION_COOKIES,
} from "@/lib/security/auth";
import { enforceVerifiedEmailGuard } from "@/lib/security/require-verified-email.middleware";
import { isMailHubOwner } from "@/lib/security/require-mail-hub-owner";
import { buildPublicUrl } from "@/lib/security/public-url";
import { evaluateBotDefenseMiddleware } from "@/lib/security/bot-defense/middleware-guard";

/**
 * Next.js Edge Route Guard & Identity Injection Middleware (ADR-002 & ADR-003)
 *
 * Enforces OWASP Top 10 API Security controls:
 * 1. Sanitizes/strips spoofed client headers (x-user-id, x-user-role, x-user-email).
 * 2. Authenticates HS256 JWT session tokens, Bearer tokens, and API keys.
 * 3. Enforces RBAC access control on private pages (/studio, /dashboard, /admin)
 *    and protected APIs (/api/projects, /api/render, /api/intake, /api/sse, /api/analytics/funnel).
 * 4. Injects cryptographically verified user identity headers downstream.
 */

interface RouteProtection {
  path: string;
  isApi: boolean;
  minRole: UserRole;
}

const PROTECTED_ROUTES: RouteProtection[] = [
  // Admin-only routes (Edge RBAC)
  { path: "/admin", isApi: false, minRole: "ADMIN" },
  { path: "/api/analytics/funnel", isApi: true, minRole: "ADMIN" },
  { path: "/api/admin/commercial", isApi: true, minRole: "ADMIN" },
  { path: "/api/admin/approvals", isApi: true, minRole: "ADMIN" },
  { path: "/api/admin/bot-defense", isApi: true, minRole: "ADMIN" },
  { path: "/api/admin/growth", isApi: true, minRole: "ADMIN" },
  { path: "/api/admin/mail", isApi: true, minRole: "ADMIN" },

  // Creator & Authenticated routes
  { path: "/studio", isApi: false, minRole: "CREATOR" },
  { path: "/dashboard", isApi: false, minRole: "CREATOR" },
  { path: "/api/sse", isApi: true, minRole: "CREATOR" },
  { path: "/api/projects", isApi: true, minRole: "CREATOR" },
  { path: "/api/render", isApi: true, minRole: "CREATOR" },
  { path: "/api/intake", isApi: true, minRole: "CREATOR" },
  { path: "/api/credits", isApi: true, minRole: "CREATOR" },
  { path: "/api/upload", isApi: true, minRole: "CREATOR" },
  { path: "/api/billing", isApi: true, minRole: "CREATOR" },
  { path: "/api/consent", isApi: true, minRole: "CREATOR" },
  { path: "/api/me", isApi: true, minRole: "CREATOR" },
  { path: "/api/dsar/automated-review", isApi: true, minRole: "CREATOR" },
];

const PUBLIC_API_EXEMPTIONS = [
  "/api/health",
  "/api/auth",
  "/api/webhooks",
  "/api/mail/unsubscribe",
  "/api/mail/signature",
  "/api/internal/email-health",
  "/api/internal/bot-incident",
  "/api/cron/retention",
  "/api/admin/agent-sync",
  "/api/admin/growth/sync",
  "/api/admin/mail/outbound-sync",
  "/api/security/bot-beacon",
];

function getRouteProtection(pathname: string): RouteProtection | null {
  for (const exempt of PUBLIC_API_EXEMPTIONS) {
    if (pathname === exempt || pathname.startsWith(`${exempt}/`)) {
      return null;
    }
  }

  for (const route of PROTECTED_ROUTES) {
    if (pathname === route.path || pathname.startsWith(`${route.path}/`)) {
      return route;
    }
  }

  return null;
}

function constantTimeSecretCompare(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const encoder = new TextEncoder();
  const a = encoder.encode(provided);
  const b = encoder.encode(expected);
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export async function middleware(
  request: NextRequest,
  event?: { waitUntil?: (promise: Promise<unknown>) => void }
) {
  const { pathname } = request.nextUrl;

  // Embed CORS preflight handling
  if (request.method === "OPTIONS" && (pathname.startsWith("/api/embed") || pathname.startsWith("/embed"))) {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
        "Access-Control-Max-Age": "86400",
      },
    });
  }

  // Allow public read access for single project preview / embed player (GET /api/projects/[id])
  // and media streaming / asset playback (GET /api/upload)
  // while keeping GET /api/projects (private list) and POST/PUT upload protected
  const isSingleProjectPublicGet =
    request.method === "GET" &&
    /^\/api\/projects\/[^/]+$/.test(pathname);

  const isMediaStreamingGet =
    request.method === "GET" && pathname === "/api/upload";

  const routeRule = (isSingleProjectPublicGet || isMediaStreamingGet) ? null : getRouteProtection(pathname);

  // 1. Anti-Spoofing: Clone request headers and unconditionally strip upstream identity headers
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(AUTH_HEADERS.USER_ID);
  requestHeaders.delete(AUTH_HEADERS.USER_ROLE);
  requestHeaders.delete(AUTH_HEADERS.USER_EMAIL);
  requestHeaders.delete(AUTH_HEADERS.USER_STATUS);

  const resolvedRouteLocale =
    pathname === "/pt" || pathname.startsWith("/pt/")
      ? "pt-BR"
      : pathname === "/es" || pathname.startsWith("/es/")
        ? "es"
        : "en";
  requestHeaders.set("x-orbitflow-locale", resolvedRouteLocale);

  // Check if internal system request with verified secret (constant-time comparison)
  const internalSecret = request.headers.get("x-internal-secret");
  const isInternalAuthorized = constantTimeSecretCompare(
    internalSecret,
    process.env.INTERNAL_API_SECRET
  );

  if (isInternalAuthorized) {
    return NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
  }

  // 1.5 Lightweight Behavioral Bot Defense ($0 Local System-One)
  if (pathname !== "/api/mail/signature") {
    const botBlocked = await evaluateBotDefenseMiddleware(
      request,
      event?.waitUntil ? (p) => event.waitUntil?.(p) : undefined
    );
    if (botBlocked) {
      return botBlocked;
    }
  }

  // 2. Extract and cryptographically verify session or bearer token
  const token = extractTokenFromRequest(request.headers, request.cookies);
  let authUser: AuthUser | null = null;

  if (token) {
    authUser = await verifyAuthToken(token);
  }

  const isGuest = !authUser || authUser.role === "GUEST";

  // 3. Prevent authenticated active users from accessing /login or /register
  if (
    (pathname === "/login" || pathname === "/login/" || pathname === "/register" || pathname === "/register/") &&
    !isGuest
  ) {
    if (authUser?.status === "BLOQUEADO") {
      const res = NextResponse.next({ request: { headers: requestHeaders } });
      const isProd = process.env.NODE_ENV === "production";
      for (const name of SESSION_COOKIES) {
        res.cookies.set({
          name,
          value: "",
          httpOnly: true,
          secure: name.startsWith("__Secure-") || isProd,
          sameSite: "lax",
          path: "/",
          maxAge: 0,
        });
      }
      return res;
    }
    if (authUser?.status === "PENDENTE") {
      const verifyUrl = buildPublicUrl("/verify-email", request);
      if (authUser.email) {
        verifyUrl.searchParams.set("email", authUser.email);
      }
      return NextResponse.redirect(verifyUrl);
    }
    const rawCallback = request.nextUrl.searchParams.get("callbackUrl");
    const safeTarget = sanitizeCallbackUrl(rawCallback, "/studio");
    return NextResponse.redirect(buildPublicUrl(safeTarget, request));
  }

  // 4. Access Control Enforcement for Protected Routes
  if (routeRule) {
    // 4.1 Unauthenticated / Guest check
    if (isGuest) {
      if (routeRule.isApi) {
        return NextResponse.json(
          {
            success: false,
            error: "Unauthorized",
            code: "AUTH_REQUIRED",
            message: "Valid authentication session or bearer token is required to access this endpoint.",
          },
          {
            status: 401,
            headers: {
              "WWW-Authenticate": 'Bearer error="invalid_token"',
              "X-Content-Type-Options": "nosniff",
              "X-Frame-Options": "SAMEORIGIN",
              "Referrer-Policy": "strict-origin-when-cross-origin",
              "Cross-Origin-Opener-Policy": "same-origin",
            },
          }
        );
      }

      const loginUrl = buildPublicUrl("/login", request);
      const originalDestination = request.nextUrl.pathname + request.nextUrl.search;
      loginUrl.searchParams.set("callbackUrl", sanitizeCallbackUrl(originalDestination, "/studio"));
      return NextResponse.redirect(loginUrl);
    }

    // 4.2 Verified Email Guard (`PENDENTE` vs `ATIVO`)
    const pendingGuardResponse = enforceVerifiedEmailGuard(
      request,
      authUser,
      routeRule.isApi
    );
    if (pendingGuardResponse) {
      return pendingGuardResponse;
    }

    // 4.3 RBAC Role Hierarchy Enforcement (e.g., ADMIN only for /admin & /api/analytics/funnel)
    if (authUser && !hasMinimumRole(authUser.role, routeRule.minRole)) {
      if (routeRule.isApi) {
        return NextResponse.json(
          {
            success: false,
            error: "Forbidden",
            code: "INSUFFICIENT_PERMISSIONS",
            message: `User role '${authUser.role}' does not meet the minimum required role '${routeRule.minRole}' for this endpoint.`,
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

      // Non-admin visiting /admin -> redirect to /studio
      return NextResponse.redirect(buildPublicUrl("/studio", request));
    }

    // 4.4 Exclusive Mail Hub Owner Guard (`vihsp14@gmail.com`)
    const isRestrictedMailHub =
      pathname === "/admin/mail/hub" ||
      pathname.startsWith("/admin/mail/hub/") ||
      ((pathname === "/api/admin/mail" || pathname.startsWith("/api/admin/mail/")) &&
        !pathname.startsWith("/api/admin/mail/outbound-sync"));

    if (isRestrictedMailHub && !isMailHubOwner(authUser)) {
      if (routeRule.isApi) {
        return NextResponse.json(
          {
            success: false,
            error: "Forbidden",
            code: "MAIL_HUB_OWNER_REQUIRED",
            message: "Acesso exclusivo ao proprietário autorizado do Mail Hub.",
          },
          { status: 403 }
        );
      }
      return NextResponse.redirect(buildPublicUrl("/studio", request));
    }
  }

  // 5. Identity Header Injection
  if (authUser && authUser.role !== "GUEST") {
    requestHeaders.set(AUTH_HEADERS.USER_ID, authUser.id);
    requestHeaders.set(AUTH_HEADERS.USER_ROLE, authUser.role);
    if (authUser.email) {
      requestHeaders.set(AUTH_HEADERS.USER_EMAIL, authUser.email);
    }
    if (authUser.status) {
      requestHeaders.set(AUTH_HEADERS.USER_STATUS, authUser.status);
    }
  } else {
    requestHeaders.set(AUTH_HEADERS.USER_ROLE, "GUEST");
  }

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - embed script (/embed/scroll-world.js)
     * - non-API static public assets (images, styles, scripts)
     */
    "/((?!_next/static|_next/image|favicon.ico|embed/|api/internal/bot-incident|(?!api(?:/|$)).*\\.(?:svg|png|jpg|jpeg|gif|webp|css|js)$).*)",
  ],
};
