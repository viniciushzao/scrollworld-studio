/**
 * Stripe Webhook Invoice Handler
 * Processes invoice.payment_succeeded, invoice.paid, and invoice.payment_failed with strict idempotency.
 */

import Stripe from "stripe";
import { CreditRepository } from "@/lib/db/repository";
import { UserRepository } from "@/lib/db/user-repository";
import { WebhookRepository } from "@/lib/db/webhook-repository";
import { getStripeClient } from "./client";

export interface InvoiceHandlerResult {
  handled: boolean;
  inFlight?: boolean;
  alreadyProcessed?: boolean;
  message?: string;
  error?: string;
}

interface LegacyInvoicePrice {
  id?: string;
  unit_amount?: number | null;
  recurring?: { interval?: string | null } | null;
}

interface LegacyInvoiceLineItem {
  amount?: number;
  description?: string | null;
  price?: LegacyInvoicePrice | null;
  plan?: { id?: string; interval?: string | null } | null;
}

interface LegacyInvoiceFields {
  subscription?: string | { id: string } | null;
  subscription_details?: {
    metadata?: Stripe.Metadata | null;
  } | null;
}

function extractSubscriptionId(invoice: Stripe.Invoice): string | null {
  const parentSub = invoice.parent?.subscription_details?.subscription;
  if (typeof parentSub === "string" && parentSub.length > 0) {
    return parentSub;
  }
  if (parentSub && typeof parentSub === "object" && "id" in parentSub && parentSub.id) {
    return parentSub.id;
  }

  const legacySub = (invoice as Stripe.Invoice & LegacyInvoiceFields).subscription;
  if (typeof legacySub === "string" && legacySub.length > 0) {
    return legacySub;
  }
  if (legacySub && typeof legacySub === "object" && "id" in legacySub && legacySub.id) {
    return legacySub.id;
  }

  return null;
}

function extractInlineSubscriptionMetadata(invoice: Stripe.Invoice): Stripe.Metadata {
  const legacyMeta =
    (invoice as Stripe.Invoice & LegacyInvoiceFields).subscription_details?.metadata || {};
  const parentMeta = invoice.parent?.subscription_details?.metadata || {};
  return {
    ...legacyMeta,
    ...parentMeta,
  };
}

/**
 * Resolves credit allowance based on subscription tier and billing interval (monthly vs yearly)
 */
export function resolveInvoiceAllowance(invoice: Stripe.Invoice): number {
  const subMeta = extractInlineSubscriptionMetadata(invoice);
  const subPlanId = subMeta.planId;
  const lines = invoice.lines?.data || [];
  const invoiceCurrency = (invoice.currency || "usd").toLowerCase();
  const isUsdInvoice = invoiceCurrency === "usd";

  let isYearly = subMeta.billingInterval === "year";
  let isStudioTeam = subPlanId === "studio-team";

  const teamPriceIds = [
    process.env.STRIPE_PRICE_TEAM_MONTHLY,
    process.env.STRIPE_PRICE_TEAM_YEARLY,
  ].filter(Boolean);

  const proYearlyPriceId = process.env.STRIPE_PRICE_PRO_YEARLY;

  for (const rawItem of lines) {
    const item = rawItem as Stripe.InvoiceLineItem & LegacyInvoiceLineItem;
    const priceId = item.price?.id || item.plan?.id || "";
    const unitAmount = item.price?.unit_amount ?? item.amount ?? 0;
    const interval = item.price?.recurring?.interval || item.plan?.interval || "";
    const desc = (item.description || "").toLowerCase();

    if (
      interval === "year" ||
      (isUsdInvoice && unitAmount >= 25000) ||
      desc.includes("anual") ||
      desc.includes("yearly")
    ) {
      isYearly = true;
    }

    if (
      (priceId && teamPriceIds.includes(priceId)) ||
      (isUsdInvoice && (unitAmount >= 70000 || (unitAmount >= 7900 && !isYearly))) ||
      desc.includes("studio team") ||
      desc.includes("team")
    ) {
      isStudioTeam = true;
    }

    if (priceId && priceId === proYearlyPriceId) {
      isYearly = true;
      isStudioTeam = false;
    }
  }

  if (isStudioTeam) {
    return isYearly ? 1200.0 : 100.0;
  }

  // Default Creator Pro
  return isYearly ? 420.0 : 35.0;
}

/**
 * Handles invoice.payment_failed with failure logging and delinquency tracking
 */
export async function handleInvoicePaymentFailed(
  invoice: Stripe.Invoice
): Promise<InvoiceHandlerResult> {
  const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
  const customerEmail = invoice.customer_email;

  let targetUser = customerId ? await UserRepository.findByStripeCustomerId(customerId) : null;
  if (!targetUser && customerEmail) {
    targetUser = await UserRepository.findByEmail(customerEmail);
  }

  const subId = extractSubscriptionId(invoice);
  if (!targetUser && subId) {
    try {
      const stripe = getStripeClient();
      const sub = await stripe.subscriptions.retrieve(subId);
      if (sub?.metadata?.userId) {
        targetUser = await UserRepository.findById(sub.metadata.userId);
      }
    } catch (err: unknown) {
      console.error(`[Stripe Webhook] Failed to retrieve subscription ${subId} on payment failure:`, err);
    }
  }

  if (!targetUser) {
    throw new Error(
      `[Stripe Webhook] Target user not found for invoice.payment_failed ${invoice.id}. Retrying.`
    );
  }

  // Safe reference ID preventing duplicate lock collision on payment retries
  await CreditRepository.recordFailedTransaction(
    targetUser.id,
    `Falha no pagamento de cobrança Stripe (${invoice.id}): fatura não liquidada.`,
    `failed_invoice_${invoice.id}`
  );

  console.warn(
    `[Stripe Webhook] invoice.payment_failed: user=${targetUser.id}, customer=${customerId}, invoiceId=${invoice.id}, amount_due=${invoice.amount_due}`
  );

  return {
    handled: true,
    message: `Payment failure recorded for user ${targetUser.id} on invoice ${invoice.id}`,
  };
}

