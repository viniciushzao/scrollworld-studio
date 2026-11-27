import { NextRequest } from "next/server";
import { POST as loginHandler } from "@/app/api/auth/login/route";
import { POST as logoutHandler } from "@/app/api/auth/logout/route";
import { POST as registerHandler } from "@/app/api/auth/register/route";
import { POST as resendHandler } from "@/app/api/auth/resend-verification/route";
import { POST as verifyEmailHandler } from "@/app/api/auth/verify-email/route";
import { CreditRepository } from "@/lib/db/repository";
import { UserRepository } from "@/lib/db/user-repository";
import { createAuthToken } from "@/lib/security/auth";
import { resetRateLimit } from "@/lib/security/rate-limit";
import { middleware } from "@/middleware";
import {
  buildJsonRequest,
  capturedEmails,
  computeMedianMs,
  configureSecurityTestEnv,
  createSyntheticActor,
  readJsonBody,
  recordCheck,
  sanitizeAllState,
  SubcaseResult,
  summarizeVector,
  VectorSummary,
} from "./harness";

async function testVector1UserEnumeration(): Promise<VectorSummary> {
  sanitizeAllState();
  const subcases: SubcaseResult[] = [];
  const actor = await createSyntheticActor({
    id: "sec13_v1_user",
    email: "sec13.existing@orbitflow.space",
    name: "Existing Vector1",
    role: "CREATOR",
    status: "ATIVO",
  });

  // 1.1 Oracle equivalence on POST /api/auth/login
  const resExist = await loginHandler(
    buildJsonRequest("http://localhost:3000/api/auth/login", "POST", { mode: "credentials", email: actor.email, password: "WrongPassword99!" }, { "x-forwarded-for": "198.51.100.10" })
  );
  const resMissing = await loginHandler(
    buildJsonRequest("http://localhost:3000/api/auth/login", "POST", { mode: "credentials", email: "sec13.nonexistent@orbitflow.space", password: "WrongPassword99!" }, { "x-forwarded-for": "198.51.100.11" })
  );
  const bodyExist = await readJsonBody(resExist);
  const bodyMissing = await readJsonBody(resMissing);
  const oracleMatch =
    resExist.status === 401 &&
    resMissing.status === 401 &&
    bodyExist.code === "INVALID_CREDENTIALS" &&
    bodyMissing.code === "INVALID_CREDENTIALS" &&
    bodyExist.error === bodyMissing.error;

  subcases.push(
    recordCheck(1, "1", "Login oracle equivalence (existing vs non-existent)", oracleMatch, "Both return 401 with identical code and error", `exist=${resExist.status}/${String(bodyExist.code)}, missing=${resMissing.status}/${String(bodyMissing.code)}`)
  );

  // 1.2 Timing symmetry across 15 paired samples after 2 warmups
  const existLatencies: number[] = [];
  const missingLatencies: number[] = [];
  for (let i = 0; i < 17; i++) {
    resetRateLimit();
    const runExistingFirst = i % 2 === 0;
    const measureLogin = async (email: string, ip: string): Promise<number> => {
      const t0 = performance.now();
      await loginHandler(buildJsonRequest("http://localhost:3000/api/auth/login", "POST", { mode: "credentials", email, password: "WrongPassword99!" }, { "x-forwarded-for": ip }));
      return performance.now() - t0;
    };
    const d1 = runExistingFirst ? await measureLogin(actor.email, `198.51.100.${30 + i}`) : await measureLogin("sec13.nobody@orbitflow.space", `198.51.100.${60 + i}`);
    const d2 = runExistingFirst ? await measureLogin("sec13.nobody@orbitflow.space", `198.51.100.${60 + i}`) : await measureLogin(actor.email, `198.51.100.${30 + i}`);
    if (i >= 2) {
      existLatencies.push(runExistingFirst ? d1 : d2);
      missingLatencies.push(runExistingFirst ? d2 : d1);
    }
  }
  const medExist = computeMedianMs(existLatencies);
  const medMissing = computeMedianMs(missingLatencies);
  const deltaMs = Math.abs(medExist - medMissing);

  subcases.push(
    recordCheck(1, "2", "Login timing symmetry (15 samples median delta <= 15 ms)", deltaMs <= 15, "|Median(exist) - Median(missing)| <= 15 ms", `exist=${medExist.toFixed(2)}ms, missing=${medMissing.toFixed(2)}ms, delta=${deltaMs.toFixed(2)}ms`, deltaMs)
  );

  // 1.3 Resend-verification anti-enumeration oracle
  const resResendActive = await resendHandler(buildJsonRequest("http://localhost:3000/api/auth/resend-verification", "POST", { email: actor.email }));
  const resResendMissing = await resendHandler(buildJsonRequest("http://localhost:3000/api/auth/resend-verification", "POST", { email: "sec13.ghost@orbitflow.space" }));

  subcases.push(
    recordCheck(1, "3", "Resend verification uniform anti-enumeration oracle", resResendActive.status === 200 && resResendMissing.status === 200, "HTTP 200 for both ATIVO and unknown accounts", `ATIVO=${resResendActive.status}, unknown=${resResendMissing.status}`)
  );

  sanitizeAllState();
  return summarizeVector(1, "User Enumeration", subcases);
}

