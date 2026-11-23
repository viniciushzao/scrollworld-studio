import { NextRequest, NextResponse } from "next/server";
import {
  OAuthProvider,
  getOAuthConfigStatus,
  getOAuthRedirectUri,
  createOAuthState,
  buildAuthorizationUrl,
} from "@/lib/security/oauth";
import { sanitizeCallbackUrl } from "@/lib/security/auth";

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

    // Check configuration
    const configStatus = getOAuthConfigStatus(provider);
    if (!configStatus.configured) {
      const loginRedirect = new URL("/login", request.url);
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
            missing: configStatus.missing,
            code: "OAUTH_UNCONFIGURED",
          },
          { status: 503 }
        );
      }

      return NextResponse.redirect(loginRedirect);
    }

    const redirectUri = getOAuthRedirectUri(provider, request);
    const { state, signedCookieValue } = createOAuthState(callbackUrl, provider);
    const authUrlResult = buildAuthorizationUrl(provider, state, redirectUri);

    if (authUrlResult.error || !authUrlResult.url) {
      const loginRedirect = new URL("/login", request.url);
      loginRedirect.searchParams.set("error", "OAuthInitializationFailed");
      loginRedirect.searchParams.set("provider", provider);
      return NextResponse.redirect(loginRedirect);
    }

    // Set state cookie and redirect to provider
    const response = NextResponse.redirect(authUrlResult.url);
    const isProduction = process.env.NODE_ENV === "production";

    response.cookies.set({
      name: "oauth_state",
      value: signedCookieValue,
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      path: "/",
      maxAge: 15 * 60, // 15 minutes
    });

    return response;
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: "Falha ao iniciar processo de autenticação OAuth",
        message: err?.message,
      },
      { status: 500 }
    );
  }
}
