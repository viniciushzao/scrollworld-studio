import { NextRequest, NextResponse } from "next/server";
import {
  OAuthProvider,
  getOAuthRedirectUri,
  verifyOAuthState,
  consumeOAuthStateNonce,
  exchangeOAuthCode,
  fetchOAuthUserProfile,
  reconcileOAuthUser,
} from "@/lib/security/oauth";
import {
  createAuthToken,
  sanitizeCallbackUrl,
  SESSION_COOKIES,
} from "@/lib/security/auth";
import { buildPublicUrl } from "@/lib/security/public-url";

function clearOAuthStateCookies(
  res: NextResponse,
  provider: OAuthProvider | undefined,
  isProduction: boolean
): void {
  const clearOpts = {
    value: "",
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
  res.cookies.set({ name: "oauth_state", ...clearOpts });
  if (provider === "google" || provider === "github") {
    res.cookies.set({ name: `oauth_state_${provider}`, ...clearOpts });
  }
}

function clearAllSessionCookies(res: NextResponse, isProduction: boolean): void {
  for (const name of SESSION_COOKIES) {
    res.cookies.set({
      name,
      value: "",
      httpOnly: true,
      secure: name.startsWith("__Secure-") || isProduction,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const isProduction = process.env.NODE_ENV === "production";
  let parsedProvider: OAuthProvider | undefined;

  try {
    const { provider: rawProvider } = await context.params;
    const provider = rawProvider?.toLowerCase() as OAuthProvider;

    const redirectLoginError = (
      errorCode: string,
      opts?: { provider?: string; preserveStateCookies?: boolean }
    ): NextResponse => {
      const loginRedirect = buildPublicUrl("/login", request);
      loginRedirect.searchParams.set("error", errorCode);
      if (opts?.provider) loginRedirect.searchParams.set("provider", opts.provider);
      const res = NextResponse.redirect(loginRedirect);
      res.headers.set("Cache-Control", "private, no-store, max-age=0");
      if (!opts?.preserveStateCookies) {
        clearOAuthStateCookies(res, parsedProvider, isProduction);
      }
      return res;
    };

    if (provider !== "google" && provider !== "github") {
      return redirectLoginError("InvalidProvider", { preserveStateCookies: true });
    }
    parsedProvider = provider;

    const { searchParams } = request.nextUrl;
    const error = searchParams.get("error");
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const stateCookie =
      request.cookies.get(`oauth_state_${provider}`)?.value ??
      request.cookies.get("oauth_state")?.value;

    // 1. Handle user cancellation or provider error (preserve unverified cookies from other flows)
    if (error) {
      const errorStateValid = Boolean(
        state && stateCookie && verifyOAuthState(state, stateCookie, provider).valid
      );
      if (errorStateValid && state) {
        consumeOAuthStateNonce(state);
      }
      return redirectLoginError("OAuthAccessDenied", {
        provider,
        preserveStateCookies: !errorStateValid,
      });
    }

    // 2. Validate Anti-CSRF State & Consume Single-Use Nonce
    const stateVerification = verifyOAuthState(state, stateCookie, provider);

    if (!stateVerification.valid || !state || !consumeOAuthStateNonce(state)) {
      return redirectLoginError("OAuthStateMismatch", {
        provider,
        preserveStateCookies: !stateVerification.valid,
      });
    }

    if (!code) {
      return redirectLoginError("OAuthMissingCode", { provider });
    }

    // 3. Exchange Code for Tokens
    const redirectUri = getOAuthRedirectUri(provider, request);
    const tokenResult = await exchangeOAuthCode(provider, code, redirectUri);

    if (tokenResult.error || !tokenResult.tokens) {
      return redirectLoginError("OAuthCodeExchangeFailed", { provider });
    }

    // 4. Fetch User Profile
    const profileResult = await fetchOAuthUserProfile(
      provider,
      tokenResult.tokens.access_token
    );

    if (profileResult.error || !profileResult.profile) {
      return redirectLoginError("OAuthProfileFailed", { provider });
    }

    // 5. Reconcile / Upsert User & Account in PostgreSQL Prisma Models
    const { user } = await reconcileOAuthUser(
      provider,
      profileResult.profile,
      tokenResult.tokens
    );

    if (user.status === "BLOQUEADO") {
      const blockedRes = redirectLoginError("ACCOUNT_BLOCKED");
      clearAllSessionCookies(blockedRes, isProduction);
      return blockedRes;
    }

    // 6. Generate Session Token JWT
    const sessionToken = await createAuthToken(user);
    const destination = sanitizeCallbackUrl(stateVerification.callbackUrl, "/studio");

    // 7. Issue Session Cookies & Redirect
    const response = NextResponse.redirect(buildPublicUrl(destination, request));
    const cookieMaxAge = 30 * 24 * 60 * 60; // 30 days

    // Clear state cookies & prevent intermediary caching of session redirects
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    clearOAuthStateCookies(response, provider, isProduction);

    // Set standard session cookie
    response.cookies.set({
      name: "authjs.session-token",
      value: sessionToken,
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      path: "/",
      maxAge: cookieMaxAge,
    });

    if (isProduction) {
      response.cookies.set({
        name: "__Secure-authjs.session-token",
        value: sessionToken,
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
        maxAge: cookieMaxAge,
      });
    }

    return response;
  } catch (err: unknown) {
    console.error(
      "[GET /api/auth/callback] Callback error:",
      err instanceof Error ? err.message : "unknown"
    );
    const loginRedirect = buildPublicUrl("/login", request);
    loginRedirect.searchParams.set("error", "OAuthCallbackError");
    const errRes = NextResponse.redirect(loginRedirect);
    errRes.headers.set("Cache-Control", "private, no-store, max-age=0");
    clearOAuthStateCookies(errRes, parsedProvider, isProduction);
    return errRes;
  }
}
