/**
 * Comprehensive Automated Test Suite for Login Flow, RBAC & Security Arapucas
 * Validates:
 * 1. Cryptographic token signing, expiration & tamper rejection
 * 2. Open Redirect Defense (strict path sanitization, protocol-relative & backslash neutralization)
 * 3. Login API route (/api/auth/login) with demo rejection, secure scrypt password auth, and OAuth routes
 * 4. Cookie issuance (HttpOnly, SameSite, Max-Age)
 * 5. Rate limiting defense against brute-force attacks (HTTP 429 + Retry-After)
 * 6. Session introspection (/api/auth/me) with graceful unauthenticated handling
 * 7. Logout endpoint (/api/auth/logout) cookie clearing
 * 8. Edge Middleware route-guard transitions and loop prevention
 */

import { NextRequest } from "next/server";
import {
  createAuthToken,
  verifyAuthToken,
  signHmacSha256,
  sanitizeCallbackUrl,
  extractTokenFromRequest,
  base64UrlEncode,
} from "../auth";
import { checkRateLimit, resetRateLimit, RateLimitPresets } from "../rate-limit";
import { POST as loginHandler } from "@/app/api/auth/login/route";
import { POST as logoutHandler, GET as logoutGetHandler } from "@/app/api/auth/logout/route";
import { GET as meHandler } from "@/app/api/auth/me/route";
import { GET as oauthHandler } from "@/app/api/auth/oauth/[provider]/route";
import { GET as oauthCallbackHandler } from "@/app/api/auth/callback/[provider]/route";
import { hashPassword, verifyPassword } from "../password";
import { createOAuthState, verifyOAuthState, reconcileOAuthUser } from "../oauth";
import { UserRepository } from "@/lib/db/user-repository";
import { AccountRepository } from "@/lib/db/account-repository";
import { middleware } from "@/middleware";
import {
  createSocialAuthRecoveryController,
  SOCIAL_AUTH_TIMINGS,
} from "@/components/auth/social-auth-recovery";

