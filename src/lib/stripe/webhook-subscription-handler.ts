/**
 * Stripe Webhook Subscription Lifecycle Handler
 * Handles customer.subscription.deleted and customer.subscription.updated with active check & delinquency sync.
 */

import Stripe from "stripe";
import { UserRepository } from "@/lib/db/user-repository";
import { CreditRepository } from "@/lib/db/repository";
import { getStripeClient } from "./client";

export interface SubscriptionHandlerResult {
  handled: boolean;
  message?: string;
}

/**
 * Resolves user from subscription metadata or Stripe customer details
 */
export async function resolveSubscriptionUser(
  subscription: Stripe.Subscription
): Promise<{ userId: string | null; customerId: string | null }> {
  const metadata = subscription.metadata || {};
  let userId = metadata.userId || null;
  const customerId =
    typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer?.id || null;

  if (!userId && customerId) {
    try {
      const stripe = getStripeClient();
      const customer = await stripe.customers.retrieve(customerId);
      if (customer && !customer.deleted) {
        userId = (customer as Stripe.Customer).metadata?.userId || null;
        if (!userId && (customer as Stripe.Customer).email) {
          const user = await UserRepository.findByEmail((customer as Stripe.Customer).email!);
          if (user) userId = user.id;
        }
      }
    } catch (e) {
      console.warn("[Stripe Webhook] Customer retrieval fallback failed:", e);
    }
  }

  // Database fallback query if Stripe customer lookup failed
  if (!userId && customerId) {
    const user = await UserRepository.findByStripeCustomerId(customerId);
    if (user) userId = user.id;
  }

  return { userId, customerId };
}

/**
 * Handles customer.subscription.deleted: checks for other active subscriptions before downgrading
 */
export async function handleSubscriptionDeleted(
  subscription: Stripe.Subscription
): Promise<SubscriptionHandlerResult> {
  const { userId, customerId } = await resolveSubscriptionUser(subscription);

  if (!userId) {
    throw new Error(
      `[Stripe Webhook] customer.subscription.deleted without resolvable userId: ${subscription.id}`
    );
  }

  const existingUser = await UserRepository.findById(userId);
  if (!existingUser) {
    throw new Error(`User ${userId} not found in database for deleted subscription ${subscription.id}`);
  }

  // Check if customer has another active subscription before demoting role (prevents race condition on upgrade)
  let hasOtherActiveSubscription = false;
  if (customerId) {
    try {
      const stripe = getStripeClient();
      if (typeof stripe.subscriptions?.list === "function") {
        const otherSubs = await stripe.subscriptions.list({
          customer: customerId,
          status: "active",
          limit: 5,
        });
        hasOtherActiveSubscription = otherSubs.data.some((s) => s.id !== subscription.id);
      }
    } catch (err: unknown) {
      console.error(`[Stripe Webhook] Failed to verify active subscriptions for customer ${customerId}:`, err);
      throw err;
    }
  }

  if (hasOtherActiveSubscription) {
    console.info(
      `[Stripe Webhook] User ${userId} retains PRO role due to another active subscription.`
    );
    return { handled: true, message: "Retained PRO role due to another active subscription" };
  }

  if (existingUser.role !== "ADMIN") {
    await UserRepository.updateRole(userId, "CREATOR");
    console.info(`[Stripe Webhook] Reverted user ${userId} role to CREATOR upon subscription cancellation.`);
  }

  return { handled: true, message: `Subscription ${subscription.id} deleted. Role updated.` };
}

/**
 * Handles customer.subscription.updated: syncs status changes, plan upgrades, delinquency, and cancellations
 */
export async function handleSubscriptionUpdated(
  subscription: Stripe.Subscription
): Promise<SubscriptionHandlerResult> {
  const { userId, customerId } = await resolveSubscriptionUser(subscription);

  if (!userId) {
    throw new Error(
      `[Stripe Webhook] customer.subscription.updated without resolvable userId: ${subscription.id}`
    );
  }

  const existingUser = await UserRepository.findById(userId);
  if (!existingUser) {
    throw new Error(`User ${userId} not found in database for updated subscription ${subscription.id}`);
  }

  const status = subscription.status;

  switch (status) {
    case "active":
    case "trialing": {
      // Ensure user has PRO role without overriding BLOQUEADO security/dispute locks
      if (existingUser.role !== "ADMIN" && existingUser.role !== "PRO") {
        await UserRepository.updateRole(userId, "PRO");
      }
      break;
    }

    case "past_due": {
      // Record delinquency warning; give user grace period to update payment method
      console.warn(`[Stripe Webhook] Subscription ${subscription.id} for user ${userId} is past_due.`);
      await CreditRepository.recordFailedTransaction(
        userId,
        `Assinatura com pagamento pendente (${subscription.id}): aguardando regularização.`,
        `past_due_${subscription.id}`
      );
      break;
    }

    case "unpaid":
    case "canceled": {
      // Subscriptions with exhausted retries demote role if no other active subscription exists
      let hasOtherActiveSubscription = false;
      if (customerId) {
        try {
          const stripe = getStripeClient();
          if (typeof stripe.subscriptions?.list === "function") {
            const otherSubs = await stripe.subscriptions.list({
              customer: customerId,
              status: "active",
              limit: 5,
            });
            hasOtherActiveSubscription = otherSubs.data.some((s) => s.id !== subscription.id);
          }
        } catch (err: unknown) {
          console.error(`[Stripe Webhook] Failed to verify active subscriptions on update for customer ${customerId}:`, err);
          throw err;
        }
      }

      if (!hasOtherActiveSubscription && existingUser.role !== "ADMIN") {
        await UserRepository.updateRole(userId, "CREATOR");
      }
      break;
    }

    default:
      break;
  }

  return { handled: true, message: `Subscription ${subscription.id} status synced to ${status}` };
}
