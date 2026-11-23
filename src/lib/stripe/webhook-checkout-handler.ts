/**
 * Stripe Webhook Checkout Session Handler
 * Handles checkout.session.completed with safe customer ID parsing and transactional rollback.
 */

import Stripe from "stripe";
import { CreditRepository } from "@/lib/db/repository";
import { UserRepository } from "@/lib/db/user-repository";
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

  let promotedToPro = false;
  try {
    if (session.customer) {
      // Safe customer ID extraction avoiding [object Object] evaluation
      const customerId =
        typeof session.customer === "string"
          ? session.customer
          : typeof session.customer === "object" && session.customer !== null && "id" in session.customer
          ? (session.customer as Stripe.Customer).id
          : undefined;

      if (customerId) {
        if (typeof (UserRepository as any).updateStripeCustomerId === "function") {
          await (UserRepository as any).updateStripeCustomerId(userId, customerId);
        } else {
          await UserRepository.upsertUser({ id: userId } as any);
          const user = await UserRepository.findById(userId);
          if (user) {
            (user as any).stripeCustomerId = customerId;
          }
        }
      }
    }

    if (planType === "subscription" || (planId && getSubscriptionPlan(planId))) {
      const existingUser = await UserRepository.findById(userId);
      if (existingUser?.role !== "ADMIN" && existingUser?.role !== "PRO") {
        await UserRepository.updateRole(userId, "PRO");
        promotedToPro = true;
      }
    }

    if (!isNaN(creditAmount) && creditAmount > 0) {
      const description =
        planType === "subscription"
          ? `Plano ${planId || "PRO"} - Créditos inclusos`
          : `Recarga Stripe Checkout (${planId || "Créditos"})`;

      await CreditRepository.addCredits(userId, creditAmount, description, session.id);
    }
  } catch (flowError) {
    if (promotedToPro) {
      await UserRepository.updateRole(userId, "CREATOR").catch(() => {});
    }
    throw flowError;
  }

  return { handled: true, message: `Checkout session ${session.id} completed for user ${userId}` };
}