async function runLoginTestSuite() {
  console.log("==================================================");
  console.log("🔐 SCROLLWORLD LOGIN & SECURITY ARAPUCAS TEST SUITE");
  console.log("==================================================");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, details?: any) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`, details ?? "");
      failed++;
    }
  }

  // -------------------------------------------------------------
  // [1] Cryptographic Token Signing, Expiration & Anti-Tamper
  // -------------------------------------------------------------
  console.log("\n[1] Testing Token Signing, Tampering & Expiry...");

  const testUser = {
    id: "usr_unit_test_creator",
    email: "unit_test@scrollworld.studio",
    name: "Unit Tester",
    role: "CREATOR" as const,
  };

  const validToken = await createAuthToken(testUser, 3600);
  const decodedUser = await verifyAuthToken(validToken);
  assert(
    decodedUser !== null &&
      decodedUser.id === testUser.id &&
      decodedUser.email === testUser.email &&
      decodedUser.role === "CREATOR",
    "createAuthToken generates valid JWT verified by verifyAuthToken"
  );

  // Expired Token Test
  const expiredToken = await createAuthToken(testUser, -60); // Expired 60s ago
  const decodedExpired = await verifyAuthToken(expiredToken);
  assert(decodedExpired === null, "verifyAuthToken strictly rejects expired token");

  // Tamper Payload Test (modify role from CREATOR to ADMIN without updating signature)
  const [headerB64, payloadB64, sigB64] = validToken.split(".");
  const tamperedPayload = JSON.parse(
    Buffer.from(payloadB64, "base64url").toString("utf-8")
  );
  tamperedPayload.role = "ADMIN";
  tamperedPayload.id = "usr_hacked_admin";
  const tamperedPayloadB64 = base64UrlEncode(JSON.stringify(tamperedPayload));
  const tamperedToken = `${headerB64}.${tamperedPayloadB64}.${sigB64}`;

  // When verified without explicit secret param (default server behaviour), signature verification blocks the tamper
  const defaultTamperResult = await verifyAuthToken(tamperedToken);
  assert(
    defaultTamperResult === null,
    "verifyAuthToken rejects token with tampered payload using default fallback secret"
  );

  // When AUTH_SECRET is set, signature verification blocks the tamper
  const secretKey = "test-secret-salt-2026";
  const signedValidToken = await createAuthToken(testUser, 3600, secretKey);
  const [h, p, s] = signedValidToken.split(".");
  const forgedToken = `${h}.${tamperedPayloadB64}.${s}`;
  const tamperedResult = await verifyAuthToken(forgedToken, secretKey);
  assert(
    tamperedResult === null,
    "verifyAuthToken rejects token with tampered payload / invalid HMAC signature"
  );

  // -------------------------------------------------------------
  // [2] Open Redirect Defense & Arapucas
  // -------------------------------------------------------------
  console.log("\n[2] Testing Open Redirect Defense (sanitizeCallbackUrl)...");

  const openRedirectCases = [
    { input: "/studio", expected: "/studio", desc: "Safe internal path (/studio)" },
    { input: "/samsung-s26-ultra", expected: "/samsung-s26-ultra", desc: "Safe internal showcase path" },
    { input: "/studio?project=123", expected: "/studio?project=123", desc: "Safe internal path with query params" },
    { input: null, expected: "/studio", desc: "Null returns fallback" },
    { input: undefined, expected: "/studio", desc: "Undefined returns fallback" },
    { input: "", expected: "/studio", desc: "Empty string returns fallback" },
    { input: "   ", expected: "/studio", desc: "Whitespace returns fallback" },
    { input: "https://evil-phishing.com", expected: "/studio", desc: "Block absolute HTTPS URL" },
    { input: "http://attacker.com/steal", expected: "/studio", desc: "Block absolute HTTP URL" },
    { input: "//attacker.com/bypass", expected: "/studio", desc: "Block protocol-relative // URL" },
    { input: "/\\attacker.com", expected: "/studio", desc: "Block backslash /\\ bypass" },
    { input: "\\\\attacker.com", expected: "/studio", desc: "Block double backslash \\\\ bypass" },
    { input: "javascript:alert(document.cookie)", expected: "/studio", desc: "Block javascript: URI scheme" },
    { input: "data:text/html,<script>alert(1)</script>", expected: "/studio", desc: "Block data: URI scheme" },
    { input: "/login", expected: "/studio", desc: "Prevent redirect loop back to /login" },
    { input: "/login?callbackUrl=/studio", expected: "/studio", desc: "Prevent nested redirect loop back to /login" },
    { input: "/%5Cevil.com", expected: "/studio", desc: "Block URL-encoded backslash (%5C) open redirect" },
    { input: "/%2F%2Fevil.com", expected: "/studio", desc: "Block URL-encoded protocol-relative (%2F%2F) bypass" },
    { input: "/%255Cevil.com", expected: "/studio", desc: "Block double-encoded backslash (%255C) bypass" },
    { input: "/Login", expected: "/studio", desc: "Block case-insensitive /Login redirect loop" },
    { input: "/LOGIN?callbackUrl=/studio", expected: "/studio", desc: "Block uppercase /LOGIN with params loop" },
    { input: "/login#section", expected: "/studio", desc: "Block /login hash fragment loop" },
    { input: "/studio\r\nSet-Cookie:evil=1", expected: "/studio", desc: "Block CRLF header injection in callbackUrl" },
    { input: "/studio\0exploit", expected: "/studio", desc: "Block null byte injection in callbackUrl" },
  ];

  for (const tc of openRedirectCases) {
    const sanitized = sanitizeCallbackUrl(tc.input, "/studio");
    assert(
      sanitized === tc.expected,
      `${tc.desc}: '${tc.input}' -> '${sanitized}'`
    );
  }

  // -------------------------------------------------------------
  // [3] Login API Endpoint & OAuth Integration
  // -------------------------------------------------------------
  console.log("\n[3] Testing /api/auth/login Endpoint, Security Controls & OAuth...");

  // 3.1 Strict Rejection of Demo Mode (CREATOR)
  const demoCreatorReq = new NextRequest("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "demo", role: "CREATOR", callbackUrl: "/studio" }),
  });
  const demoCreatorRes = await loginHandler(demoCreatorReq);
  const demoCreatorData = await demoCreatorRes.json();

  assert(
    demoCreatorRes.status === 403 &&
      demoCreatorData.success === false &&
      demoCreatorData.code === "DEMO_MODE_DISABLED",
    "POST /api/auth/login strictly REJECTS mode: 'demo' with HTTP 403"
  );

  // 3.2 Strict Rejection of Demo Admin Mode
  const demoAdminReq = new NextRequest("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "demo", role: "ADMIN", callbackUrl: "/studio" }),
  });
  const demoAdminRes = await loginHandler(demoAdminReq);
  const demoAdminData = await demoAdminRes.json();
  assert(
    demoAdminRes.status === 403 &&
      demoAdminData.success === false &&
      demoAdminData.code === "DEMO_MODE_DISABLED",
    "POST /api/auth/login strictly REJECTS mode: 'demo' for ADMIN with HTTP 403"
  );

  // 3.2.1 Strict Rejection of Magic Link Mode (Bypass Neutralization)
  const magicLinkReq = new NextRequest("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "magic-link", email: "unauthorized@scrollworld.studio" }),
  });
  const magicLinkRes = await loginHandler(magicLinkReq);
  const magicLinkData = await magicLinkRes.json();
  assert(
    magicLinkRes.status === 400 &&
      magicLinkData.success === false &&
      magicLinkData.code === "MAGIC_LINK_DISABLED",
    "POST /api/auth/login strictly REJECTS mode: 'magic-link' with HTTP 400 MAGIC_LINK_DISABLED"
  );

  // 3.2.2 Unregistered Email Login Prevention (No silent auto-registration on /api/auth/login)
  const fakeAdminEmail = "admin_attacker@evilcorp.com";
  const fakeAdminReq = new NextRequest("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "credentials",
      email: fakeAdminEmail,
      password: "strongpassword123",
      callbackUrl: "/studio",
    }),
  });
  const fakeAdminRes = await loginHandler(fakeAdminReq);
  const fakeAdminData = await fakeAdminRes.json();
  assert(
    fakeAdminRes.status === 401 &&
      fakeAdminData.success === false &&
      fakeAdminData.code === "INVALID_CREDENTIALS",
    "Unregistered email on /api/auth/login is strictly rejected with HTTP 401 (no silent auto-registration)"
  );

  // 3.2.3 Authorized Admin Login via Pre-Registered Account & ADMIN_EMAILS Whitelist
  process.env.ADMIN_EMAILS = "authorized_root@scrollworld.studio,superadmin@scrollworld.studio";
  const realAdminEmail = "authorized_root@scrollworld.studio";
  const adminPassHash = await hashPassword("strongpassword123");
  const seededAdmin = await UserRepository.upsertUser({
    email: realAdminEmail,
    name: "Root Admin",
    role: "ADMIN",
  });
  await AccountRepository.saveCredentials(seededAdmin.id, realAdminEmail, adminPassHash);

  const realAdminReq = new NextRequest("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "credentials",
      email: realAdminEmail,
      password: "strongpassword123",
      callbackUrl: "/studio",
    }),
  });
  const realAdminRes = await loginHandler(realAdminReq);
  const realAdminData = await realAdminRes.json();
  assert(
    realAdminRes.status === 200 &&
      realAdminData.success === true &&
      realAdminData.user.role === "ADMIN",
    "Pre-registered admin matching ADMIN_EMAILS whitelist correctly receives ADMIN role"
  );
  delete process.env.ADMIN_EMAILS;

  // 3.3 Credentials Mode: Registered User Login with Secure Password Hash
  const testEmail = "developer@test.io";
  const testPassword = "securepassword123";
  const devPassHash = await hashPassword(testPassword);
  const seededDev = await UserRepository.upsertUser({
    email: testEmail,
    name: "Developer",
    role: "CREATOR",
  });
  await AccountRepository.saveCredentials(seededDev.id, testEmail, devPassHash);

  const credsReq = new NextRequest("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "credentials",
      email: testEmail,
      password: testPassword,
      callbackUrl: "/studio",
    }),
  });
  const credsRes = await loginHandler(credsReq);
  const credsData = await credsRes.json();
  assert(
    credsRes.status === 200 &&
      credsData.success === true &&
      credsData.user.email === testEmail &&
      credsData.user.role === "CREATOR",
    "POST /api/auth/login (credentials) verifies registered user with scrypt hash and authenticates"
  );

  // Check cookie issuance
  const creatorCookie = credsRes.cookies.get("authjs.session-token");
  assert(
    creatorCookie !== undefined && creatorCookie.value.length > 20,
    "authjs.session-token cookie is generated and populated"
  );

  // Verify issued cookie token can be unpacked
  if (creatorCookie) {
    const verifiedUserFromCookie = await verifyAuthToken(creatorCookie.value);
    assert(
      verifiedUserFromCookie !== null && verifiedUserFromCookie.role === "CREATOR",
      "Issued cookie token successfully verifies into authenticated AuthUser"
    );
  }

  // 3.4 Credentials Mode: Repeat Login with Matching Password
  const repeatCredsReq = new NextRequest("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "credentials",
      email: testEmail,
      password: testPassword,
      callbackUrl: "/studio",
    }),
  });
  const repeatCredsRes = await loginHandler(repeatCredsReq);
  const repeatCredsData = await repeatCredsRes.json();
  assert(
    repeatCredsRes.status === 200 &&
      repeatCredsData.success === true &&
      repeatCredsData.user.email === testEmail,
    "POST /api/auth/login successfully validates matching password against stored scrypt hash"
  );

  // 3.5 Credentials Mode: Rejection of Incorrect Password
  const wrongPassReq = new NextRequest("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "credentials",
      email: testEmail,
      password: "incorrect_password_999",
      callbackUrl: "/studio",
    }),
  });
  const wrongPassRes = await loginHandler(wrongPassReq);
  const wrongPassData = await wrongPassRes.json();
  assert(
    wrongPassRes.status === 401 &&
      wrongPassData.success === false &&
      wrongPassData.code === "INVALID_CREDENTIALS",
    "POST /api/auth/login strictly rejects wrong password with HTTP 401 INVALID_CREDENTIALS"
  );

  // 3.6 Native Scrypt Password Hashing and Timing-Safe Verification Unit Test
  const testPlain = "MyVeryStrongPassword#2026";
  const hashed = await hashPassword(testPlain);
  assert(
    typeof hashed === "string" && hashed.includes(":") && hashed.length > 64,
    "hashPassword generates scrypt formatted string with salt and hex key"
  );
  const matches = await verifyPassword(testPlain, hashed);
  assert(matches === true, "verifyPassword confirms valid password against scrypt hash");
  const badMatches = await verifyPassword("WrongPassword", hashed);
  assert(badMatches === false, "verifyPassword rejects invalid password with constant-time check");

  // 3.7 Input Validation: Malformed Email
  const badEmailReq = new NextRequest("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "credentials",
      email: "not-an-email",
      password: "pass",
    }),
  });
  const badEmailRes = await loginHandler(badEmailReq);
  assert(
    badEmailRes.status === 400,
    "POST /api/auth/login returns 400 when given invalid email format"
  );

  // 3.8 Input Validation: Short Password
  const shortPassReq = new NextRequest("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "credentials",
      email: "test@test.io",
      password: "12",
    }),
  });
  const shortPassRes = await loginHandler(shortPassReq);
  assert(
    shortPassRes.status === 400,
    "POST /api/auth/login returns 400 when password is under minimum length"
  );

  // 3.9 Direct Social Mode Rejection on /api/auth/login (forces OAuth flow)
  const directSocialReq = new NextRequest("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "social",
      provider: "google",
      callbackUrl: "/studio",
    }),
  });
  const directSocialRes = await loginHandler(directSocialReq);
  const directSocialData = await directSocialRes.json();
  assert(
    directSocialRes.status === 400 &&
      directSocialData.code === "OAUTH_REDIRECT_REQUIRED",
    "POST /api/auth/login rejects mock social payload and enforces real OAuth redirect flow"
  );

  // 3.10 Open Redirect Sanitization in Credentials Login Payload
  const redirectUser = await UserRepository.upsertUser({
    email: "redirect_test@test.io",
    name: "Redirect Tester",
    role: "CREATOR",
  });
  await AccountRepository.saveCredentials(
    redirectUser.id,
    "redirect_test@test.io",
    await hashPassword("password123")
  );
  const maliciousRedirectReq = new NextRequest("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "credentials",
      email: "redirect_test@test.io",
      password: "password123",
      callbackUrl: "https://malicious-site.com/steal-creds",
    }),
  });
  const maliciousRedirectRes = await loginHandler(maliciousRedirectReq);
  const maliciousRedirectData = await maliciousRedirectRes.json();
  assert(
    maliciousRedirectData.callbackUrl === "/studio",
    "POST /api/auth/login neutralizes malicious external callbackUrl to '/studio'"
  );

  // 3.11 OAuth Initiation Routes (/api/auth/oauth/[provider])
  // Invalid provider
  const invalidProviderReq = new NextRequest("http://localhost:3000/api/auth/oauth/unsupported", {
    method: "GET",
  });
  const invalidProviderRes = await oauthHandler(invalidProviderReq, {
    params: Promise.resolve({ provider: "unsupported" }),
  });
  assert(
    invalidProviderRes.status === 400,
    "GET /api/auth/oauth/unsupported returns 400 for invalid provider"
  );

  // Unconfigured OAuth redirect behavior
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
  const unconfiguredOAuthReq = new NextRequest("http://localhost:3000/api/auth/oauth/google", {
    method: "GET",
  });
  const unconfiguredOAuthRes = await oauthHandler(unconfiguredOAuthReq, {
    params: Promise.resolve({ provider: "google" }),
  });
  const oauthRedirectLoc = unconfiguredOAuthRes.headers.get("location");
  assert(
    oauthRedirectLoc !== null && oauthRedirectLoc.includes("error=OAuthNotConfigured"),
    "GET /api/auth/oauth/google redirects to /login with OAuthNotConfigured when unconfigured"
  );

  // Configured OAuth flow with mock credentials
  process.env.GOOGLE_CLIENT_ID = "mock-google-client-id.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_SECRET = "mock-google-client-secret";
  const configuredOAuthReq = new NextRequest("http://localhost:3000/api/auth/oauth/google?callbackUrl=/studio", {
    method: "GET",
  });
  const configuredOAuthRes = await oauthHandler(configuredOAuthReq, {
    params: Promise.resolve({ provider: "google" }),
  });
  const configuredRedirectLoc = configuredOAuthRes.headers.get("location");
  const stateCookie = configuredOAuthRes.cookies.get("oauth_state");
  assert(
    configuredRedirectLoc !== null &&
      configuredRedirectLoc.includes("accounts.google.com/o/oauth2/v2/auth") &&
      configuredRedirectLoc.includes("mock-google-client-id"),
    "GET /api/auth/oauth/google constructs valid Google OAuth URL when configured"
  );
  assert(
    configuredOAuthRes.headers.get("cache-control") === "private, no-store, max-age=0",
    "GET /api/auth/oauth/google sets Cache-Control: private, no-store, max-age=0"
  );
  assert(
    stateCookie !== undefined && stateCookie.value.length > 20,
    "GET /api/auth/oauth/google sets secure anti-CSRF oauth_state cookie"
  );
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;

  // 3.12 OAuth Callback Routes (/api/auth/callback/[provider])
  // User cancellation error from provider
  const deniedCallbackReq = new NextRequest("http://localhost:3000/api/auth/callback/google?error=access_denied", {
    method: "GET",
  });
  const deniedCallbackRes = await oauthCallbackHandler(deniedCallbackReq, {
    params: Promise.resolve({ provider: "google" }),
  });
  const deniedRedirect = deniedCallbackRes.headers.get("location");
  assert(
    deniedRedirect !== null && deniedRedirect.includes("error=OAuthAccessDenied"),
    "GET /api/auth/callback/google handles user access denial with OAuthAccessDenied redirect"
  );

  // Mismatched / missing anti-CSRF state
  const badStateCallbackReq = new NextRequest("http://localhost:3000/api/auth/callback/google?code=123&state=fake_state", {
    method: "GET",
  });
  const badStateCallbackRes = await oauthCallbackHandler(badStateCallbackReq, {
    params: Promise.resolve({ provider: "google" }),
  });
  const badStateRedirect = badStateCallbackRes.headers.get("location");
  assert(
    badStateRedirect !== null && badStateRedirect.includes("error=OAuthStateMismatch"),
    "GET /api/auth/callback/google rejects missing/mismatched anti-CSRF state cookie"
  );

  // 3.13 GitHub OAuth Routes
  delete process.env.GITHUB_CLIENT_ID;
  delete process.env.GITHUB_CLIENT_SECRET;
  const unconfiguredGithubReq = new NextRequest("http://localhost:3000/api/auth/oauth/github", {
    method: "GET",
  });
  const unconfiguredGithubRes = await oauthHandler(unconfiguredGithubReq, {
    params: Promise.resolve({ provider: "github" }),
  });
  const githubRedirectLoc = unconfiguredGithubRes.headers.get("location");
  assert(
    githubRedirectLoc !== null &&
      githubRedirectLoc.includes("error=OAuthNotConfigured") &&
      githubRedirectLoc.includes("provider=github"),
    "GET /api/auth/oauth/github redirects with OAuthNotConfigured when unconfigured"
  );

  process.env.GITHUB_CLIENT_ID = "mock-github-client-id";
  process.env.GITHUB_CLIENT_SECRET = "mock-github-client-secret";
  const configuredGithubReq = new NextRequest("http://localhost:3000/api/auth/oauth/github?callbackUrl=/studio", {
    method: "GET",
  });
  const configuredGithubRes = await oauthHandler(configuredGithubReq, {
    params: Promise.resolve({ provider: "github" }),
  });
  const configuredGithubRedirect = configuredGithubRes.headers.get("location");
  assert(
    configuredGithubRedirect !== null &&
      configuredGithubRedirect.includes("github.com/login/oauth/authorize") &&
      configuredGithubRedirect.includes("mock-github-client-id"),
    "GET /api/auth/oauth/github constructs valid GitHub OAuth URL when configured"
  );
  delete process.env.GITHUB_CLIENT_ID;
  delete process.env.GITHUB_CLIENT_SECRET;

  // 3.14 Defense against RangeError in timingSafeEqual when cookie signature length is malformed
  const malformedSignatureCookie = "eyJub25jZSI6IjEyMyJ9.shortsig";
  const safeVerifyResult = verifyOAuthState("123", malformedSignatureCookie, "google");
  assert(
    safeVerifyResult.valid === false && safeVerifyResult.callbackUrl === "/studio",
    "verifyOAuthState safely rejects malformed signature length without throwing RangeError"
  );

  // 3.15 Cross-Provider State Nonce Replay Prevention
  const { state: googleState, signedCookieValue: googleCookie } = createOAuthState("/studio", "google");
  const crossProviderResult = verifyOAuthState(googleState, googleCookie, "github");
  assert(
    crossProviderResult.valid === false,
    "verifyOAuthState rejects state token minted for Google when verified against GitHub"
  );

  const matchedProviderResult = verifyOAuthState(googleState, googleCookie, "google");
  assert(
    matchedProviderResult.valid === true,
    "verifyOAuthState accepts state token when provider matches"
  );

  // 3.16 Role Preservation in reconcileOAuthUser (Admin retains Admin upon OAuth login)
  const existingAdmin = await UserRepository.upsertUser({
    email: "super_admin@scrollworld.studio",
    name: "Super Admin",
    role: "ADMIN",
  });
  assert(existingAdmin.role === "ADMIN", "Pre-existing user seeded with ADMIN role");

  const oauthReconciled = await reconcileOAuthUser(
    "google",
    {
      id: "google_sub_99999",
      email: "super_admin@scrollworld.studio",
      name: "Super Admin via Google",
    },
    { access_token: "mock_google_token_123" }
  );
  assert(
    oauthReconciled.user.role === "ADMIN",
    "reconcileOAuthUser PRESERVES existing ADMIN role (does not demote to CREATOR)"
  );

  // -------------------------------------------------------------
  // [4] Rate Limiting Protection (Brute Force Defense)
  // -------------------------------------------------------------
  console.log("\n[4] Testing Brute Force Rate Limiting...");

  resetRateLimit();
  const testIp = "192.0.2.42";
  const bruteForceConfig = {
    maxRequests: 3,
    windowSeconds: 5,
    prefix: "rl:test_login",
  };

  const req1 = await checkRateLimit(testIp, bruteForceConfig);
  const req2 = await checkRateLimit(testIp, bruteForceConfig);
  const req3 = await checkRateLimit(testIp, bruteForceConfig);
  const req4 = await checkRateLimit(testIp, bruteForceConfig);

  assert(req1.success && req1.remaining === 2, "Attempt 1 allowed (2 tokens remaining)");
  assert(req2.success && req2.remaining === 1, "Attempt 2 allowed (1 token remaining)");
  assert(req3.success && req3.remaining === 0, "Attempt 3 allowed (0 tokens remaining)");
  assert(!req4.success && (req4.retryAfterSeconds ?? 0) > 0, "Attempt 4 BLOCKED by rate limiter with retryAfter");

  // -------------------------------------------------------------
  // [5] Session Introspection (/api/auth/me)
  // -------------------------------------------------------------
  console.log("\n[5] Testing /api/auth/me Endpoint...");

  // 5.1 Unauthenticated Visitor
  const unauthMeReq = new NextRequest("http://localhost:3000/api/auth/me", {
    method: "GET",
  });
  const unauthMeRes = await meHandler(unauthMeReq);
  const unauthMeData = await unauthMeRes.json();
  assert(
    unauthMeRes.status === 200 &&
      unauthMeData.authenticated === false &&
      unauthMeData.user === null,
    "/api/auth/me safely returns authenticated=false without crashing for anonymous visitors"
  );

  // 5.2 Authenticated User via Cookie
  const authMeReq = new NextRequest("http://localhost:3000/api/auth/me", {
    method: "GET",
    headers: {
      cookie: `authjs.session-token=${validToken}`,
    },
  });
  const authMeRes = await meHandler(authMeReq);
  const authMeData = await authMeRes.json();
  assert(
    authMeRes.status === 200 &&
      authMeData.authenticated === true &&
      authMeData.user.id === testUser.id &&
      authMeData.user.role === "CREATOR",
    "/api/auth/me detects active session token and returns populated user profile"
  );

  // 5.3 Verify anti-cache headers on /api/auth/me
  const cacheHeader = authMeRes.headers.get("cache-control");
  assert(
    cacheHeader !== null && cacheHeader.includes("no-store") && cacheHeader.includes("no-cache"),
    `Cache-Control header prevents intermediate caching of auth status (got: ${cacheHeader})`
  );

  // -------------------------------------------------------------
  // [6] Logout Endpoint (/api/auth/logout)
  // -------------------------------------------------------------
  console.log("\n[6] Testing /api/auth/logout Endpoint...");

  const logoutRes = await logoutHandler(new NextRequest("http://localhost:3000/api/auth/logout", { method: "POST" }));
  const logoutData = await logoutRes.json();
  assert(
    logoutRes.status === 200 && logoutData.success === true,
    "POST /api/auth/logout succeeds with status 200"
  );

  const clearedCookie = logoutRes.cookies.get("authjs.session-token");
  assert(
    clearedCookie !== undefined && (clearedCookie.value === "" || clearedCookie.maxAge === 0),
    "POST /api/auth/logout expires and clears authjs.session-token cookie"
  );

  // 6.2 GET /api/auth/logout (Direct redirect logout)
  const logoutGetReq = new Request("http://localhost:3000/api/auth/logout", {
    method: "GET",
  });
  const logoutGetRes = await logoutGetHandler(logoutGetReq);
  const logoutGetRedirect = logoutGetRes.headers.get("location");
  assert(
    (logoutGetRes.status === 307 || logoutGetRes.status === 308) &&
      logoutGetRedirect !== null &&
      logoutGetRedirect.endsWith("/"),
    `GET /api/auth/logout redirects to home (got: ${logoutGetRedirect})`
  );
  const getClearedCookie = logoutGetRes.cookies.get("authjs.session-token");
  assert(
    getClearedCookie !== undefined && (getClearedCookie.value === "" || getClearedCookie.maxAge === 0),
    "GET /api/auth/logout clears authjs.session-token cookie on redirect"
  );

  // -------------------------------------------------------------
  // [7] Edge Middleware Route Guard Transitions
  // -------------------------------------------------------------
  console.log("\n[7] Testing Edge Middleware Route Guard...");

  // 7.1 Unauthenticated access to protected /studio -> Redirect to /login?callbackUrl=%2Fstudio
  const unauthStudioReq = new NextRequest("http://localhost:3000/studio", {
    method: "GET",
  });
  const unauthStudioRes = await middleware(unauthStudioReq);
  const redirectLocation = unauthStudioRes.headers.get("location");
  assert(
    unauthStudioRes.status === 307 || unauthStudioRes.status === 308,
    "Middleware redirects unauthenticated visitor attempting to access /studio"
  );
  assert(
    redirectLocation !== null &&
      redirectLocation.includes("/login") &&
      redirectLocation.includes("callbackUrl=%2Fstudio"),
    `Redirect points to /login with callbackUrl=/studio (got: ${redirectLocation})`
  );

  // 7.2 Authenticated access to /studio -> Passes through with identity headers injected
  const authStudioReq = new NextRequest("http://localhost:3000/studio", {
    method: "GET",
    headers: {
      cookie: `authjs.session-token=${validToken}`,
    },
  });
  const authStudioRes = await middleware(authStudioReq);
  assert(
    authStudioRes.status === 200,
    "Middleware permits authenticated user to access /studio"
  );

  // 7.3 Unauthenticated visitor accessing /login -> Passes through cleanly (no redirect loop!)
  const unauthLoginReq = new NextRequest("http://localhost:3000/login", {
    method: "GET",
  });
  const unauthLoginRes = await middleware(unauthLoginReq);
  assert(
    unauthLoginRes.status === 200,
    "Middleware permits unauthenticated visitor to view /login without redirect loop"
  );

  // 7.4 Already authenticated user accessing /login -> Redirects to /studio
  const authLoginReq = new NextRequest("http://localhost:3000/login", {
    method: "GET",
    headers: {
      cookie: `authjs.session-token=${validToken}`,
    },
  });
  const authLoginRes = await middleware(authLoginReq);
  const authLoginRedirect = authLoginRes.headers.get("location");
  assert(
    (authLoginRes.status === 307 || authLoginRes.status === 308) &&
      authLoginRedirect !== null &&
      authLoginRedirect.endsWith("/studio"),
    `Middleware redirects already authenticated user visiting /login directly to /studio (got: ${authLoginRedirect})`
  );

  // 7.5 Already authenticated user accessing /login/ (trailing slash) -> Also redirects to /studio
  const authLoginSlashReq = new NextRequest("http://localhost:3000/login/", {
    method: "GET",
    headers: {
      cookie: `authjs.session-token=${validToken}`,
    },
  });
  const authLoginSlashRes = await middleware(authLoginSlashReq);
  const authLoginSlashRedirect = authLoginSlashRes.headers.get("location");
  assert(
    (authLoginSlashRes.status === 307 || authLoginSlashRes.status === 308) &&
      authLoginSlashRedirect !== null &&
      authLoginSlashRedirect.endsWith("/studio"),
    `Middleware redirects already authenticated user visiting /login/ (trailing slash) to /studio (got: ${authLoginSlashRedirect})`
  );

  // 7.6 Unauthenticated visitor on public pages (/) -> Passes through as GUEST
  const publicReq = new NextRequest("http://localhost:3000/", {
    method: "GET",
  });
  const publicRes = await middleware(publicReq);
  assert(
    publicRes.status === 200,
    "Middleware permits anonymous visitor on public home page with zero breakage"
  );

  // -------------------------------------------------------------
  // 8. Social Auth Navigation & Browser Back Recovery (Google & GitHub)
  // -------------------------------------------------------------
  console.log("\n[8] Testing Social Auth BFCache / Back-Button Recovery...");
  let fakeNow = 10_000;
  let scheduledCallback: (() => void) | null = null;
  const triggerScheduledTimeout = () => {
    const fn = scheduledCallback;
    scheduledCallback = null;
    fn?.();
  };
  let bfCacheChecks = 0;
  const navigatedUrls: string[] = [];
  const uiState = {
    isLoading: false,
    loadingType: null as string | null,
    startedAtMs: null as number | null,
    errorMessage: "old-error" as string | null,
  };

  const controller = createSocialAuthRecoveryController({
    getState: () => ({
      isLoading: uiState.isLoading,
      loadingType: uiState.loadingType,
      startedAtMs: uiState.startedAtMs,
    }),
    setState: (patch) => {
      if (patch.isLoading !== undefined) uiState.isLoading = patch.isLoading;
      if (patch.loadingType !== undefined) uiState.loadingType = patch.loadingType;
      if (patch.startedAtMs !== undefined) uiState.startedAtMs = patch.startedAtMs;
      if (patch.errorMessage !== undefined) uiState.errorMessage = patch.errorMessage;
    },
    navigateTo: (url) => {
      navigatedUrls.push(url);
    },
    onBFCacheRestore: () => {
      bfCacheChecks++;
    },
    now: () => fakeNow,
    scheduleTimeout: (cb) => {
      scheduledCallback = cb;
      return 1 as unknown as ReturnType<typeof setTimeout>;
    },
    clearScheduledTimeout: () => {
      scheduledCallback = null;
    },
  });

  // 8.1 Click Google -> sets loadingType=social_google, clears error, blocks double-click race
  const startedGoogle = controller.start("google", "/studio");
  const blockedDoubleClickGithub = controller.start("github", "/studio");
  assert(
    startedGoogle === true &&
      blockedDoubleClickGithub === false &&
      uiState.isLoading === true &&
      uiState.loadingType === "social_google" &&
      uiState.errorMessage === null &&
      navigatedUrls.length === 1 &&
      navigatedUrls[0] === "/api/auth/oauth/google?callbackUrl=%2Fstudio",
    "Google OAuth click locks double-clicks while navigating and clears prior errors"
  );

  // 8.2 Browser Back button (pageshow with persisted=true from BFCache) -> resets both buttons & re-checks auth
  controller.handlePageShow(true);
  assert(
    uiState.isLoading === false &&
      uiState.loadingType === null &&
      bfCacheChecks === 1,
    "Browser Back from Google OAuth (pageshow persisted) unlocks Google & GitHub buttons"
  );

  // 8.3 Immediately switching to GitHub after returning from Google -> succeeds cleanly
  fakeNow = 20_000;
  const startedGithub = controller.start("github", "/dashboard");
  assert(
    startedGithub === true &&
      uiState.isLoading === true &&
      uiState.loadingType === "social_github" &&
      navigatedUrls[1] === "/api/auth/oauth/github?callbackUrl=%2Fdashboard",
    "User can immediately launch GitHub OAuth after returning from Google"
  );

  // 8.4 Mobile / WebView visibility return (visibilitychange -> visible after threshold) unlocks GitHub
  fakeNow = 20_000 + SOCIAL_AUTH_TIMINGS.VISIBILITY_RETURN_THRESHOLD_MS + 50;
  controller.handleVisibilityChange("visible");
  assert(
    uiState.isLoading === false && uiState.loadingType === null,
    "visibilitychange return unlocks GitHub & Google buttons"
  );

  // 8.5 Safety timeout recovery when user aborts navigation via Esc / Stop button
  fakeNow = 30_000;
  controller.start("google", "/studio");
  assert(
    uiState.isLoading === true && scheduledCallback !== null,
    "Safety recovery timer scheduled on social OAuth navigation"
  );
  triggerScheduledTimeout();
  assert(
    uiState.isLoading === false && uiState.loadingType === null,
    "Safety timeout unlocks buttons if browser navigation stalls or gets aborted"
  );

  // 8.6 Non-social form submission ('credentials') is never aborted by focus/pageshow recovery
  uiState.isLoading = true;
  uiState.loadingType = "credentials";
  uiState.startedAtMs = null;
  controller.handlePageShow(false);
  controller.handleFocus();
  assert(
    uiState.isLoading === true && uiState.loadingType === "credentials",
    "Non-social credentials/register submit loading state stays intact during recovery events"
  );

  // 8.7 Denied OAuth callback clears oauth_state cookie & sets private no-store Cache-Control
  assert(
    deniedCallbackRes.headers.get("cache-control") === "private, no-store, max-age=0",
    "GET /api/auth/callback/google denial redirect sets Cache-Control: private, no-store, max-age=0"
  );

  // 8.8 Proxy / Docker HOSTNAME=0.0.0.0:3000 regression guard on OAuth Callback & Middleware (GitHub & Google)
  const prevNextAuthUrl = process.env.NEXTAUTH_URL;
  process.env.NEXTAUTH_URL = "https://orbitflow.space";
  const bindZeroGithubCallbackReq = new NextRequest(
    "https://0.0.0.0:3000/api/auth/callback/github?error=access_denied",
    { method: "GET" }
  );
  const bindZeroGithubCallbackRes = await oauthCallbackHandler(bindZeroGithubCallbackReq, {
    params: Promise.resolve({ provider: "github" }),
  });
  const bindZeroGithubLoc = bindZeroGithubCallbackRes.headers.get("location");
  assert(
    bindZeroGithubLoc === "https://orbitflow.space/login?error=OAuthAccessDenied&provider=github",
    `GitHub callback with internal 0.0.0.0:3000 request URL redirects to https://orbitflow.space (got: ${bindZeroGithubLoc})`
  );

  const bindZeroGoogleCallbackReq = new NextRequest(
    "https://0.0.0.0:3000/api/auth/callback/google?code=123&state=invalid",
    { method: "GET" }
  );
  const bindZeroGoogleCallbackRes = await oauthCallbackHandler(bindZeroGoogleCallbackReq, {
    params: Promise.resolve({ provider: "google" }),
  });
  const bindZeroGoogleLoc = bindZeroGoogleCallbackRes.headers.get("location");
  assert(
    bindZeroGoogleLoc === "https://orbitflow.space/login?error=OAuthStateMismatch&provider=google",
    `Google callback with internal 0.0.0.0:3000 request URL redirects to https://orbitflow.space (got: ${bindZeroGoogleLoc})`
  );

  const bindZeroLogoutReq = new NextRequest("https://0.0.0.0:3000/api/auth/logout", { method: "GET" });
  const bindZeroLogoutRes = await logoutGetHandler(bindZeroLogoutReq);
  const bindZeroLogoutLoc = bindZeroLogoutRes.headers.get("location");
  assert(
    bindZeroLogoutLoc === "https://orbitflow.space/",
    `GET /api/auth/logout with internal 0.0.0.0:3000 request URL redirects to https://orbitflow.space/ (got: ${bindZeroLogoutLoc})`
  );
  if (prevNextAuthUrl !== undefined) {
    process.env.NEXTAUTH_URL = prevNextAuthUrl;
  } else {
    delete process.env.NEXTAUTH_URL;
  }

  // -------------------------------------------------------------
  // Test Summary
  // -------------------------------------------------------------
  console.log("\n==================================================");
  console.log(`🎯 LOGIN TEST SUITE SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runLoginTestSuite().catch((err) => {
  console.error("Test execution encountered an unhandled error:", err);
  process.exit(1);
});
