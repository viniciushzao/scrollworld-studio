/**
 * Round 8 Remediation Test Suite
 * Validates fixes for:
 * 1. Webhook concurrency & lock preconditions (CRIT-01, CRIT-03, HIGH-03, HIGH-04)
 * 2. Financial ledger & invoice renewal formulas (CRIT-02, CRIT-05, HIGH-05, HIGH-06, HIGH-07)
 * 3. Subscription lifecycle, delinquency & active check (CRIT-04, HIGH-01, HIGH-02, MED-02, MED-05)
 */

import assert from "node:assert";
import Stripe from "stripe";
import { WebhookRepository } from "@/lib/db/webhook-repository";
import { UserRepository } from "@/lib/db/user-repository";
import { CreditRepository } from "@/lib/db/repository";
import { processStripeWebhookEvent } from "@/lib/stripe/webhook-handler";
import { setStripeClient } from "@/lib/stripe/client";
import { resolveInvoiceAllowance } from "@/lib/stripe/webhook-invoice-handler";
import { calculateRefundCreditDeduction } from "@/lib/stripe/webhook-refund-handler";
import {
  buildStripeLineItems,
  getCreditPack,
  getSubscriptionPlan,
} from "@/lib/stripe/plans";

function buildMockEvent<T extends Stripe.Event["type"]>(
  id: string,
  type: T,
  object: Record<string, unknown>
): Stripe.Event {
  return {
    id,
    object: "event",
    api_version: "2026-09-30.endive",
    created: Math.floor(Date.now() / 1000),
    type,
    livemode: false,
    pending_webhooks: 0,
    request: null,
    data: { object },
  } as unknown as Stripe.Event;
}

function buildSubscriptionInvoice(params: {
  id: string;
  email: string;
  billingReason: "subscription_create" | "subscription_cycle" | "subscription_update";
  userId: string;
  creditAmount: string;
}) {
  return {
    id: params.id,
    object: "invoice",
    customer_email: params.email,
    billing_reason: params.billingReason,
    parent: {
      type: "subscription_details",
      quote_details: null,
      subscription_details: {
        subscription: "sub_no_double_303",
        metadata: { userId: params.userId, planId: "creator-pro", creditAmount: params.creditAmount },
      },
    },
    lines: { data: [{ amount: 2900, price: { recurring: { interval: "month" } } }] },
  };
}

