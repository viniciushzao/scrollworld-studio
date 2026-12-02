/**
 * Comprehensive Security & Integrity Test Suite (ADR-002 & ADR-003)
 * Validates:
 * 1. Edge Middleware token verification, anti-spoofing & header injection
 * 2. Atomic Credit Deduction (TOCTOU race condition prevention)
 * 3. Strict Tenant IDOR Access Control (GET, PUT, DELETE, RENDER)
 * 4. Credit-gated render pipeline job enqueuing
 */

import {
  createAuthToken,
  verifyAuthToken,
  extractTokenFromRequest,
  getAuthenticatedUser,
  verifyProjectOwnership,
  base64UrlEncode,
  hasPermission,
  isGuest,
} from "../auth";
import { CreditRepository, ProjectRepository } from "../../db/repository";
import { evaluateStudioGenerationGate } from "../../../app/studio/photo-sequence/credit-gate";

async function runSecuritySuite() {
  process.env.DATABASE_URL = "";

  console.log("==================================================");
  console.log("🛡️ RUNNING SCROLLWORLD SPRINT 1 SECURITY TEST SUITE");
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
  // [1] Edge Token Verification & Anti-Spoofing
  // -------------------------------------------------------------
  console.log("\n[1] Testing Auth.js / JWE / JWT Token Verification & Anti-Spoofing...");

  // Unsigned demo token shortcuts must be rejected
  const devUser = await verifyAuthToken("Bearer dev_user_creator_123");
  assert(
    devUser === null,
    "Strictly reject unsigned dev_user_ tokens (no demo bypass allowed)"
  );

  // Signed token test
  const signedCreatorToken = await createAuthToken({
    id: "usr_verified_creator_123",
    role: "CREATOR",
    email: "verified@scrollworld.studio",
  });
  const verifiedCreator = await verifyAuthToken(signedCreatorToken);
  assert(
    verifiedCreator !== null && verifiedCreator.id === "usr_verified_creator_123" && verifiedCreator.role === "CREATOR",
    "Decode cryptographically signed JWT with CREATOR role"
  );

  // API Key token
  const apiKeyUser = await verifyAuthToken("sw_live_abcdef123456");
  assert(
    apiKeyUser !== null && apiKeyUser.role === "PRO" && apiKeyUser.id.startsWith("api_user_"),
    "Decode sw_ API Key with PRO role"
  );

  // JWT Token with claims
  const validSignedJwt = await createAuthToken({
    id: "usr_abc123",
    email: "creator@example.com",
    role: "CREATOR",
  }, 3600);
  const parsedJwt = await verifyAuthToken(validSignedJwt);
  assert(
    parsedJwt !== null && parsedJwt.id === "usr_abc123" && parsedJwt.role === "CREATOR",
    "Decode structured JWT payload claims (sub, email, role)"
  );

  // Expired token
  const expiredJwt = await createAuthToken({
    id: "usr_expired",
    role: "CREATOR",
  }, -3600);
  const expiredResult = await verifyAuthToken(expiredJwt);
  assert(
    expiredResult === null,
    "Reject expired JWT token (exp in the past)"
  );

  // Token extraction from Authorization header
  const headersWithAuth = new Headers({
    authorization: "Bearer sw_live_secret_key_123",
  });
  const extractedBearer = extractTokenFromRequest(headersWithAuth);
  assert(
    extractedBearer === "sw_live_secret_key_123",
    "Extract token from Authorization: Bearer header"
  );

  // Token extraction from cookie
  const headersWithCookie = new Headers({
    cookie: "other_cookie=123; authjs.session-token=sess_token_xyz; theme=dark",
  });
  const extractedCookie = extractTokenFromRequest(headersWithCookie);
  assert(
    extractedCookie === "sess_token_xyz",
    "Extract token from authjs.session-token cookie"
  );

  // -------------------------------------------------------------
  // [2] Atomic Credit Deduction & TOCTOU Prevention (ADR-003)
  // -------------------------------------------------------------
  console.log("\n[2] Testing Atomic Credit Deduction (ADR-003)...");

  const testUserId = `user_atomic_${Date.now()}`;

  // Initial balance is default $2.00
  const initialBalance = await CreditRepository.getBalance(testUserId);
  assert(initialBalance === 2.00, `Initial balance is $2.00 (got $${initialBalance})`);

  // Deduct $0.50 for a draft render
  const deduction1 = await CreditRepository.deductCreditsAtomic(testUserId, 0.50, "Draft render job 1");
  assert(
    deduction1.success && deduction1.remainingBalance === 1.50,
    `Atomic deduction of $0.50 succeeded. Balance remaining: $${deduction1.remainingBalance}`
  );

  // Deduct $0.25 for another render
  const deduction2 = await CreditRepository.deductCreditsAtomic(testUserId, 0.25, "Draft render job 2");
  assert(
    deduction2.success && deduction2.remainingBalance === 1.25,
    `Atomic deduction of $0.25 succeeded. Balance remaining: $${deduction2.remainingBalance}`
  );

  // Try to deduct $5.00 (exceeds balance of $1.25) -> Must fail cleanly without negative balance
  const deductionOverdraft = await CreditRepository.deductCreditsAtomic(testUserId, 5.00, "Expensive render");
  assert(
    !deductionOverdraft.success &&
    deductionOverdraft.error === "INSUFFICIENT_CREDITS" &&
    deductionOverdraft.remainingBalance === 1.25,
    `Overdraft attempt rejected with INSUFFICIENT_CREDITS. Balance preserved at $${deductionOverdraft.remainingBalance}`
  );

  // Add credits ($10.25)
  const balanceAfterTopUp = await CreditRepository.addCredits(testUserId, 10.25, "Stripe top-up");
  assert(
    balanceAfterTopUp === 11.50,
    `Credit top-up of $10.25 succeeded. New balance: $${balanceAfterTopUp}`
  );

  // High Concurrency / TOCTOU Race Condition Simulation
  console.log("  ⚡ Simulating 10 concurrent deduction requests on $11.50 balance ($2.00 each)...");
  const concurrentDeductions = await Promise.all(
    Array.from({ length: 10 }).map((_, i) =>
      CreditRepository.deductCreditsAtomic(testUserId, 2.00, `Concurrent render ${i}`)
    )
  );

  const successfulCount = concurrentDeductions.filter((r) => r.success).length;
  const failedCount = concurrentDeductions.filter((r) => !r.success).length;
  const finalBalance = await CreditRepository.getBalance(testUserId);

  assert(
    successfulCount === 5 && failedCount === 5,
    `Exactly 5 of 10 requests succeeded ($10.00 total) without double-spending. (Success: ${successfulCount}, Failed: ${failedCount})`
  );
  assert(
    finalBalance === 1.50,
    `Final balance is exactly $1.50 (got $${finalBalance})`
  );

  // -------------------------------------------------------------
  // [3] IDOR & Tenant Isolation Defense (ADR-002)
  // -------------------------------------------------------------
  console.log("\n[3] Testing IDOR & Multi-Tenant Access Control...");

  const userAlice = "usr_alice_001";
  const userBob = "usr_bob_002";
  const userAdmin = "usr_admin_999";

  // Ownership verification helper
  assert(
    verifyProjectOwnership(userAlice, userAlice, "CREATOR") === true,
    "Alice can access Alice's project"
  );
  assert(
    verifyProjectOwnership(userAlice, userBob, "CREATOR") === false,
    "Bob is BLOCKED from accessing Alice's project (IDOR prevented)"
  );
  assert(
    verifyProjectOwnership(userAlice, null, "CREATOR") === false,
    "Anonymous requester is BLOCKED from Alice's project"
  );
  assert(
    verifyProjectOwnership(userAlice, userAdmin, "ADMIN") === true,
    "Admin can access Alice's project"
  );
  assert(
    verifyProjectOwnership(null, userBob, "CREATOR") === true,
    "Unassigned / demo project is accessible by authenticated creator"
  );

  // Project Repository Tenant Enforcement
  const aliceProject = await ProjectRepository.create(
    {
      title: "Alice Luxury Brand",
      description: "Alice exclusive world",
      artStyle: "luxury-editorial",
      cameraMotion: "forward-dive",
      aspectRatio: "16:9",
      scenes: [
        {
          order: 0,
          title: "Scene 1",
          prompt: "Luxury marble foyer",
          cameraMovement: "forward-dive",
          diveScrollPx: 1200,
          lingerFactor: 0.3,
          duration: 4.0,
          tags: [],
        },
      ],
    } as any,
    userAlice
  );

  assert(
    aliceProject.userId === userAlice,
    `Created project assigned to Alice (userId: ${aliceProject.userId})`
  );

  // Bob attempts to find Alice's project via tenant query
  const bobFetch = await ProjectRepository.findByIdOrSlug(aliceProject.id, userBob);
  assert(
    bobFetch === null,
    "ProjectRepository.findByIdOrSlug returns null when Bob queries Alice's project (IDOR shielded)"
  );

  // Alice fetches her own project
  const aliceFetch = await ProjectRepository.findByIdOrSlug(aliceProject.id, userAlice);
  assert(
    aliceFetch !== null && aliceFetch.id === aliceProject.id,
    "ProjectRepository.findByIdOrSlug returns project when Alice queries her own project"
  );

  // Bob attempts unauthorized update on Alice's project
  let bobUpdateBlocked = false;
  try {
    await ProjectRepository.update(
      aliceProject.id,
      { title: "Hacked by Bob" },
      userBob
    );
  } catch (err: any) {
    bobUpdateBlocked = err.message.includes("Unauthorized");
  }
  assert(
    bobUpdateBlocked,
    "ProjectRepository.update throws Unauthorized when Bob attempts mutation on Alice's project"
  );

  // Bob attempts unauthorized delete on Alice's project
  let bobDeleteBlocked = false;
  try {
    await ProjectRepository.delete(aliceProject.id, userBob);
  } catch (err: any) {
    bobDeleteBlocked = err.message.includes("Unauthorized");
  }
  assert(
    bobDeleteBlocked,
    "ProjectRepository.delete throws Unauthorized when Bob attempts deletion of Alice's project"
  );

  // Alice successfully updates her project
  const updatedAliceProject = await ProjectRepository.update(
    aliceProject.id,
    { title: "Alice Updated Luxury Brand" },
    userAlice
  );
  assert(
    updatedAliceProject !== null && updatedAliceProject.title === "Alice Updated Luxury Brand",
    "Alice successfully updates her own project"
  );

  // Clean up
  await ProjectRepository.delete(aliceProject.id, userAlice);

  // -------------------------------------------------------------
  // [4] Disconnected Authentication vs Balance Flow & RBAC
  // -------------------------------------------------------------
  console.log("\n[4] Testing Disconnected Authentication vs Balance Flow & RBAC...");

  // 4.1 Guest Role Token Validation
  const guestToken = await createAuthToken({
    id: "guest_visitor_001",
    role: "GUEST",
  });
  const guestUser = await verifyAuthToken(guestToken);
  assert(
    guestUser !== null && guestUser.role === "GUEST" && guestUser.isAnonymous === true,
    "Guest bearer token explicitly maps to GUEST role and isAnonymous=true"
  );
  assert(isGuest(guestUser) === true, "isGuest helper returns true for guest user");
  assert(isGuest(verifiedCreator) === false, "isGuest helper returns false for creator user");

  // 4.2 RBAC Permission Matrix Checks
  assert(
    hasPermission("GUEST", "public:read") === true,
    "GUEST can read public demos and marketing pages"
  );
  assert(
    hasPermission("GUEST", "render:trigger") === false,
    "GUEST is FORBIDDEN from triggering GPU video renders"
  );
  assert(
    hasPermission("GUEST", "project:create") === false,
    "GUEST is FORBIDDEN from creating/persisting projects"
  );
  assert(
    hasPermission("GUEST", "credits:topup") === false,
    "GUEST is FORBIDDEN from topping up credits"
  );
  assert(
    hasPermission("GUEST", "credits:read_own") === false,
    "GUEST is FORBIDDEN from querying private credit balance"
  );

  // Creator Permissions
  assert(
    hasPermission("CREATOR", "project:create") === true &&
    hasPermission("CREATOR", "render:trigger") === true &&
    hasPermission("CREATOR", "credits:read_own") === true &&
    hasPermission("CREATOR", "admin:access") === false,
    "CREATOR has project and render permissions, but lacks admin:access"
  );

  // Pro & Admin Permissions
  assert(
    hasPermission("PRO", "credits:topup") === true &&
    hasPermission("PRO", "render:trigger") === true,
    "PRO has full creator and top-up capabilities"
  );
  assert(
    hasPermission("ADMIN", "admin:access") === true &&
    hasPermission("ADMIN", "project:read_all") === true &&
    hasPermission("ADMIN", "admin:manage_credits") === true,
    "ADMIN has elevated supervisory and management permissions"
  );

  // 4.3 Zero Balance & Rejection for Disconnected/Guest Users
  const guestBalance = await CreditRepository.getBalance("guest_creator");
  assert(guestBalance === 0, "Guest has $0.00 balance allocation (no free tokens without account)");

  const anonBalance = await CreditRepository.getBalance("guest_user");
  assert(anonBalance === 0, "Anonymous user has $0.00 balance allocation");

  const unauthBalance = await CreditRepository.getBalance("");
  assert(unauthBalance === 0, "Missing userId returns $0.00 balance");

  // 4.4 Attempting to deduct from guest MUST fail with AUTH_REQUIRED_FOR_CREDITS
  const guestDeduct = await CreditRepository.deductCreditsAtomic("guest_creator", 1.00);
  assert(
    guestDeduct.success === false && guestDeduct.error === "AUTH_REQUIRED_FOR_CREDITS",
    "Credit deduction against guest_creator is strictly rejected with AUTH_REQUIRED_FOR_CREDITS"
  );

  const anonDeduct = await CreditRepository.deductCreditsAtomic("guest_user", 2.00);
  assert(
    anonDeduct.success === false && anonDeduct.error === "AUTH_REQUIRED_FOR_CREDITS",
    "Credit deduction against guest_user is strictly rejected with AUTH_REQUIRED_FOR_CREDITS"
  );

  // 4.5 Attempting to top up guest throws error
  let guestTopUpBlocked = false;
  try {
    await CreditRepository.addCredits("guest_creator", 10.00);
  } catch (err: any) {
    guestTopUpBlocked = err.message.includes("Cannot add credits to an unauthenticated guest account");
  }
  assert(guestTopUpBlocked, "Attempting top-up on guest account throws explicit error");

  // 4.6 IDOR Protection against Guests
  assert(
    verifyProjectOwnership(userAlice, "guest_user", "GUEST", "READ") === false,
    "GUEST cannot read Alice's private project"
  );
  assert(
    verifyProjectOwnership(userAlice, "guest_user", "GUEST", "WRITE") === false,
    "GUEST cannot modify Alice's private project"
  );
  assert(
    verifyProjectOwnership(null, "guest_user", "GUEST", "READ") === true,
    "GUEST CAN read unassigned public demo template"
  );
  assert(
    verifyProjectOwnership(null, "guest_user", "GUEST", "WRITE") === false,
    "GUEST CANNOT write or delete unassigned public demo template"
  );

  // 4.7 Upload & Intake Endpoint Role Safeguards
  assert(
    hasPermission("GUEST", "project:update_own") === false &&
    hasPermission("GUEST", "project:create") === false,
    "GUEST is FORBIDDEN from uploading project assets or running intake synthesis"
  );
  assert(
    hasPermission("CREATOR", "project:create") === true &&
    hasPermission("CREATOR", "project:update_own") === true,
    "CREATOR has permissions for project asset upload and intake synthesis"
  );

  // -------------------------------------------------------------
  // [5] Studio Photo Sequence Live Credit Gate
  // -------------------------------------------------------------
  console.log("\n[5] Testing Studio Photo Sequence Live Credit Gate...");

  const gateAffordable = evaluateStudioGenerationGate({
    photoCount: 2,
    userCredits: 5.0,
    creditsLoaded: true,
    isUploading: false,
    isGenerating: false,
  });
  assert(
    gateAffordable.estimatedCost === 3.49 &&
      gateAffordable.hasSufficientCredits === true &&
      gateAffordable.canGenerate === true,
    "2 photos ($3.49) with $5.00 balance keeps Generate World button active"
  );

  const gateExceededAfterAttach = evaluateStudioGenerationGate({
    photoCount: 3,
    userCredits: 5.0,
    creditsLoaded: true,
    isUploading: false,
    isGenerating: false,
  });
  assert(
    gateExceededAfterAttach.estimatedCost === 6.98 &&
      gateExceededAfterAttach.hasSufficientCredits === false &&
      gateExceededAfterAttach.canGenerate === false,
    "Adding 3rd photo ($6.98 > $5.00) immediately disables Generate World button"
  );

  const gateRestoredAfterRemove = evaluateStudioGenerationGate({
    photoCount: 2,
    userCredits: 5.0,
    creditsLoaded: true,
    isUploading: false,
    isGenerating: false,
  });
  assert(
    gateRestoredAfterRemove.estimatedCost === 3.49 &&
      gateRestoredAfterRemove.hasSufficientCredits === true &&
      gateRestoredAfterRemove.canGenerate === true,
    "Removing 3rd photo back to 2 photos ($3.49 <= $5.00) immediately re-enables Generate World button"
  );

  const gateZeroBalance = evaluateStudioGenerationGate({
    photoCount: 2,
    userCredits: 0.0,
    creditsLoaded: true,
    isUploading: false,
    isGenerating: false,
  });
  assert(
    gateZeroBalance.hasSufficientCredits === false && gateZeroBalance.canGenerate === false,
    "Zero balance ($0.00) disables Generate World button"
  );

  const gateBeforeCreditsLoaded = evaluateStudioGenerationGate({
    photoCount: 2,
    userCredits: 0.0,
    creditsLoaded: false,
    isUploading: false,
    isGenerating: false,
  });
  assert(
    gateBeforeCreditsLoaded.hasSufficientCredits === true &&
      gateBeforeCreditsLoaded.canGenerate === false,
    "Pending credit fetch keeps Generate World button disabled without premature warning"
  );

  // -------------------------------------------------------------
  // Test Summary
  // -------------------------------------------------------------
  console.log("\n==================================================");
  console.log(`🎯 SECURITY SUITE SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runSecuritySuite().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
