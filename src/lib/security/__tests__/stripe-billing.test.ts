/**
 * Automated Security & Integrity Test Suite for Stripe Billing & Credit Protection
 * Validates:
 * 1. Plan Line Items & Pricing calculations
 * 2. Cryptographic HMAC-SHA256 signature verification (stripe.webhooks.constructEvent)
 * 3. Idempotency & Replay Attack Defense (Zero Double-Spending)
 * 4. checkout.session.completed credit increment and PRO tier promotion
 * 5. customer.subscription.deleted tier downgrade (PRO -> CREATOR)
 * 6. Strict Lockdown of /api/credits (blocks arbitrary client injection, requires Stripe checkout)
 */

import Stripe from "stripe";
import { CreditRepository } from "../../db/repository";
import { UserRepository } from "../../db/user-repository";
import { WebhookRepository } from "../../db/webhook-repository";
import { buildStripeLineItems, CREDIT_PACKS, SUBSCRIPTION_PLANS } from "../../stripe/plans";
import { processStripeWebhookEvent } from "../../stripe/webhook-handler";
import { setStripeClient } from "../../stripe/client";
import { createAuthToken, verifyAuthToken, getAuthenticatedUser } from "../auth";

// Synthetic test secret for isolated offline crypto testing
const TEST_WEBHOOK_SECRET = "whsec_test_secret_scrollworld_2026_super_secure_key_123456";
const TEST_STRIPE_KEY = "mock_offline_stripe_test_key_scrollworld_1234567890";

