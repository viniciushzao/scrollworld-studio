import { NextRequest, NextResponse } from "next/server";
import {
  OAuthProvider,
  getOAuthRedirectUri,
  verifyOAuthState,
  exchangeOAuthCode,
  fetchOAuthUserProfile,
  reconcileOAuthUser,
} from "@/lib/security/oauth";
import { createAuthToken, sanitizeCallbackUrl } from "@/lib/security/auth";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  try {
    const { provider: rawProvider } = await context.params;
    const provider = rawProvider?.toLowerCase() as OAuthProvider;

    if (provider !== "google" && provider !== "github") {
      const errRedirect = new URL("/login", request.url);
      errRedirect.searchParams.set("error", "InvalidProvider");
      return NextResponse.redirect(errRedirect);
    }

    const { searchParams } = request.nextUrl;
    const error = searchParams.get("error");
    const errorDescription = searchParams.get("error_description");
    const code = searchParams.get("code");
    const state = searchParams.get("state");

    // 1. Handle user cancellation or provider error
    if (error) {
      const loginRedirect = new URL("/login", request.url);
      loginRedirect.searchParams.set("error", "OAuthAccessDenied");
      loginRedirect.searchParams.set("provider", provider);
      if (errorDescription) {
        loginRedirect.searchParams.set("details", errorDescription);
      }
      return NextResponse.redirect(loginRedirect);
    }

    // 2. Validate Anti-CSRF State
    const stateCookie = request.cookies.get("oauth_state")?.value;
    const stateVerification = verifyOAuthState(state, stateCookie, provider);

    if (!stateVerification.valid) {
      const loginRedirect = new URL("/login", request.url);
      loginRedirect.searchParams.set("error", "OAuthStateMismatch");
      loginRedirect.searchParams.set("provider", provider);
      return NextResponse.redirect(loginRedirect);
    }

    if (!code) {
      const loginRedirect = new URL("/login", request.url);
      loginRedirect.searchParams.set("error", "OAuthMissingCode");
      loginRedirect.searchParams.set("provider", provider);
      return NextResponse.redirect(loginRedirect);
    }

    // 3. Exchange Code for Tokens
    const redirectUri = getOAuthRedirectUri(provider, request);
    const tokenResult = await exchangeOAuthCode(provider, code, redirectUri);

    if (tokenResult.error || !tokenResult.tokens) {
      const loginRedirect = new URL("/login", request.url);
      loginRedirect.searchParams.set("error", "OAuthCodeExchangeFailed");
      loginRedirect.searchParams.set("provider", provider);
      return NextResponse.redirect(loginRedirect);
    }

    // 4. Fetch User Profile
    const profileResult = await fetchOAuthUserProfile(
      provider,
      tokenResult.tokens.access_token
    );

    if (profileResult.error || !profileResult.profile) {
      const loginRedirect = new URL("/login", request.url);
      loginRedirect.searchParams.set("error", "OAuthProfileFailed");
      loginRedirect.searchParams.set("provider", provider);
      return NextResponse.redirect(loginRedirect);
    }

    // 5. Reconcile / Upsert User & Account in PostgreSQL Prisma Models
    const { user } = await reconcileOAuthUser(
      provider,
      profileResult.profile,
      tokenResult.tokens
    );

    if (user.status === "BLOQUEADO") {
      const blockedRedirect = new URL("/login", request.url);
      blockedRedirect.searchParams.set("error", "ACCOUNT_BLOCKED");
      const blockedRes = NextResponse.redirect(blockedRedirect);
      blockedRes.cookies.delete("oauth_state");
      blockedRes.cookies.delete("authjs.session-token");
      blockedRes.cookies.delete("__Secure-authjs.session-token");
      return blockedRes;
    }

    // 6. Generate Session Token JWT
    const sessionToken = await createAuthToken(user);
    const destination = sanitizeCallbackUrl(stateVerification.callbackUrl, "/studio");

    // 7. Issue Session Cookies & Redirect
    const response = NextResponse.redirect(new URL(destination, request.url));
    const isProduction = process.env.NODE_ENV === "production";
    const cookieMaxAge = 30 * 24 * 60 * 60; // 30 days

    // Clear state cookie
    response.cookies.delete("oauth_state");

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
  } catch {
    const loginRedirect = new URL("/login", request.url);
    loginRedirect.searchParams.set("error", "OAuthCallbackError");
    return NextResponse.redirect(loginRedirect);
  }
}
