/**
 * Stripe Webhook Checkout Session Handler
 * Handles checkout.session.completed with safe customer ID parsing and transactional rollback.
 */

import Stripe from "stripe";
import { CreditRepository } from "@/lib/db/repository";
import { UserRepository } from "@/lib/db/user-repository";
import { getStripeClient, isStripeConfigured } from "./client";
import { getSubscriptionPlan } from "./plans";

export interface CheckoutHandlerResult {
  handled: boolean;
  message?: string;
}

/**
 * Handles checkout.session.completed
 */
export async function handleCheckoutSessionCompleted(
  session: Stripe.Checkout.Session
): Promise<CheckoutHandlerResult> {
  const metadata = session.metadata || {};
  const userId = metadata.userId || session.client_reference_id || undefined;

  if (!userId) {
    throw new Error(
      `[Stripe Webhook] checkout.session.completed missing both metadata.userId and client_reference_id for session ${session.id}`
    );
  }

  const planId = metadata.planId;
  const planType = metadata.planType;
  const creditAmount = parseFloat(metadata.creditAmount || "0");

  if (session.customer) {
    // Safe customer ID extraction avoiding [object Object] evaluation
    const customerId =
      typeof session.customer === "string"
        ? session.customer
        : typeof session.customer === "object" && session.customer !== null && "id" in session.customer
        ? (session.customer as Stripe.Customer).id
        : undefined;

    if (customerId) {
      await UserRepository.updateStripeCustomerId(userId, customerId);
    }
  }

  if (
    session.payment_status &&
    session.payment_status !== "paid" &&
    session.payment_status !== "no_payment_required"
  ) {
    console.info(
      `[Stripe Webhook] Checkout session ${session.id} awaiting async payment confirmation (payment_status=${session.payment_status}).`
    );
    return {
      handled: true,
      message: `Checkout session ${session.id} awaiting payment confirmation (${session.payment_status})`,
    };
  }

  const subscriptionId =
    typeof session.subscription === "string"
      ? session.subscription
      : session.subscription && typeof session.subscription === "object" && "id" in session.subscription
      ? session.subscription.id
      : undefined;

  let promotedToPro = false;
  try {
    if (planType === "subscription" || (planId && getSubscriptionPlan(planId))) {
      let subscriptionIsInactive = false;
      if (subscriptionId && isStripeConfigured()) {
        try {
          const stripe = getStripeClient();
          if (typeof stripe.subscriptions?.retrieve === "function") {
            const sub = await stripe.subscriptions.retrieve(subscriptionId);
            if (sub.status === "canceled" || sub.status === "unpaid") {
              subscriptionIsInactive = true;
            }
          }
        } catch (err: unknown) {
          console.warn(
            `[Stripe Webhook] Could not verify subscription ${subscriptionId} state before promotion:`,
            err
          );
        }
      }

      if (!subscriptionIsInactive) {
        const existingUser = await UserRepository.findById(userId);
        if (existingUser?.role !== "ADMIN" && existingUser?.role !== "PRO") {
          await UserRepository.updateRole(userId, "PRO");
          promotedToPro = true;
        }
      }
    }

    if (!isNaN(creditAmount) && creditAmount > 0) {
      const description =
        planType === "subscription"
          ? `Plano ${planId || "PRO"} - Créditos inclusos`
          : `Recarga Stripe Checkout (${planId || "Créditos"})`;
      const creditReferenceId =
        subscriptionId && (planType === "subscription" || (planId && getSubscriptionPlan(planId)))
          ? `sub_init_${subscriptionId}`
          : session.id;

      await CreditRepository.addCredits(userId, creditAmount, description, creditReferenceId);
    }
  } catch (flowError) {
    if (promotedToPro) {
      await UserRepository.updateRole(userId, "CREATOR").catch(() => {});
    }
    throw flowError;
  }

  return { handled: true, message: `Checkout session ${session.id} completed for user ${userId}` };
}
