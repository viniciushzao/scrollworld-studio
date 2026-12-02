import { NextRequest, NextResponse } from "next/server";
import {
  OAuthProvider,
  getOAuthConfigStatus,
  getOAuthRedirectUri,
  createOAuthState,
  buildAuthorizationUrl,
} from "@/lib/security/oauth";
import { sanitizeCallbackUrl } from "@/lib/security/auth";
import { buildPublicUrl } from "@/lib/security/public-url";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  try {
    const { provider: rawProvider } = await context.params;
    const provider = rawProvider?.toLowerCase() as OAuthProvider;

    if (provider !== "google" && provider !== "github") {
      return NextResponse.json(
        {
          success: false,
          error: `Provedor de autenticação inválido: ${rawProvider}. Provedores suportados são 'google' e 'github'.`,
          code: "INVALID_PROVIDER",
        },
        { status: 400 }
      );
    }

    const rawCallbackUrl = request.nextUrl.searchParams.get("callbackUrl");
    const callbackUrl = sanitizeCallbackUrl(rawCallbackUrl, "/studio");

    const redirectWithNoStore = (target: string | URL): NextResponse => {
      const res = NextResponse.redirect(target);
      res.headers.set("Cache-Control", "private, no-store, max-age=0");
      return res;
    };

    // Check configuration
    const configStatus = getOAuthConfigStatus(provider);
    if (!configStatus.configured) {
      const loginRedirect = buildPublicUrl("/login", request);
      loginRedirect.searchParams.set("error", "OAuthNotConfigured");
      loginRedirect.searchParams.set("provider", provider);
      loginRedirect.searchParams.set("callbackUrl", callbackUrl);

      // If requested as API JSON
      const acceptHeader = request.headers.get("accept") || "";
      if (acceptHeader.includes("application/json")) {
        return NextResponse.json(
          {
            success: false,
            error: `Autenticação com ${provider} não está configurada neste ambiente.`,
            code: "OAUTH_UNCONFIGURED",
          },
          { status: 503, headers: { "Cache-Control": "private, no-store, max-age=0" } }
        );
      }

      return redirectWithNoStore(loginRedirect);
    }

    const redirectUri = getOAuthRedirectUri(provider, request);
    const { state, signedCookieValue } = createOAuthState(callbackUrl, provider);
    const authUrlResult = buildAuthorizationUrl(provider, state, redirectUri);

    if (authUrlResult.error || !authUrlResult.url) {
      const loginRedirect = buildPublicUrl("/login", request);
      loginRedirect.searchParams.set("error", "OAuthInitializationFailed");
      loginRedirect.searchParams.set("provider", provider);
      return redirectWithNoStore(loginRedirect);
    }

    // Set provider-scoped & compatibility anti-CSRF state cookies and redirect
    const response = redirectWithNoStore(authUrlResult.url);
    const isProduction = process.env.NODE_ENV === "production";
    const cookieOpts = {
      value: signedCookieValue,
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax" as const,
      path: "/",
      maxAge: 15 * 60, // 15 minutes
    };

    response.cookies.set({ name: "oauth_state", ...cookieOpts });
    response.cookies.set({ name: `oauth_state_${provider}`, ...cookieOpts });

    return response;
  } catch (err: unknown) {
    console.error("[GET /api/auth/oauth] Initialization error:", err instanceof Error ? err.message : "unknown");
    return NextResponse.json(
      {
        success: false,
        error: "Falha ao iniciar processo de autenticação OAuth",
      },
      { status: 500, headers: { "Cache-Control": "private, no-store, max-age=0" } }
    );
  }
}