async function testVector3TrialAbuse(): Promise<VectorSummary> {
  sanitizeAllState();
  const subcases: SubcaseResult[] = [];
  const registerPayload = (name: string, email: string) => ({
    name,
    email,
    password: "Sec13ValidPassword!2026",
    confirmPassword: "Sec13ValidPassword!2026",
    termsAccepted: true,
  });

  // 3.1 Base signup + OTP grants single $2.00 welcome credit
  const baseEmail = "sec13.analima@gmail.com";
  const regBase = await registerHandler(buildJsonRequest("http://localhost:3000/api/auth/register", "POST", registerPayload("Ana Lima", baseEmail), { "x-forwarded-for": "198.51.101.1" }));
  const baseBody = await readJsonBody(regBase);
  const otp = capturedEmails.find((m) => m.toEmail === baseEmail)?.otpCode || "";
  const verifyRes = await verifyEmailHandler(buildJsonRequest("http://localhost:3000/api/auth/verify-email", "POST", { email: baseEmail, codigo: otp }, { "x-forwarded-for": "198.51.101.1" }));
  const baseUser = await UserRepository.findByEmail(baseEmail);
  const balAfterVerify = baseUser ? await CreditRepository.getBalance(baseUser.id) : -1;

  subcases.push(
    recordCheck(3, "1", "Base signup activates US$ 2.00 welcome bonus once", regBase.status === 201 && verifyRes.status === 200 && balAfterVerify === 2, "register=201, verify=200, balance=2", `register=${regBase.status}, initBal=${String(baseBody.initialBalance)}, verify=${verifyRes.status}, bal=${balAfterVerify}`)
  );

  // 3.2 Canonical email alias collision (+1 and dotless gmail)
  const resPlus = await registerHandler(buildJsonRequest("http://localhost:3000/api/auth/register", "POST", registerPayload("Ana Plus", "sec13.analima+1@gmail.com"), { "x-forwarded-for": "198.51.101.2" }));
  const resDotless = await registerHandler(buildJsonRequest("http://localhost:3000/api/auth/register", "POST", registerPayload("Ana Dotless", "sec13analima@gmail.com"), { "x-forwarded-for": "198.51.101.3" }));

  subcases.push(
    recordCheck(3, "2", "Gmail canonical alias duplicate prevention (+1 & dotless)", resPlus.status === 409 && resDotless.status === 409, "HTTP 409 TRIAL_ALREADY_CLAIMED / EMAIL_ALREADY_EXISTS for aliases", `plus=${resPlus.status}, dotless=${resDotless.status}`)
  );

  // 3.3 Disposable email blocking
  const resTemp = await registerHandler(buildJsonRequest("http://localhost:3000/api/auth/register", "POST", registerPayload("Disposable User", "sec13temp@mailinator.com"), { "x-forwarded-for": "198.51.101.4" }));

  subcases.push(
    recordCheck(3, "3", "Disposable email domain blocked on registration", resTemp.status === 422, "HTTP 422 DISPOSABLE_EMAIL_BLOCKED", `mailinator.com=${resTemp.status}`)
  );

  sanitizeAllState();
  return summarizeVector(3, "Trial Abuse", subcases);
}

