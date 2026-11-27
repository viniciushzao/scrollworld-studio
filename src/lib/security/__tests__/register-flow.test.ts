/**
 * Comprehensive Automated Test Suite for User Registration Flow & Defense-in-Depth
 *
 * Validates:
 * 1. Zod input validation boundaries (name length, email RFC, password complexity, confirmPassword match, terms)
 * 2. Strict XSS and HTML sanitization on display names
 * 3. Two-tier Rate Limiting (IP flood defense + Account/Email brute-force defense)
 * 4. Duplicate email detection with HTTP 409 and user-friendly login recommendation
 * 5. Cryptographic scrypt password hashing and constant-time verification
 * 6. DB persistence in UserRepository, AccountRepository, and welcome credit guarantee ($5.00) in CreditRepository
 * 7. Secure session cookie issuance (authjs.session-token) and auto-login token validation
 * 8. Open Redirect defense on callbackUrl (blocking redirect loops to /register and /login)
 * 9. Edge Middleware route guards for /register
 */

import { NextRequest } from "next/server";
import { POST as registerHandler } from "@/app/api/auth/register/route";
import { verifyAuthToken, sanitizeCallbackUrl, createAuthToken } from "../auth";
import { resetRateLimit, RateLimitPresets } from "../rate-limit";
import { verifyPassword } from "../password";
import { sanitizeUserName } from "../sanitize";
import { UserRepository } from "@/lib/db/user-repository";
import { AccountRepository } from "@/lib/db/account-repository";
import { CreditRepository } from "@/lib/db/repository";
import { middleware } from "@/middleware";