async function runBillingSecuritySuite() {
  console.log("==================================================================");
  console.log("💳 RUNNING STRIPE BILLING & CREDIT RECHARGE INTEGRITY TEST SUITE");
  console.log("==================================================================");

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
  UserRepository.clearInMemory();
  WebhookRepository.clearInMemory();

  const stripe = new Stripe(TEST_STRIPE_KEY, {
    apiVersion: "2024-12-18.acacia" as any,
  });

  // -----------------------------------------------------------------
  // [1] Plans & Line Items Resolution
  // -----------------------------------------------------------------
  console.log("\n[1] Testing Stripe Plans & Line Items Configuration...");

  // Temporarily clear STRIPE_PRICE_* env vars to test dynamic price_data fallback deterministically
  const savedPriceEnv: Record<string, string | undefined> = {};
  for (const key of Object.keys(process.env)) {
    if (key.startsWith("STRIPE_PRICE_")) {
      savedPriceEnv[key] = process.env[key];
      delete process.env[key];
    }
  }

  const starter25Config = buildStripeLineItems({ planId: "starter-25" });
  assert(
    starter25Config.mode === "payment" &&
      starter25Config.metadata.planType === "credit_topup" &&
      starter25Config.metadata.creditAmount === "27.5",
    "Resolve Starter 25 credit pack with +10% bonus ($27.50 credits for $25.00 USD)"
  );
  assert(
    starter25Config.lineItems[0].price_data.unit_amount === 2500 &&
      starter25Config.lineItems[0].price_data.currency === "usd",
    "Starter 25 unit_amount correctly formatted in cents ($2500 cents)"
  );

  const creatorProMonthly = buildStripeLineItems({ planId: "creator-pro", interval: "month" });
  assert(
    creatorProMonthly.mode === "subscription" &&
      creatorProMonthly.metadata.planType === "subscription" &&
      creatorProMonthly.metadata.creditAmount === "35",
    "Resolve Creator Pro Monthly with subscription mode and $35.00 credit allowance"
  );
  assert(
    creatorProMonthly.lineItems[0].price_data.unit_amount === 2900 &&
      creatorProMonthly.lineItems[0].price_data.recurring.interval === "month",
    "Creator Pro Monthly formatted as recurring month at $29.00 (2900 cents)"
  );

  const creatorProYearly = buildStripeLineItems({ planId: "creator-pro", interval: "year" });
  assert(
    creatorProYearly.lineItems[0].price_data.unit_amount === 29000 &&
      creatorProYearly.lineItems[0].price_data.recurring.interval === "year",
    "Creator Pro Yearly formatted as recurring year at $290.00 (29000 cents)"
  );

  for (const [key, val] of Object.entries(savedPriceEnv)) {
    if (val !== undefined) process.env[key] = val;
  }

  let invalidPlanError = false;
  try {
    buildStripeLineItems({ planId: "non_existent_plan_xyz" });
  } catch {
    invalidPlanError = true;
  }
  assert(invalidPlanError, "Reject non-existent plan ID with descriptive error");

  // -----------------------------------------------------------------
  // [2] Cryptographic HMAC-SHA256 Signature Verification
  // -----------------------------------------------------------------
  console.log("\n[2] Testing Cryptographic Webhook HMAC-SHA256 Verification...");

  const samplePayloadObj = {
    id: "evt_test_hmac_valid_001",
    object: "event",
    api_version: "2024-12-18.acacia",
    created: Math.floor(Date.now() / 1000),
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_session_001",
        object: "checkout.session",
        mode: "payment",
        metadata: {
          userId: "usr_buyer_alice",
          planId: "starter-25",
          creditAmount: "27.50",
        },
      },
    },
  };
  const rawPayloadString = JSON.stringify(samplePayloadObj);

  // Generate authentic Stripe test header
  const validSignatureHeader = stripe.webhooks.generateTestHeaderString({
    payload: rawPayloadString,
    secret: TEST_WEBHOOK_SECRET,
  });

  // Verify valid signature
  let constructedEvent: Stripe.Event | null = null;
  try {
    constructedEvent = stripe.webhooks.constructEvent(
      rawPayloadString,
      validSignatureHeader,
      TEST_WEBHOOK_SECRET
    );
  } catch (err) {
    constructedEvent = null;
  }

  assert(
    constructedEvent !== null && constructedEvent.id === "evt_test_hmac_valid_001",
    "Stripe webhook successfully verifies authentic HMAC-SHA256 signature header"
  );

  // Verify signature verification fails on tampered payload
  const tamperedPayload = rawPayloadString.replace("usr_buyer_alice", "usr_attacker_hacker");
  let tamperedConstructed: Stripe.Event | null = null;
  try {
    tamperedConstructed = stripe.webhooks.constructEvent(
      tamperedPayload,
      validSignatureHeader,
      TEST_WEBHOOK_SECRET
    );
  } catch {
    tamperedConstructed = null;
  }
  assert(
    tamperedConstructed === null,
    "Strictly reject tampered payload with modified data (tamper-proofing)"
  );

  // Verify signature verification fails on incorrect webhook secret
  let invalidSecretConstructed: Stripe.Event | null = null;
  try {
    invalidSecretConstructed = stripe.webhooks.constructEvent(
      rawPayloadString,
      validSignatureHeader,
      "whsec_wrong_secret_key_9999999"
    );
  } catch {
    invalidSecretConstructed = null;
  }
  assert(
    invalidSecretConstructed === null,
    "Strictly reject webhook signed with invalid secret key"
  );

  // -----------------------------------------------------------------
  // [3] Idempotency & Replay Attack Defense (Zero Double-Spending)
  // -----------------------------------------------------------------
  console.log("\n[3] Testing Replay Protection & Idempotent Processing...");

  const testBuyerId = "usr_replay_test_user_777";
  await UserRepository.upsertUser({
    id: testBuyerId,
    email: "replay_buyer@scrollworld.studio",
    role: "CREATOR",
  });

  const initialBalance = await CreditRepository.getBalance(testBuyerId);
  assert(
    initialBalance === 2.00,
    `Initial buyer balance starts at default $2.00 (got $${initialBalance.toFixed(2)})`
  );

  const replayEventId = "evt_replay_attack_candidate_100";
  const singleRechargeEvent: any = {
    id: replayEventId,
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_session_replay_100",
        mode: "payment",
        metadata: {
          userId: testBuyerId,
          planId: "starter-25",
          creditAmount: "27.50",
          planType: "credit_topup",
        },
      },
    },
  };

  // First ingestion: Should succeed and credit $27.50
  const firstExecution = await processStripeWebhookEvent(singleRechargeEvent);
  assert(
    firstExecution.success && !firstExecution.alreadyProcessed,
    "First webhook execution succeeds and records event"
  );

  const balanceAfterFirst = await CreditRepository.getBalance(testBuyerId);
  assert(
    balanceAfterFirst === 29.50,
    `Balance correctly topped up to $29.50 ($2.00 + $27.50) (got $${balanceAfterFirst.toFixed(2)})`
  );

  // Second (Replay) ingestion: Must be caught as alreadyProcessed and NOT add credits
  const secondExecution = await processStripeWebhookEvent(singleRechargeEvent);
  assert(
    secondExecution.success && secondExecution.alreadyProcessed === true,
    "Replay execution is detected and flagged as alreadyProcessed"
  );

  const balanceAfterReplay = await CreditRepository.getBalance(testBuyerId);
  assert(
    balanceAfterReplay === 29.50,
    `Balance strictly preserved at $29.50 without duplicate credit double-spending (got $${balanceAfterReplay.toFixed(2)})`
  );

  // Third (Replay) ingestion
  const thirdExecution = await processStripeWebhookEvent(singleRechargeEvent);
  const balanceAfterThird = await CreditRepository.getBalance(testBuyerId);
  assert(
    thirdExecution.alreadyProcessed === true && balanceAfterThird === 29.50,
    "Subsequent replay attempts continuously guarded with zero balance drift"
  );

  // -----------------------------------------------------------------
  // [4] Subscription Promotion & Cancellation Downgrade
  // -----------------------------------------------------------------
  console.log("\n[4] Testing Subscription Upgrade (CREATOR -> PRO) & Cancellation Downgrade...");

  const subscriberId = "usr_subscriber_bob_888";
  await UserRepository.upsertUser({
    id: subscriberId,
    email: "bob@scrollworld.studio",
    role: "CREATOR",
  });

  const userBeforeSub = await UserRepository.findById(subscriberId);
  assert(
    userBeforeSub?.role === "CREATOR",
    "Bob begins with standard CREATOR role"
  );

  // Event: checkout.session.completed for Creator Pro subscription
  const subCompletedEvent: any = {
    id: "evt_sub_checkout_completed_200",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_sub_session_200",
        mode: "subscription",
        metadata: {
          userId: subscriberId,
          planId: "creator-pro",
          creditAmount: "35.00",
          planType: "subscription",
        },
      },
    },
  };

  await processStripeWebhookEvent(subCompletedEvent);

  const userAfterSub = await UserRepository.findById(subscriberId);
  assert(
    userAfterSub?.role === "PRO",
    "Bob is upgraded to PRO role upon checkout.session.completed subscription event"
  );

  const bobBalance = await CreditRepository.getBalance(subscriberId);
  assert(
    bobBalance === 37.00,
    `Bob received monthly subscription credits allowance ($2.00 + $35.00 = $37.00) (got $${bobBalance.toFixed(2)})`
  );

  // Event: customer.subscription.deleted (User cancelled or payment lapsed)
  const subDeletedEvent: any = {
    id: "evt_sub_deleted_300",
    type: "customer.subscription.deleted",
    data: {
      object: {
        id: "sub_bob_active_300",
        metadata: {
          userId: subscriberId,
        },
      },
    },
  };

  await processStripeWebhookEvent(subDeletedEvent);

  const userAfterCancel = await UserRepository.findById(subscriberId);
  assert(
    userAfterCancel?.role === "CREATOR",
    "Bob is downgraded back to CREATOR role upon customer.subscription.deleted event"
  );

  // -----------------------------------------------------------------
  // [5] Strict Lockdown of /api/credits Route Handler
  // -----------------------------------------------------------------
  console.log("\n[5] Testing Strict Lockdown of /api/credits (Vulnerability Elimination)...");

  // Dynamically import the route handler to test its security guardrails directly
  const creditsRoute = await import("../../../app/api/credits/route");

  // Scenario A: Unauthenticated client request
  const unauthHeaders = new Headers();
  const unauthReq = new Request("http://localhost:3000/api/credits", {
    method: "POST",
    headers: unauthHeaders,
    body: JSON.stringify({ amount: 50.0 }),
  });
  const unauthRes = await creditsRoute.POST(unauthReq as any);
  assert(
    unauthRes.status === 401,
    "Unauthenticated request to POST /api/credits is rejected with HTTP 401"
  );

  // Scenario B: Regular Creator attempts client-side credit top-up without Stripe checkout
  const creatorHeaders = new Headers({
    "x-user-id": "usr_regular_creator",
    "x-user-role": "CREATOR",
    "x-user-email": "creator@scrollworld.studio",
  });
  const creatorReq = new Request("http://localhost:3000/api/credits", {
    method: "POST",
    headers: creatorHeaders,
    body: JSON.stringify({ amount: 1000.0, description: "Free credits exploit attempt" }),
  });
  const creatorRes = await creditsRoute.POST(creatorReq as any);
  const creatorBody = await creatorRes.json();

  assert(
    creatorRes.status === 403,
    "Regular authenticated user is STRICTLY FORBIDDEN from direct top-ups (HTTP 403)"
  );
  assert(
    creatorBody.code === "USE_STRIPE_CHECKOUT" && creatorBody.checkoutEndpoint === "/api/billing/checkout",
    "Response guides client to /api/billing/checkout and blocks unverified balance addition"
  );

  // Scenario C: Internal system operation with verified secret (e.g., admin seed / reconciliation)
  process.env.INTERNAL_API_SECRET = "super_secret_internal_system_token_xyz";
  const internalHeaders = new Headers({
    "x-user-id": "usr_system_daemon",
    "x-user-role": "CREATOR",
    "x-internal-secret": "super_secret_internal_system_token_xyz",
  });
  const internalReq = new Request("http://localhost:3000/api/credits", {
    method: "POST",
    headers: internalHeaders,
    body: JSON.stringify({ userId: testBuyerId, amount: 10.0, description: "System reconcile" }),
  });
  const internalRes = await creditsRoute.POST(internalReq as any);
  assert(
    internalRes.status === 200,
    "Internal system request with valid x-internal-secret is authorized"
  );

  // Scenario C2: Internal system operation with verified secret and NO user headers at all
  const pureInternalHeaders = new Headers({
    "x-internal-secret": "super_secret_internal_system_token_xyz",
  });
  const pureInternalReq = new Request("http://localhost:3000/api/credits", {
    method: "POST",
    headers: pureInternalHeaders,
    body: JSON.stringify({ userId: testBuyerId, amount: 15.0, description: "Pure daemon system sync" }),
  });
  const pureInternalRes = await creditsRoute.POST(pureInternalReq as any);
  assert(
    pureInternalRes.status === 200,
    "Pure internal system call without user cookies/headers is authorized via x-internal-secret"
  );

  // Scenario D: Admin role with admin:manage_credits permission
  const adminHeaders = new Headers({
    "x-user-id": "usr_admin_root",
    "x-user-role": "ADMIN",
    "x-user-email": "admin@scrollworld.studio",
  });
  const adminReq = new Request("http://localhost:3000/api/credits", {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({ userId: testBuyerId, amount: 5.0, description: "Admin customer goodwill grant" }),
  });
  const adminRes = await creditsRoute.POST(adminReq as any);
  assert(
    adminRes.status === 200,
    "Administrator with admin:manage_credits is authorized for manual customer credits grant"
  );

  // -----------------------------------------------------------------
  // [6] Testing Open Redirect Defense & Subscription Data in /api/billing/checkout
  // -----------------------------------------------------------------
  console.log("\n[6] Testing /api/billing/checkout Security & Metadata Binding...");

  const checkoutRoute = await import("../../../app/api/billing/checkout/route");
  let capturedSessionParams: any = null;
  const mockStripeClient = {
    checkout: {
      sessions: {
        create: async (params: any) => {
          capturedSessionParams = params;
          return {
            id: "cs_test_mock_session_123",
            url: "https://checkout.stripe.com/c/pay/cs_test_mock_session_123",
            mode: params.mode,
          };
        },
      },
    },
  } as any;
  setStripeClient(mockStripeClient);
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;

  // Test 6.1: Open Redirect Neutralization on successUrl and cancelUrl
  const checkoutBuyerHeaders = new Headers({
    "x-user-id": "usr_buyer_alice",
    "x-user-role": "CREATOR",
    "x-user-email": "alice@scrollworld.studio",
  });
  const maliciousRedirectReq = new Request("http://localhost:3000/api/billing/checkout", {
    method: "POST",
    headers: checkoutBuyerHeaders,
    body: JSON.stringify({
      planId: "starter-25",
      successUrl: "https://evil.phishing.attacker.com/steal-creds",
      cancelUrl: "javascript:alert(document.cookie)",
    }),
  });
  const maliciousRedirectRes = await checkoutRoute.POST(maliciousRedirectReq as any);
  assert(
    maliciousRedirectRes.status === 200,
    "Checkout creation succeeds while sanitizing malicious redirect parameters"
  );
  assert(
    !capturedSessionParams.success_url.includes("evil.phishing.attacker.com") &&
      capturedSessionParams.success_url.includes("/studio?payment=success"),
    "Malicious external successUrl is safely neutralized to app base URL fallback"
  );
  assert(
    !capturedSessionParams.cancel_url.includes("javascript:") &&
      capturedSessionParams.cancel_url.includes("/#pricing"),
    "Malicious javascript: cancelUrl scheme is safely neutralized to app base URL fallback"
  );

  // Test 6.2: Subscription Data Metadata Attachment for Recurring Plans
  const subCheckoutReq = new Request("http://localhost:3000/api/billing/checkout", {
    method: "POST",
    headers: checkoutBuyerHeaders,
    body: JSON.stringify({
      planId: "creator-pro",
      interval: "month",
    }),
  });
  const subCheckoutRes = await checkoutRoute.POST(subCheckoutReq as any);
  assert(
    subCheckoutRes.status === 200,
    "Creator Pro checkout session initiates successfully"
  );
  assert(
    capturedSessionParams.mode === "subscription" &&
      capturedSessionParams.subscription_data?.metadata?.userId === "usr_buyer_alice",
    "subscription_data.metadata strictly populates userId for downstream subscription cancellation tracking"
  );

  // -----------------------------------------------------------------
  // [7] Testing Invoice Webhook Events (Payment Failure & Recurring Renewal)
  // -----------------------------------------------------------------
  console.log("\n[7] Testing Invoice Webhook Events (Failure Logging & Monthly Refills)...");

  // Test 7.1: invoice.payment_failed records failed transaction
  const invoiceFailEventId = "evt_invoice_failed_999";
  const invoiceFailedEvent: any = {
    id: invoiceFailEventId,
    type: "invoice.payment_failed",
    data: {
      object: {
        id: "in_fail_12345",
        customer: "cus_failed_user_999",
        customer_email: "replay_buyer@scrollworld.studio",
        amount_due: 2900,
      },
    },
  };
  const failResult = await processStripeWebhookEvent(invoiceFailedEvent);
  assert(
    failResult.success === true,
    "invoice.payment_failed processes successfully and records failure log"
  );

  // Test 7.2: invoice.payment_succeeded on recurring monthly renewal (subscription_cycle)
  const balanceBeforeRenewal = await CreditRepository.getBalance(testBuyerId);
  const invoiceRenewalEventId = "evt_invoice_renewal_888";
  const invoiceRenewalEvent: any = {
    id: invoiceRenewalEventId,
    type: "invoice.payment_succeeded",
    data: {
      object: {
        id: "in_renewal_54321",
        customer: "cus_renewal_user_888",
        customer_email: "replay_buyer@scrollworld.studio",
        billing_reason: "subscription_cycle",
        subscription: "sub_mock_active_123",
        lines: {
          data: [
            {
              description: "ScrollWorld Studio - Creator Pro (Monthly)",
              price: { id: "price_creator_pro_monthly" },
            },
          ],
        },
      },
    },
  };
  const renewalResult = await processStripeWebhookEvent(invoiceRenewalEvent);
  assert(
    renewalResult.success === true,
    "invoice.payment_succeeded on subscription_cycle executes successfully"
  );
  const balanceAfterRenewal = await CreditRepository.getBalance(testBuyerId);
  assert(
    balanceAfterRenewal === balanceBeforeRenewal + 35.0,
    `Monthly renewal credits correctly added to subscriber balance ($${balanceBeforeRenewal.toFixed(2)} + $35.00 = $${balanceAfterRenewal.toFixed(2)})`
  );

  // -----------------------------------------------------------------
  // [8] Testing Customer Fallback on Subscription Deletion
  // -----------------------------------------------------------------
  console.log("\n[8] Testing Customer Fallback on Subscription Deletion...");

  const fallbackSubUser = "usr_fallback_sub_user_555";
  await UserRepository.upsertUser({
    id: fallbackSubUser,
    email: "fallback_sub@scrollworld.studio",
    role: "PRO",
  });

  // Mock Stripe customer retrieval fallback
  const mockStripeWithCustomer = {
    customers: {
      retrieve: async (customerId: string) => ({
        id: customerId,
        email: "fallback_sub@scrollworld.studio",
        metadata: { userId: fallbackSubUser },
      }),
    },
  } as any;
  setStripeClient(mockStripeWithCustomer);

  const subDeletedNoMetadataEvent: any = {
    id: "evt_sub_deleted_fallback_444",
    type: "customer.subscription.deleted",
    data: {
      object: {
        id: "sub_fallback_444",
        customer: "cus_fallback_customer_555",
        metadata: {}, // Empty metadata: triggers customer fallback lookup
      },
    },
  };

  await processStripeWebhookEvent(subDeletedNoMetadataEvent);
  const userAfterFallbackDowngrade = await UserRepository.findById(fallbackSubUser);
  assert(
    userAfterFallbackDowngrade?.role === "CREATOR",
    "Customer fallback successfully downgrades subscriber to CREATOR when metadata was omitted"
  );

  // -----------------------------------------------------------------
  // SUMMARY
  // -----------------------------------------------------------------
  console.log("\n==================================================================");
  console.log(`🎯 STRIPE BILLING & SECURITY SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runBillingSecuritySuite().catch((err) => {
  console.error("Fatal error running billing test suite:", err);
  process.exit(1);
});