async function testVector5CredentialStuffing(): Promise<VectorSummary> {
  sanitizeAllState();
  const subcases: SubcaseResult[] = [];

  // 5.1 Compromised & weak sequential password check on registration
  const resWeakDigits = await registerHandler(
    buildJsonRequest("http://localhost:3000/api/auth/register", "POST", { name: "Weak Digits", email: "sec13.weak1@orbitflow.space", password: "12345678", confirmPassword: "12345678", termsAccepted: true }, { "x-forwarded-for": "198.51.102.1" })
  );
  const resLeakedCommon = await registerHandler(
    buildJsonRequest("http://localhost:3000/api/auth/register", "POST", { name: "Leaked Common", email: "sec13.weak2@orbitflow.space", password: "Password123!", confirmPassword: "Password123!", termsAccepted: true }, { "x-forwarded-for": "198.51.102.2" })
  );
  const resNumSeq = await registerHandler(
    buildJsonRequest("http://localhost:3000/api/auth/register", "POST", { name: "Num Seq", email: "sec13.weak3@orbitflow.space", password: "My1234Pass!", confirmPassword: "My1234Pass!", termsAccepted: true }, { "x-forwarded-for": "198.51.102.3" })
  );
  const resAlphaSeq = await registerHandler(
    buildJsonRequest("http://localhost:3000/api/auth/register", "POST", { name: "Alpha Seq", email: "sec13.weak4@orbitflow.space", password: "SuperAbc99!", confirmPassword: "SuperAbc99!", termsAccepted: true }, { "x-forwarded-for": "198.51.102.4" })
  );
  const resStrongWord = await registerHandler(
    buildJsonRequest("http://localhost:3000/api/auth/register", "POST", { name: "Strong Studio", email: "sec13.strong@orbitflow.space", password: "Studio#9472!K", confirmPassword: "Studio#9472!K", termsAccepted: true }, { "x-forwarded-for": "198.51.102.5" })
  );

  subcases.push(
    recordCheck(
      5,
      "1",
      "Compromised & sequential password rejection without false positive on Studio#9472!K",
      resWeakDigits.status >= 400 && resLeakedCommon.status === 422 && resNumSeq.status === 422 && resAlphaSeq.status === 422 && resStrongWord.status === 201,
      "400/422 for weak/sequential passwords and 201 for Studio#9472!K",
      `12345678=${resWeakDigits.status}, Password123!=${resLeakedCommon.status}, My1234Pass!=${resNumSeq.status}, SuperAbc99!=${resAlphaSeq.status}, Studio#9472!K=${resStrongWord.status}`
    )
  );

  // 5.2 Account-level burst throttling across IP rotation
  const victim = await createSyntheticActor({
    id: "sec13_v5_victim",
    email: "sec13.stuffing@orbitflow.space",
    name: "Stuffing Victim",
    role: "CREATOR",
    status: "ATIVO",
  });
  const statuses: number[] = [];
  let retryAfter = "";
  let eleventhCode = "";
  for (let i = 1; i <= 11; i++) {
    const res = await loginHandler(buildJsonRequest("http://localhost:3000/api/auth/login", "POST", { mode: "credentials", email: victim.email, password: `WrongPass_${i}` }, { "x-forwarded-for": `203.0.113.${i}` }));
    statuses.push(res.status);
    if (i === 11) {
      retryAfter = res.headers.get("retry-after") || "";
      const body = await readJsonBody(res);
      eleventhCode = String(body.code || "");
    }
  }
  const firstTenOk = statuses.slice(0, 10).every((s) => s === 401);
  const throttledOn11 = statuses[10] === 429 && eleventhCode === "RATE_LIMITED" && retryAfter.length > 0;

  subcases.push(
    recordCheck(5, "2", "Account-level burst throttling across 11 rotated IPs", firstTenOk && throttledOn11, "Attempts 1-10=401, attempt 11=429 RATE_LIMITED + Retry-After", `statuses=[${statuses.join(",")}], code=${eleventhCode}, Retry-After=${retryAfter}`)
  );

  sanitizeAllState();
  return summarizeVector(5, "Credential Stuffing", subcases);
}

async function testVector6BrokenSessionInvalidation(): Promise<VectorSummary> {
  sanitizeAllState();
  const subcases: SubcaseResult[] = [];
  const actor = await createSyntheticActor({
    id: "sec13_v6_user",
    email: "sec13.session@orbitflow.space",
    name: "Session User",
    role: "CREATOR",
    status: "ATIVO",
  });

  const tokenA = actor.token;
  const tokenB = await createAuthToken({ id: actor.id, email: actor.email, name: actor.name, role: actor.role, status: actor.status });

  // 6.1 Logout clears cookies on Session A
  const logoutRes = await logoutHandler(new NextRequest("http://localhost:3000/api/auth/logout", { method: "POST" }));
  const setCookie = logoutRes.headers.get("set-cookie") || "";
  const clearedCookie = logoutRes.status === 200 && setCookie.includes("authjs.session-token=;") && setCookie.includes("Max-Age=0");

  subcases.push(
    recordCheck(6, "1", "Logout expires client session cookies", clearedCookie, "HTTP 200 and Set-Cookie Max-Age=0", `status=${logoutRes.status}, hasCookieExpiry=${clearedCookie}`)
  );

  // 6.2 Replay Session B token after account block/revocation via middleware
  await UserRepository.updateVerificationStatus(actor.id, "BLOQUEADO");
  const replayReq = buildJsonRequest("http://localhost:3000/api/credits", "GET", undefined, { cookie: `authjs.session-token=${tokenB}; x-session-A=${tokenA}` });
  const mwRes = await middleware(replayReq);

  subcases.push(
    recordCheck(6, "2", "Revoke pre-existing Session B JWT after credential revocation/block", mwRes.status === 401 || mwRes.status === 403, "Middleware rejects Session B JWT with 401/403 after DB revocation", `middleware status=${mwRes.status} (stateless JWT lacks server token_version check)`)
  );

  sanitizeAllState();
  return summarizeVector(6, "Broken Session Invalidation", subcases);
}

export async function runAuthIdentityVectors(): Promise<VectorSummary[]> {
  configureSecurityTestEnv();
  return [
    await testVector1UserEnumeration(),
    await testVector3TrialAbuse(),
    await testVector5CredentialStuffing(),
    await testVector6BrokenSessionInvalidation(),
  ];
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("/vectors-auth-identity.test.ts")) {
  runAuthIdentityVectors().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
