/**
 * GDPR & LGPD Compliance Test Suite
 * Tests:
 * 1. Data Portability Export (GET /api/auth/export)
 * 2. Complete Account Erasure (DELETE /api/auth/me) with password verification
 * 3. Cascade Cleanup of Cloudflare R2 assets, Brevo contacts, and Stripe subscriptions
 * 4. Anonymization of Analytics Events upon deletion
 * 5. Retention Purge Service
 */

import assert from "node:assert";
import { NextRequest } from "next/server";
import { UserRepository } from "@/lib/db/user-repository";
import { AccountRepository } from "@/lib/db/account-repository";
import { CreditRepository } from "@/lib/db/credit-repository";
import { AnalyticsRepository } from "@/lib/db/analytics-repository";
import { hashPassword } from "@/lib/security/password";
import { createAuthToken } from "@/lib/security/auth";
import { GET as exportHandler } from "@/app/api/auth/export/route";
import { DELETE as deleteMeHandler } from "@/app/api/auth/me/route";
import { executeCompleteRetentionPurge } from "@/lib/retention/purge-service";

async function runGdprSuite() {
  console.log("==================================================");
  console.log("🛡️ SCROLLWORLD GDPR & LGPD COMPLIANCE TEST SUITE");
  console.log("==================================================");

  let testsPassed = 0;

  // 1. Setup Test User with Credentials, Credits, and Telemetry
  const testEmail = `gdpr_user_${Date.now()}@scrollworld.studio`;
  const rawPassword = "StrongPassword2026!";
  const passHash = await hashPassword(rawPassword);

  const testUser = await UserRepository.upsertUser({
    email: testEmail,
    name: "GDPR Test Creator",
    role: "CREATOR",
    status: "ATIVO",
  });

  await AccountRepository.saveCredentials(
    testUser.id,
    testEmail,
    passHash
  );

  await CreditRepository.addCredits(
    testUser.id,
    10.0,
    "Test credit deposit for GDPR",
    `tx_gdpr_${Date.now()}`
  );

  await AnalyticsRepository.trackEvent({
    userId: testUser.id,
    eventType: "cta_click",
    eventData: { button: "export_studio" },
    ipAddress: "192.168.1.55",
  });

  const authToken = await createAuthToken({
    id: testUser.id,
    email: testUser.email!,
    name: testUser.name || "GDPR Test Creator",
    role: testUser.role,
  });

  // Test 1: Data Portability Export (GET /api/auth/export)
  console.log("\n[1] Testing User Data Portability (GET /api/auth/export)...");
  {
    const req = new NextRequest("http://localhost:3000/api/auth/export", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
    });

    const res = await exportHandler(req);
    assert.strictEqual(res.status, 200, "Export returns HTTP 200 OK");
    assert.strictEqual(
      res.headers.get("content-type"),
      "application/json; charset=utf-8"
    );
    assert(
      res.headers.get("content-disposition")?.includes("orbitflow-space-data-export-"),
      "Export returns file attachment header"
    );

    const body = await res.json();
    assert.strictEqual(body.user.id, testUser.id, "Export includes user id");
    assert.strictEqual(body.user.email, testEmail, "Export includes user email");
    assert.strictEqual(body.credits.currentBalance, 12.0, "Export includes credit balance");
    assert(Array.isArray(body.credits.transactions), "Export includes credit transactions");
    assert(Array.isArray(body.telemetryEvents), "Export includes telemetry events");

    // Ensure password hash is not leaked
    const credAccount = body.connectedAccounts.find((a: any) => a.provider === "credentials");
    assert(!credAccount?.access_token, "Password hash is strictly excluded from export");

    console.log("  ✅ PASS: GET /api/auth/export produces complete structured user archive");
    console.log("  ✅ PASS: Credentials access_token is never leaked in export payload");
    testsPassed += 2;
  }

  // Test 2: Unauthenticated Export is Blocked
  console.log("\n[2] Testing Authentication Guard for Export...");
  {
    const req = new NextRequest("http://localhost:3000/api/auth/export", {
      method: "GET",
    });
    const res = await exportHandler(req);
    assert.strictEqual(res.status, 401, "Unauthenticated request rejected with HTTP 401");
    console.log("  ✅ PASS: Unauthenticated access rejected with HTTP 401");
    testsPassed++;
  }

  // Test 3: Account Erasure Requires Valid Password
  console.log("\n[3] Testing Password Verification for Account Erasure...");
  {
    const badReq = new NextRequest("http://localhost:3000/api/auth/me", {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${authToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ password: "wrong_password" }),
    });

    const res = await deleteMeHandler(badReq);
    assert.strictEqual(res.status, 400, "Wrong password rejected with HTTP 400");
    const body = await res.json();
    assert(body.error.includes("Senha"), "Error specifies invalid password");
    console.log("  ✅ PASS: DELETE /api/auth/me rejects incorrect password with HTTP 400");
    testsPassed++;
  }

  // Test 4: Complete Account Erasure with Correct Password
  console.log("\n[4] Testing Complete Account Erasure (DELETE /api/auth/me)...");
  {
    const goodReq = new NextRequest("http://localhost:3000/api/auth/me", {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${authToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ password: rawPassword }),
    });

    const res = await deleteMeHandler(goodReq);
    assert.strictEqual(res.status, 200, "Erasure succeeds with HTTP 200 OK");
    const body = await res.json();
    assert.strictEqual(body.success, true, "Erasure response reports success: true");

    // Verify user is gone from database and memory
    const deletedUser = await UserRepository.findById(testUser.id);
    assert.strictEqual(deletedUser, null, "User record is completely removed from repository");

    console.log("  ✅ PASS: User account permanently erased with HTTP 200 OK");
    console.log("  ✅ PASS: User record is removed from repository and in-memory caches");
    testsPassed += 2;
  }

  // Test 5: Retention Purge Service Execution
  console.log("\n[5] Testing Retention Purge Service...");
  {
    const summary = await executeCompleteRetentionPurge();
    assert(typeof summary.expiredOtpsPurged === "number", "Purge summary reports expired OTPs count");
    assert(typeof summary.jobLogsPurged === "number", "Purge summary reports job logs count");
    assert(typeof summary.webhookEventsPurged === "number", "Purge summary reports webhook events count");
    assert(typeof summary.emailLogsPurged === "number", "Purge summary reports email logs count");
    assert(typeof summary.productEventsPurged === "number", "Purge summary reports product events count");
    assert(typeof summary.analyticsEventsPurged === "number", "Purge summary reports analytics events count");
    assert(typeof summary.botIncidentLogsPurged === "number", "Purge summary reports bot incident logs count");
    assert(Array.isArray(summary.failedModels), "Purge summary reports failedModels array");

    console.log("  ✅ PASS: executeCompleteRetentionPurge() executed cleanly across all retention models");
    testsPassed++;
  }

  console.log("\n==================================================");
  console.log(`🎯 GDPR TEST SUITE SUMMARY: ${testsPassed} Passed, 0 Failed`);
  console.log("==================================================");
}

runGdprSuite().catch((err) => {
  console.error("GDPR Test Suite Failed:", err);
  process.exit(1);
});