async function runTestSuite() {
  console.log("==================================================================");
  console.log("💳 RUNNING STRIPE WEBHOOK ROUND 8 REMEDIATION TEST SUITE");
  console.log("==================================================================");

  // [1] Webhook Repository State Precondition Test (CRIT-03)
  console.log("\n[1] Testing WebhookRepository.markFailed state preconditions (CRIT-03)...");
  {
    const eventId = "evt_test_precondition_01";
    await WebhookRepository.recordEvent("stripe", eventId, "test.event", {});
    await WebhookRepository.markProcessed("stripe", eventId);

    // Attempting to mark a PROCESSED event as FAILED must not overwrite PROCESSED status
    const result = await WebhookRepository.markFailed("stripe", eventId, "Late failure simulation");
    const isProcessed = await WebhookRepository.isEventProcessed("stripe", eventId);
    assert.strictEqual(isProcessed, true, "PROCESSED status must NOT be overwritten by markFailed");
    console.log("  ✅ PASS: WebhookRepository.markFailed preserves PROCESSED status on late retry");
  }

  // [2] Concurrent Invoice Deduplication In-Flight Test (CRIT-01)
  console.log("\n[2] Testing Concurrent Invoice Deduplication (CRIT-01)...");
  {
    const invId = "in_concurrent_test_99";
    // First lock acquisition
    const lock1 = await WebhookRepository.recordEvent("stripe_invoice", invId, "invoice_dedup", { invoiceId: invId });
    assert.strictEqual(Boolean(lock1.inFlight), false, "Initial lock should not be inFlight");

    // Second concurrent worker arrives
    const lock2 = await WebhookRepository.recordEvent("stripe_invoice", invId, "invoice_dedup", { invoiceId: invId });
    assert.strictEqual(lock2.inFlight, true, "Concurrent worker must detect inFlight = true");

    // Simulate concurrent invoice.paid delivery
    const mockInvoiceEvent = buildMockEvent("evt_inv_paid_concurrent", "invoice.paid", {
      id: invId,
      object: "invoice",
      billing_reason: "subscription_cycle",
      subscription: "sub_test_concurrent",
      lines: { data: [] },
    });

    const processRes = await processStripeWebhookEvent(mockInvoiceEvent);
    assert.strictEqual(processRes.success, false, "Concurrent invoice delivery must return retryable error when in-flight");
    const lockState = await WebhookRepository.recordEvent("stripe_invoice", invId, "invoice_dedup", {});
    assert.strictEqual(lockState.event.status, "PENDING", "Shared invoice lock must stay PENDING rather than FAILED");
    console.log("  ✅ PASS: Concurrent invoice duplicate signals retry without marking shared lock as FAILED");
  }

  // [3] Invoice Payment Failure Does Not Block Payment Retry Crediting (CRIT-02)
  console.log("\n[3] Testing Failed Invoice Retry Crediting (CRIT-02)...");
  {
    const testUserId = "usr_invoice_retry_user_101";
    const invoiceId = "in_retry_pay_success_77";

    await UserRepository.upsertUser({
      id: testUserId,
      email: "retry_payer@example.com",
      name: "Retry Payer",
      role: "PRO",
    });

    const failEvent = buildMockEvent("evt_inv_fail_initial", "invoice.payment_failed", {
      id: invoiceId,
      object: "invoice",
      customer_email: "retry_payer@example.com",
      amount_due: 2900,
    });
    await processStripeWebhookEvent(failEvent);

    const successEvent = buildMockEvent("evt_inv_success_subsequent", "invoice.payment_succeeded", {
      id: invoiceId,
      object: "invoice",
      customer_email: "retry_payer@example.com",
      billing_reason: "subscription_cycle",
      subscription: "sub_active_payer",
      lines: { data: [{ amount: 2900, price: { recurring: { interval: "month" } } }] },
    });

    const successRes = await processStripeWebhookEvent(successEvent);
    assert.strictEqual(successRes.success, true, "Subsequent invoice payment succeeded must process");

    const bal = await CreditRepository.getBalance(testUserId);
    assert.ok(bal >= 35.0, `Subscriber balance must receive credits ($35.00+), got $${bal}`);
    console.log("  ✅ PASS: Failed invoice does not prevent subsequent payment retry from adding credits");
  }

  // [4] Annual Subscription Renewal Formulas (CRIT-05)
  console.log("\n[4] Testing Annual Subscription Renewal Formulas (CRIT-05)...");
  {
    // Creator Pro Yearly: $290.00 -> 420 credits
    const creatorProYearlyInvoice = {
      id: "in_pro_yearly_01",
      lines: {
        data: [
          {
            amount: 29000,
            price: { unit_amount: 29000, recurring: { interval: "year" } },
            description: "ScrollWorld Studio - Creator Pro (Cobrança Anual)",
          },
        ],
      },
    } as any;
    const proAllowance = resolveInvoiceAllowance(creatorProYearlyInvoice);
    assert.strictEqual(proAllowance, 420.0, "Creator Pro annual must grant 420.0 credits");
    console.log("  ✅ PASS: Creator Pro annual renewal correctly resolves 420.0 credits");

    // Studio Team Yearly: $790.00 -> 1200 credits
    const teamYearlyInvoice = {
      id: "in_team_yearly_01",
      subscription_details: { metadata: { planId: "studio-team" } },
      lines: {
        data: [
          {
            amount: 79000,
            price: { unit_amount: 79000, recurring: { interval: "year" } },
            description: "ScrollWorld Studio - Studio Team (Cobrança Anual)",
          },
        ],
      },
    } as any;
    const teamAllowance = resolveInvoiceAllowance(teamYearlyInvoice);
    assert.strictEqual(teamAllowance, 1200.0, "Studio Team annual must grant 1200.0 credits");
    console.log("  ✅ PASS: Studio Team annual renewal correctly resolves 1200.0 credits");
  }

  // [5] Refund Delta and Bonus Deductions (HIGH-05, HIGH-06)
  console.log("\n[5] Testing Refund Delta and Bonus Mapping (HIGH-05, HIGH-06)...");
  {
    // Starter 50 ($50 grants 60 credits): Full refund must revoke 60.0 credits, not $50.0
    const refundCredits50 = calculateRefundCreditDeduction(5000);
    assert.strictEqual(refundCredits50, 60.0, "$50 package refund must deduct 60.0 credits with bonus");

    // Starter 25 ($25 grants 27.5 credits): Full refund must revoke 27.5 credits
    const refundCredits25 = calculateRefundCreditDeduction(2500);
    assert.strictEqual(refundCredits25, 27.5, "$25 package refund must deduct 27.5 credits with bonus");

    console.log("  ✅ PASS: Refund credit calculation correctly deducts package bonuses");
  }

  // [6] Subscription Update Event Handler (CRIT-04)
  console.log("\n[6] Testing customer.subscription.updated (CRIT-04)...");
  {
    const subUserId = "usr_sub_update_user_202";
    await UserRepository.upsertUser({
      id: subUserId,
      email: "sub_update@example.com",
      role: "PRO",
      status: "ATIVO",
    } as any);

    // Event updating to past_due
    const updateEvent = buildMockEvent("evt_sub_updated_past_due", "customer.subscription.updated", {
      id: "sub_test_delinquency",
      object: "subscription",
      status: "past_due",
      metadata: { userId: subUserId },
    });

    const updateRes = await processStripeWebhookEvent(updateEvent);
    assert.strictEqual(updateRes.success, true, "customer.subscription.updated must process past_due status");
    console.log("  ✅ PASS: customer.subscription.updated processes delinquency status");
  }

  // [7] Subscription Create Double-Crediting Prevention (Wave 9.1)
  console.log("\n[7] Testing Subscription Create Double-Crediting Prevention...");
  {
    const runTag = Date.now();
    const subUserId = `usr_double_credit_guard_${runTag}`;
    const subEmail = `double_credit_guard_${runTag}@example.com`;
    await UserRepository.upsertUser({ id: subUserId, email: subEmail, role: "CREATOR", status: "ATIVO" });
    assert.strictEqual(await CreditRepository.getBalance(subUserId), 2.0, "Initial balance must start at $2.00");

    const checkoutEvent = buildMockEvent(`evt_checkout_no_double_${runTag}`, "checkout.session.completed", {
      id: `cs_no_double_${runTag}`,
      object: "checkout.session",
      mode: "subscription",
      metadata: { userId: subUserId, planId: "creator-pro", planType: "subscription", creditAmount: "35" },
    });
    assert.strictEqual((await processStripeWebhookEvent(checkoutEvent)).success, true);
    assert.strictEqual(await CreditRepository.getBalance(subUserId), 37.0, "Checkout must credit $35.00");

    const createInvEvent = buildMockEvent(
      `evt_inv_sub_create_no_double_${runTag}`,
      "invoice.payment_succeeded",
      buildSubscriptionInvoice({ id: `in_create_${runTag}`, email: subEmail, billingReason: "subscription_create", userId: subUserId, creditAmount: "35" })
    );
    assert.strictEqual((await processStripeWebhookEvent(createInvEvent)).success, true);
    assert.strictEqual(
      await CreditRepository.getBalance(subUserId),
      37.0,
      "subscription_create must skip credit grant when Checkout already credited creditAmount"
    );

    const cycleInvEvent = buildMockEvent(
      `evt_inv_sub_cycle_${runTag}`,
      "invoice.payment_succeeded",
      buildSubscriptionInvoice({ id: `in_cycle_${runTag}`, email: subEmail, billingReason: "subscription_cycle", userId: subUserId, creditAmount: "35" })
    );
    assert.strictEqual((await processStripeWebhookEvent(cycleInvEvent)).success, true);
    assert.strictEqual(
      await CreditRepository.getBalance(subUserId),
      72.0,
      "subscription_cycle renewal must credit $35.00 intact"
    );

    const updateInvEvent = buildMockEvent(
      `evt_inv_sub_update_${runTag}`,
      "invoice.paid",
      buildSubscriptionInvoice({ id: `in_update_${runTag}`, email: subEmail, billingReason: "subscription_update", userId: subUserId, creditAmount: "35" })
    );
    assert.strictEqual((await processStripeWebhookEvent(updateInvEvent)).success, true);
    assert.strictEqual(
      await CreditRepository.getBalance(subUserId),
      107.0,
      "subscription_update renewal must credit $35.00 intact"
    );
    console.log("  ✅ PASS: subscription_create skips duplicate credit while subscription_cycle/update credit renewals");
  }

  // [8] Prototype Lookup Rejection for planId: "constructor" (Wave 9.1)
  console.log("\n[8] Testing Prototype planId Lookup Rejection...");
  {
    assert.strictEqual(getSubscriptionPlan("constructor"), null, 'getSubscriptionPlan("constructor") must return null');
    assert.strictEqual(getCreditPack("constructor"), null, 'getCreditPack("constructor") must return null');
    assert.throws(
      () => buildStripeLineItems({ planId: "constructor" }),
      /não encontrado/,
      'buildStripeLineItems({ planId: "constructor" }) must throw'
    );
    console.log('  ✅ PASS: Prototype planId "constructor" strictly rejected');
  }

  // [9] Async Payment Status Guard & charge.dispute.created Error Propagation
  console.log("\n[9] Testing Async Payment Guard and Dispute Charge Lookup Propagation...");
  {
    const runTag = Date.now();
    const asyncUserId = `usr_async_pay_${runTag}`;
    await UserRepository.upsertUser({
      id: asyncUserId,
      email: `async_pay_${runTag}@example.com`,
      role: "CREATOR",
      status: "ATIVO",
    });

    const unpaidCompletedEvent = buildMockEvent(`evt_async_unpaid_${runTag}`, "checkout.session.completed", {
      id: `cs_async_${runTag}`,
      object: "checkout.session",
      mode: "subscription",
      payment_status: "unpaid",
      metadata: { userId: asyncUserId, planId: "creator-pro", planType: "subscription", creditAmount: "35" },
    });
    const unpaidRes = await processStripeWebhookEvent(unpaidCompletedEvent);
    assert.strictEqual(unpaidRes.success, true, "Unpaid checkout.session.completed should acknowledge gracefully");
    assert.strictEqual((await UserRepository.findById(asyncUserId))?.role, "CREATOR", "Unpaid session must NOT promote to PRO");
    assert.strictEqual(await CreditRepository.getBalance(asyncUserId), 2.0, "Unpaid session must NOT grant credits");

    const asyncPaidEvent = buildMockEvent(`evt_async_paid_${runTag}`, "checkout.session.async_payment_succeeded", {
      id: `cs_async_${runTag}`,
      object: "checkout.session",
      mode: "subscription",
      payment_status: "paid",
      metadata: { userId: asyncUserId, planId: "creator-pro", planType: "subscription", creditAmount: "35" },
    });
    const paidRes = await processStripeWebhookEvent(asyncPaidEvent);
    assert.strictEqual(paidRes.success, true, "checkout.session.async_payment_succeeded must succeed");
    assert.strictEqual((await UserRepository.findById(asyncUserId))?.role, "PRO", "Async payment succeeded must promote to PRO");
    assert.strictEqual(await CreditRepository.getBalance(asyncUserId), 37.0, "Async payment succeeded must credit $35.00");

    process.env.STRIPE_SECRET_KEY = "rk_test_mock_key";
    setStripeClient({
      charges: {
        retrieve: async () => {
          throw new Error("Simulated Stripe API timeout");
        },
      },
    } as unknown as Stripe);

    try {
      const disputeErrEvent = buildMockEvent(`evt_dispute_err_${runTag}`, "charge.dispute.created", {
        id: `dp_err_${runTag}`,
        object: "dispute",
        charge: `ch_err_${runTag}`,
      });
      const disputeRes = await processStripeWebhookEvent(disputeErrEvent);
      assert.strictEqual(
        disputeRes.success,
        false,
        "charge.dispute.created must fail and propagate error when stripe.charges.retrieve throws"
      );
    } finally {
      setStripeClient(null);
    }
    console.log("  ✅ PASS: Async payment status guarded and dispute API error propagated");
  }

  console.log("\n==================================================================");
  console.log("🎯 ROUND 8 REMEDIATION SUITE: ALL TESTS PASSED SUCCESSFULLY");
  console.log("==================================================================");
}

runTestSuite().catch((err) => {
  console.error("Test failure:", err);
  process.exit(1);
});
