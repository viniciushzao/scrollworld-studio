/**
 * Stripe Webhook Refund & Dispute Handler
 * Handles charge.refunded, charge.dispute.created, and charge.dispute.closed with bonus mapping and delta tracking.
 */

import Stripe from "stripe";
import { CreditRepository } from "@/lib/db/repository";
import { UserRepository } from "@/lib/db/user-repository";
import { getStripeClient } from "./client";

export interface RefundHandlerResult {
  handled: boolean;
  message?: string;
}

/**
 * Maps refunded cash amount back to package credits including bonus tiers
 */
export function calculateRefundCreditDeduction(amountRefundedCents: number): number {
  if (amountRefundedCents <= 0) return 0;

  // Starter 50: $50 for 60 credits (20% bonus) -> 1.2 credits per dollar
  if (amountRefundedCents >= 5000) {
    const packs = amountRefundedCents / 5000;
    return CreditRepository.roundCents(packs * 60.0);
  }

  // Starter 25: $25 for 27.5 credits (10% bonus) -> 1.1 credits per dollar
  if (amountRefundedCents >= 2500) {
    const packs = amountRefundedCents / 2500;
    return CreditRepository.roundCents(packs * 27.5);
  }

  // Starter 10 / custom: $1 per credit
  return CreditRepository.roundCents(amountRefundedCents / 100.0);
}

/**
 * Handles charge.refunded with delta calculation, bonus deductions, and ledger integrity
 */
export async function handleChargeRefunded(charge: Stripe.Charge): Promise<RefundHandlerResult> {
  const customerId = typeof charge.customer === "string" ? charge.customer : charge.customer?.id;
  let targetUser = customerId ? await UserRepository.findByStripeCustomerId(customerId) : null;
  if (!targetUser && charge.billing_details?.email) {
    targetUser = await UserRepository.findByEmail(charge.billing_details.email);
  }

  if (!targetUser) {
    throw new Error(`[Stripe Webhook] charge.refunded: User not found for charge ${charge.id}`);
  }

  // Extract latest individual refund to process exact delta rather than cumulative amount
  let latestRefund = charge.refunds?.data?.[0];
  if (!latestRefund?.id && charge.id) {
    try {
      const stripe = getStripeClient();
      if (typeof stripe.refunds?.list === "function") {
        const refunds = await stripe.refunds.list({ charge: charge.id, limit: 1 });
        latestRefund = refunds.data?.[0];
      }
    } catch (err: unknown) {
      console.warn(`[Stripe Webhook] Failed to list refunds for charge ${charge.id}:`, err);
    }
  }
  const refundId = latestRefund?.id || `cum_${charge.amount_refunded ?? charge.amount}`;
  const refundAmountCents = latestRefund?.amount ?? charge.amount_refunded ?? charge.amount;

  const creditDeductionAmount = calculateRefundCreditDeduction(refundAmountCents);
  const refundReference = `refund_${charge.id}_${refundId}`;

  const currentBal = await CreditRepository.getBalance(targetUser.id);
  const deduction = await CreditRepository.deductCreditsAtomic(
    targetUser.id,
    creditDeductionAmount,
    `Estorno de recarga Stripe (${charge.id})`,
    refundReference
  );

  // If user balance was insufficient to cover the refund, record deficit and block account
  if (!deduction.success) {
    await CreditRepository.recordFailedTransaction(
      targetUser.id,
      `Estorno Stripe (${charge.id}) - Saldo insuficiente ($${currentBal.toFixed(2)} < $${creditDeductionAmount.toFixed(2)})`,
      `refund_deficit_${charge.id}_${refundId}`
    );
    await UserRepository.updateVerificationStatus(targetUser.id, "BLOQUEADO");
    console.warn(
      `[Stripe Webhook] Account ${targetUser.id} blocked: insufficient balance for refund on charge ${charge.id}`
    );
  }

  // If refunded charge was associated with a subscription, downgrade role
  const chargeWithInvoice = charge as Stripe.Charge & { invoice?: string | { id: string } | null };
  const invoiceId = typeof chargeWithInvoice.invoice === "string" ? chargeWithInvoice.invoice : chargeWithInvoice.invoice?.id;
  if (invoiceId && charge.refunded) {
    const existingUser = await UserRepository.findById(targetUser.id);
    if (existingUser && existingUser.role !== "ADMIN") {
      await UserRepository.updateRole(targetUser.id, "CREATOR");
      console.info(`[Stripe Webhook] Revoked PRO role for user ${targetUser.id} following subscription charge refund.`);
    }
  }

  return { handled: true, message: `Refund processed for charge ${charge.id}` };
}

/**
 * Handles charge.dispute.created by blocking user account
 */
export async function handleChargeDisputeCreated(dispute: Stripe.Dispute): Promise<RefundHandlerResult> {
  const chargeId = typeof dispute.charge === "string" ? dispute.charge : dispute.charge?.id;
  let customerId: string | undefined;

  if (chargeId) {
    try {
      const stripe = getStripeClient();
      const charge = await stripe.charges.retrieve(chargeId);
      customerId = typeof charge.customer === "string" ? charge.customer : charge.customer?.id;
    } catch (err: unknown) {
      console.error(`[Stripe Webhook] Failed to retrieve charge ${chargeId} for dispute ${dispute.id}:`, err);
      throw err;
    }
  }

  const targetUser = customerId ? await UserRepository.findByStripeCustomerId(customerId) : null;
  if (targetUser) {
    await UserRepository.updateVerificationStatus(targetUser.id, "BLOQUEADO");
    await CreditRepository.recordFailedTransaction(
      targetUser.id,
      `Conta bloqueada por abertura de disputa Stripe (${dispute.id}).`,
      dispute.id
    );
  }

  return { handled: true, message: `Dispute created. Account status updated for user.` };
}

/**
 * Handles charge.dispute.closed by restoring user account if dispute was won
 */
export async function handleChargeDisputeClosed(dispute: Stripe.Dispute): Promise<RefundHandlerResult> {
  if (dispute.status === "won") {
    const chargeId = typeof dispute.charge === "string" ? dispute.charge : dispute.charge?.id;
    let customerId: string | undefined;
    if (chargeId) {
      try {
        const stripe = getStripeClient();
        const charge = await stripe.charges.retrieve(chargeId);
        customerId = typeof charge.customer === "string" ? charge.customer : charge.customer?.id;
      } catch (err: unknown) {
        console.error(`[Stripe Webhook] Failed to retrieve charge ${chargeId} for closed dispute ${dispute.id}:`, err);
        throw err;
      }
    }
    const targetUser = customerId ? await UserRepository.findByStripeCustomerId(customerId) : null;
    if (targetUser && targetUser.status === "BLOQUEADO") {
      await UserRepository.updateVerificationStatus(targetUser.id, "ATIVO");
    }
  }

  return { handled: true, message: `Dispute closed status handled.` };
}