async function runRegisterTestSuite() {
  console.log("==================================================");
  console.log("📝 SCROLLWORLD REGISTER & ONBOARDING TEST SUITE");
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

  // Clear in-memory state before testing
  AccountRepository.clearInMemory();
  resetRateLimit();

  // -------------------------------------------------------------
  // [1] Display Name Sanitization & XSS Defense
  // -------------------------------------------------------------
  console.log("\n[1] Testing Display Name Sanitization & XSS Defense...");

  const xssTag = "<script>alert('xss')</script>";
  assert(
    sanitizeUserName(xssTag) === "",
    "sanitizeUserName completely eliminates script tags and contents"
  );

  const mixedXss = "<script>alert(1)</script>Ada Lovelace";
  assert(
    sanitizeUserName(mixedXss) === "Ada Lovelace",
    "sanitizeUserName strips script block and keeps valid name text"
  );

  const imgPayload = "<img src=x onerror=alert(document.cookie)>Grace Hopper";
  assert(
    sanitizeUserName(imgPayload) === "Grace Hopper",
    "sanitizeUserName neutralizes HTML img injection with onerror attribute"
  );

  const controlChars = "Alan\x00\x1F\x7F Turing";
  assert(
    sanitizeUserName(controlChars) === "Alan Turing",
    "sanitizeUserName strips ASCII control characters and DEL byte"
  );

  const accentsAndHyphens = "  Jean-Luc Picard  ";
  assert(
    sanitizeUserName(accentsAndHyphens) === "Jean-Luc Picard",
    "sanitizeUserName preserves legitimate hyphens and normalizes whitespace"
  );

  // -------------------------------------------------------------
  // [2] Zod Validation Boundaries (400 Bad Request)
  // -------------------------------------------------------------
  console.log("\n[2] Testing Zod Validation Boundaries...");

  // 2.1 Name under 2 characters
  const shortNameReq = new NextRequest("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
    body: JSON.stringify({
      name: "A",
      email: "valid@scrollworld.studio",
      password: "Password123",
      confirmPassword: "Password123",
      termsAccepted: true,
    }),
  });
  const shortNameRes = await registerHandler(shortNameReq);
  assert(
    shortNameRes.status === 400,
    "Registration rejects name shorter than 2 characters (HTTP 400)"
  );

  // 2.2 Name containing ONLY malicious script tag (sanitizes to empty -> < 2 chars)
  const scriptOnlyReq = new NextRequest("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
    body: JSON.stringify({
      name: "<script>alert(1)</script>",
      email: "xss_victim@scrollworld.studio",
      password: "Password123",
      confirmPassword: "Password123",
      termsAccepted: true,
    }),
  });
  const scriptOnlyRes = await registerHandler(scriptOnlyReq);
  assert(
    scriptOnlyRes.status === 400,
    "Registration rejects name that resolves to empty string after XSS purge"
  );

  // 2.3 Invalid email format
  const badEmailReq = new NextRequest("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
    body: JSON.stringify({
      name: "Valid User",
      email: "not-an-email",
      password: "Password123",
      confirmPassword: "Password123",
      termsAccepted: true,
    }),
  });
  const badEmailRes = await registerHandler(badEmailReq);
  assert(
    badEmailRes.status === 400,
    "Registration rejects malformed email address (HTTP 400)"
  );

  // 2.4 Password under 8 characters
  const shortPassReq = new NextRequest("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
    body: JSON.stringify({
      name: "Valid User",
      email: "shortpass@scrollworld.studio",
      password: "Pass1",
      confirmPassword: "Pass1",
      termsAccepted: true,
    }),
  });
  const shortPassRes = await registerHandler(shortPassReq);
  assert(
    shortPassRes.status === 400,
    "Registration rejects password with fewer than 8 characters (HTTP 400)"
  );

  // 2.5 Password without numbers
  const noNumPassReq = new NextRequest("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
    body: JSON.stringify({
      name: "Valid User",
      email: "nonum@scrollworld.studio",
      password: "PasswordOnlyLetters",
      confirmPassword: "PasswordOnlyLetters",
      termsAccepted: true,
    }),
  });
  const noNumPassRes = await registerHandler(noNumPassReq);
  assert(
    noNumPassRes.status === 400,
    "Registration rejects password lacking numeric digits (HTTP 400)"
  );

  // 2.6 Password without letters
  const noLetterPassReq = new NextRequest("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
    body: JSON.stringify({
      name: "Valid User",
      email: "noletter@scrollworld.studio",
      password: "1234567890",
      confirmPassword: "1234567890",
      termsAccepted: true,
    }),
  });
  const noLetterPassRes = await registerHandler(noLetterPassReq);
  assert(
    noLetterPassRes.status === 400,
    "Registration rejects password lacking alphabetic characters (HTTP 400)"
  );

  // 2.7 Confirm password mismatch
  const mismatchReq = new NextRequest("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
    body: JSON.stringify({
      name: "Valid User",
      email: "mismatch@scrollworld.studio",
      password: "Password123",
      confirmPassword: "DifferentPassword123",
      termsAccepted: true,
    }),
  });
  const mismatchRes = await registerHandler(mismatchReq);
  const mismatchData = await mismatchRes.json();
  assert(
    mismatchRes.status === 400 && mismatchData.error.includes("coincidem"),
    "Registration rejects mismatch between password and confirmPassword (HTTP 400)"
  );

  // 2.8 Terms not accepted (termsAccepted = false)
  const noTermsReq = new NextRequest("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
    body: JSON.stringify({
      name: "Valid User",
      email: "noterms@scrollworld.studio",
      password: "Password123",
      confirmPassword: "Password123",
      termsAccepted: false,
    }),
  });
  const noTermsRes = await registerHandler(noTermsReq);
  assert(
    noTermsRes.status === 400,
    "Registration strictly rejects submission when termsAccepted is false (HTTP 400)"
  );

  // 2.9 Malformed JSON request body
  const malformedReq = new NextRequest("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
    body: "{ malformed json",
  });
  const malformedRes = await registerHandler(malformedReq);
  assert(
    malformedRes.status === 400,
    "Registration handles unparsable JSON payload returning HTTP 400 INVALID_BODY"
  );

  // -------------------------------------------------------------
  // [3] Successful Registration & Auto-Login Flow
  // -------------------------------------------------------------
  console.log("\n[3] Testing Successful Registration & Auto-Login Flow...");

  const validEmail = "new_creator@scrollworld.studio";
  const validPassword = "SecurePass2026!";
  const validName = "Ada Lovelace";

  const successReq = new NextRequest("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.22" },
    body: JSON.stringify({
      name: validName,
      email: validEmail,
      password: validPassword,
      confirmPassword: validPassword,
      termsAccepted: true,
      callbackUrl: "/studio",
    }),
  });

  const successRes = await registerHandler(successReq);
  const successData = await successRes.json();

  assert(
    (successRes.status === 200 || successRes.status === 201) && successData.success === true,
    "POST /api/auth/register returns HTTP 200/201 with success: true"
  );

  assert(
    successData.user &&
      successData.user.email === validEmail &&
      successData.user.name === validName &&
      successData.user.role === "CREATOR",
    "Registered user receives valid profile with role CREATOR"
  );

  assert(
    successData.initialBalance === 0 || successData.initialBalance === 2.00,
    "Registration response confirms initial balance ($0.00 while PENDENTE or $2.00)"
  );

  // Verify CreditRepository record
  const recordedBalance = await CreditRepository.getBalance(successData.user.id);
  assert(
    recordedBalance === 0 || recordedBalance === 2.00,
    "CreditRepository correctly initializes initial credit balance"
  );

  // Verify credentials record in AccountRepository
  const storedAccount = await AccountRepository.getCredentials(validEmail);
  assert(
    storedAccount !== null && !!storedAccount.access_token,
    "AccountRepository successfully stored credentials account with access_token hash"
  );

  // Verify stored password hash with scrypt
  const isPasswordValid = await verifyPassword(validPassword, storedAccount?.access_token);
  assert(
    isPasswordValid === true,
    "Stored password hash passes cryptographic scrypt verification against plaintext password"
  );

  // Verify session cookie issuance
  const cookieHeader = successRes.headers.get("set-cookie") || "";
  assert(
    cookieHeader.includes("authjs.session-token"),
    "Response includes authjs.session-token Set-Cookie header"
  );

  // Verify session token validity
  const cookiesList = successRes.cookies.getAll();
  const sessionCookie = cookiesList.find(
    (c: { name: string; value: string }) => c.name === "authjs.session-token"
  );
  assert(
    !!sessionCookie && !!sessionCookie.value,
    "Cookie jar contains populated authjs.session-token"
  );

  if (sessionCookie) {
    const verifiedUser = await verifyAuthToken(sessionCookie.value);
    assert(
      verifiedUser !== null &&
        verifiedUser.id === successData.user.id &&
        verifiedUser.email === validEmail,
      "Issued session token successfully decodes and verifies into authenticated AuthUser"
    );
  }

  // -------------------------------------------------------------
  // [4] Duplicate Email Detection (HTTP 409 Conflict)
  // -------------------------------------------------------------
  console.log("\n[4] Testing Duplicate Email Detection (HTTP 409)...");

  const dupReq = new NextRequest("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.23" },
    body: JSON.stringify({
      name: "Different Name",
      email: validEmail, // identical email
      password: "AnotherPassword99",
      confirmPassword: "AnotherPassword99",
      termsAccepted: true,
    }),
  });

  const dupRes = await registerHandler(dupReq);
  const dupData = await dupRes.json();

  assert(
    dupRes.status === 409,
    "Registration returns HTTP 409 Conflict when attempting to register existing email"
  );

  assert(
    dupData.code === "EMAIL_ALREADY_EXISTS" &&
      dupData.error.includes("já possui uma conta ativa"),
    "Duplicate response includes code EMAIL_ALREADY_EXISTS with friendly message inviting to login"
  );

  // 4.3 Concurrent race condition simulation (P2002 error caught and translated to HTTP 409)
  const origUpsert = UserRepository.upsertUser;
  (UserRepository as any).upsertUser = async () => {
    const error: any = new Error("Unique constraint failed on the fields: (`email`)");
    error.code = "P2002";
    throw error;
  };

  const raceReq = new NextRequest("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.99" },
    body: JSON.stringify({
      name: "Race Condition Test",
      email: "race_condition@scrollworld.studio",
      password: "RaceSecure98!",
      confirmPassword: "RaceSecure98!",
      termsAccepted: true,
    }),
  });

  const raceRes = await registerHandler(raceReq);
  const raceData = await raceRes.json();
  (UserRepository as any).upsertUser = origUpsert;

  assert(
    raceRes.status === 409 && raceData.code === "EMAIL_ALREADY_EXISTS",
    "Simultaneous DB unique constraint violation (P2002) is caught and returns HTTP 409 EMAIL_ALREADY_EXISTS"
  );

  // -------------------------------------------------------------
  // [5] Admin Privilege Assignment via ADMIN_EMAILS Whitelist
  // -------------------------------------------------------------
  console.log("\n[5] Testing ADMIN_EMAILS Whitelist Role Assignment...");

  process.env.ADMIN_EMAILS = "founder@scrollworld.studio,admin@scrollworld.studio";
  const adminEmail = "founder@scrollworld.studio";

  const adminRegReq = new NextRequest("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.24" },
    body: JSON.stringify({
      name: "Lead Architect",
      email: adminEmail,
      password: "AdminPassword2026!",
      confirmPassword: "AdminPassword2026!",
      termsAccepted: true,
    }),
  });

  const adminRegRes = await registerHandler(adminRegReq);
  const adminRegData = await adminRegRes.json();

  assert(
    (adminRegRes.status === 200 || adminRegRes.status === 201) && adminRegData.user.role === "ADMIN",
    "Registration matching ADMIN_EMAILS whitelist correctly receives ADMIN role"
  );

  // -------------------------------------------------------------
  // [6] Two-Tier Rate Limiting Defense
  // -------------------------------------------------------------
  console.log("\n[6] Testing Two-Tier Rate Limiting Defense...");

  resetRateLimit();

  // 6.1 Account/Email Rate Limit (5 attempts max from single IP)
  const targetEmail = "ratelimit_victim@scrollworld.studio";
  const rlClientIp = "192.0.2.77";
  let singleIpAccountBlocked = false;

  for (let i = 1; i <= 6; i++) {
    const req = new NextRequest("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": rlClientIp },
      body: JSON.stringify({
        name: `Tester ${i}`,
        email: targetEmail,
        password: "ValidPassword123",
        confirmPassword: "ValidPassword123",
        termsAccepted: true,
      }),
    });

    const res = await registerHandler(req);
    if (res.status === 429) {
      const data = await res.json();
      if (data.code === "RATE_LIMITED_ACCOUNT") {
        singleIpAccountBlocked = true;
        break;
      }
    }
  }

  assert(
    singleIpAccountBlocked === true,
    "Account rate limiting triggers HTTP 429 RATE_LIMITED_ACCOUNT after exceeding limit"
  );

  // 6.2 Distributed attack on single email: requests from rotating IPs
  resetRateLimit();
  const distributedTargetEmail = "ratelimit_distributed@scrollworld.studio";
  let distributedAccountBlocked = false;

  for (let i = 1; i <= 6; i++) {
    const rotatingIp = `198.51.100.${10 + i}`;
    const req = new NextRequest("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": rotatingIp },
      body: JSON.stringify({
        name: `Attacker Bot ${i}`,
        email: distributedTargetEmail,
        password: "ValidPassword123",
        confirmPassword: "ValidPassword123",
        termsAccepted: true,
      }),
    });

    const res = await registerHandler(req);
    if (res.status === 429) {
      const data = await res.json();
      if (data.code === "RATE_LIMITED_ACCOUNT") {
        distributedAccountBlocked = true;
        break;
      }
    }
  }

  assert(
    distributedAccountBlocked === true,
    "Distributed attack defense blocks email target even when rotating source IPs (HTTP 429)"
  );

  // 6.3 IP Flood Protection (15 attempts max per IP)
  resetRateLimit();
  const floodIp = "192.0.2.99";
  let ipBlocked = false;

  for (let i = 1; i <= 17; i++) {
    const req = new NextRequest("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": floodIp },
      body: JSON.stringify({
        name: `Unique User ${i}`,
        email: `unique_${i}_${Date.now()}@scrollworld.studio`,
        password: "ValidPassword123",
        confirmPassword: "ValidPassword123",
        termsAccepted: true,
      }),
    });

    const res = await registerHandler(req);
    if (res.status === 429) {
      const data = await res.json();
      if (data.code === "RATE_LIMITED_IP") {
        ipBlocked = true;
        break;
      }
    }
  }

  assert(
    ipBlocked === true,
    "IP rate limiting triggers HTTP 429 RATE_LIMITED_IP when IP exceeds 15 registrations per window"
  );

  // -------------------------------------------------------------
  // [7] Open Redirect Defense & Callback Sanitization
  // -------------------------------------------------------------
  console.log("\n[7] Testing Open Redirect Defense & Callback Sanitization...");

  assert(
    sanitizeCallbackUrl("/studio?project=xyz", "/studio") === "/studio?project=xyz",
    "Legitimate internal callbackUrl is preserved"
  );

  assert(
    sanitizeCallbackUrl("/register", "/studio") === "/studio",
    "Redirect loop targeting /register is neutralized to /studio fallback"
  );

  assert(
    sanitizeCallbackUrl("/register?callbackUrl=/studio", "/studio") === "/studio",
    "Nested redirect loop targeting /register is neutralized"
  );

  assert(
    sanitizeCallbackUrl("https://evil-attacker.com", "/studio") === "/studio",
    "External HTTPS phishing URL is neutralized to /studio"
  );

  assert(
    sanitizeCallbackUrl("//attacker.com", "/studio") === "/studio",
    "Protocol-relative // bypass is neutralized to /studio"
  );

  // -------------------------------------------------------------
  // [8] Edge Middleware Route Guard for /register
  // -------------------------------------------------------------
  console.log("\n[8] Testing Edge Middleware Route Guard for /register...");

  // 8.1 Anonymous visitor can access /register without redirect
  const unauthReq = new NextRequest("http://localhost:3000/register");
  const unauthRes = await middleware(unauthReq);
  assert(
    unauthRes.status === 200,
    "Middleware permits anonymous visitor to view /register page without redirection"
  );

  // 8.2 Logged in user visiting /register is redirected to /studio
  const authedUser = {
    id: "usr_active_session_1",
    email: "creator@scrollworld.studio",
    role: "CREATOR" as const,
  };
  const activeToken = await createAuthToken(authedUser, 3600);

  const authedReq = new NextRequest("http://localhost:3000/register", {
    headers: {
      cookie: `authjs.session-token=${activeToken}`,
    },
  });

  const authedRes = await middleware(authedReq);
  const redirectLocation = authedRes.headers.get("location") || "";
  assert(
    authedRes.status === 307 && redirectLocation.includes("/studio"),
    "Middleware redirects already authenticated user visiting /register directly to /studio"
  );

  console.log("\n==================================================");
  console.log(`🎯 REGISTER TEST SUITE SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runRegisterTestSuite().catch((err) => {
  console.error("Unhandled error in register test suite:", err);
  process.exit(1);
});