/**
 * Handles invoice.payment_succeeded and invoice.paid with concurrency lock and annual tier support
 */
export async function handleInvoicePaidOrSucceeded(
  invoice: Stripe.Invoice,
  _eventType: string
): Promise<InvoiceHandlerResult> {
  // Deduplicate invoice processing atomically across distributed instances
  if (invoice?.id) {
    const invRecord = await WebhookRepository.recordEvent(
      "stripe_invoice",
      invoice.id,
      "invoice_dedup",
      { invoiceId: invoice.id }
    );

    if (invRecord.alreadyProcessed) {
      console.info(`[Stripe Webhook] Invoice ${invoice.id} already processed. Skipping duplicate.`);
      return { handled: true, alreadyProcessed: true };
    }

    if (invRecord.inFlight) {
      console.info(`[Stripe Webhook] Invoice ${invoice.id} is already in-flight by a concurrent worker. Skipping gracefully.`);
      return { handled: true, inFlight: true };
    }
  }

  const validBillingReasons = ["subscription_cycle", "subscription_update", "subscription_create"];
  const subId = extractSubscriptionId(invoice);
  const isSubscriptionInvoice =
    validBillingReasons.includes(invoice.billing_reason || "") && Boolean(subId);

  if (isSubscriptionInvoice && subId) {
    let subMetadata = extractInlineSubscriptionMetadata(invoice);
    let retrievedSubscription: Stripe.Subscription | null = null;

    if (!subMetadata.creditAmount) {
      try {
        const stripe = getStripeClient();
        retrievedSubscription = await stripe.subscriptions.retrieve(subId);
        if (retrievedSubscription?.metadata) {
          subMetadata = {
            ...subMetadata,
            ...retrievedSubscription.metadata,
          };
        }
      } catch (err: unknown) {
        console.error(`[Stripe Webhook] Failed to retrieve subscription ${subId} for invoice ${invoice.id}:`, err);
        if (invoice.billing_reason === "subscription_create") {
          throw err;
        }
      }
    }

    // Skip initial credit grant on subscription_create only when Checkout already paid and credited it
    const checkoutCreditAmount = Number.parseFloat(subMetadata.creditAmount || "0");
    if (
      invoice.billing_reason === "subscription_create" &&
      Number.isFinite(checkoutCreditAmount) &&
      checkoutCreditAmount > 0
    ) {
      let checkoutAlreadyPaid = true;
      try {
        const stripe = getStripeClient();
        if (typeof stripe.checkout?.sessions?.list === "function") {
          const sessions = await stripe.checkout.sessions.list({ subscription: subId, limit: 1 });
          const matchedSession = sessions.data?.[0];
          if (
            matchedSession &&
            matchedSession.payment_status &&
            matchedSession.payment_status !== "paid" &&
            matchedSession.payment_status !== "no_payment_required"
          ) {
            checkoutAlreadyPaid = false;
          }
        }
      } catch (err: unknown) {
        console.warn(`[Stripe Webhook] Could not inspect Checkout session for subscription ${subId}:`, err);
      }

      if (checkoutAlreadyPaid) {
        console.info(
          `[Stripe Webhook] Skipping credit grant for subscription_create invoice ${invoice.id}; Checkout already credited ${checkoutCreditAmount}.`
        );
        if (invoice?.id) {
          await WebhookRepository.markProcessed("stripe_invoice", invoice.id);
        }
        return {
          handled: true,
          message: `Skipped duplicate credit grant on subscription_create invoice ${invoice.id}`,
        };
      }
    }

    const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
    let targetUser = customerId ? await UserRepository.findByStripeCustomerId(customerId) : null;

    if (!targetUser && invoice.customer_email) {
      targetUser = await UserRepository.findByEmail(invoice.customer_email);
    }

    if (!targetUser && subMetadata.userId) {
      targetUser = await UserRepository.findById(subMetadata.userId);
    }

    if (!targetUser && !retrievedSubscription) {
      try {
        const stripe = getStripeClient();
        retrievedSubscription = await stripe.subscriptions.retrieve(subId);
        if (retrievedSubscription?.metadata?.userId) {
          targetUser = await UserRepository.findById(retrievedSubscription.metadata.userId);
        }
      } catch (err: unknown) {
        console.error(`[Stripe Webhook] Fallback retrieve failed for subscription ${subId} on invoice ${invoice.id}:`, err);
      }
    }

    if (!targetUser) {
      throw new Error(
        `[Stripe Webhook] Target user not found for subscription renewal invoice ${invoice.id}. Retrying.`
      );
    }

    // Ensure user maintains PRO role upon successful subscription invoice payment
    if (targetUser.role !== "ADMIN" && targetUser.role !== "PRO") {
      await UserRepository.updateRole(targetUser.id, "PRO");
    }

    const allowance = resolveInvoiceAllowance(invoice);
    const description =
      allowance > 100.0
        ? `Créditos anuais inclusos - Renovação de Assinatura (${invoice.id})`
        : `Créditos mensais inclusos - Renovação de Assinatura (${invoice.id})`;

    const creditReferenceId =
      invoice.billing_reason === "subscription_create" ? `sub_init_${subId}` : invoice.id;
    await CreditRepository.addCredits(targetUser.id, allowance, description, creditReferenceId);
  }

  if (invoice?.id) {
    await WebhookRepository.markProcessed("stripe_invoice", invoice.id);
  }

  return { handled: true };
}
