/**
 * Stripe Webhook Event Processor with Strict Idempotency & Replay Protection
 * High-cohesion event dispatcher delegating to specialized domain handlers.
 */

import Stripe from "stripe";
import { CreditRepository } from "@/lib/db/repository";
import { WebhookRepository } from "@/lib/db/webhook-repository";
import { redactStripeEventPayload } from "./webhook-sanitizer";
import { handleCheckoutSessionCompleted } from "./webhook-checkout-handler";
import {
  handleSubscriptionDeleted,
  handleSubscriptionUpdated,
} from "./webhook-subscription-handler";
import {
  handleInvoicePaymentFailed,
  handleInvoicePaidOrSucceeded,
} from "./webhook-invoice-handler";
import {
  handleChargeRefunded,
  handleChargeDisputeCreated,
  handleChargeDisputeClosed,
} from "./webhook-refund-handler";

export interface WebhookProcessingResult {
  success: boolean;
  eventId: string;
  eventType: string;
  alreadyProcessed?: boolean;
  message?: string;
  error?: string;
}

/**
 * Processes an authenticated Stripe event with full replay protection
 */
export async function processStripeWebhookEvent(
  event: Stripe.Event
): Promise<WebhookProcessingResult> {
  const eventId = event.id;
  const eventType = event.type;

  // 1. Replay attack check: verify if event was already executed or is in-flight
  const sanitizedPayload = redactStripeEventPayload(event);
  const { alreadyProcessed, inFlight } = await WebhookRepository.recordEvent(
    "stripe",
    eventId,
    eventType,
    sanitizedPayload
  );

  if (alreadyProcessed) {
    return {
      success: true,
      eventId,
      eventType,
      alreadyProcessed: true,
      message: `Event ${eventId} has already been processed previously. Skipped to prevent replay.`,
    };
  }

  if (inFlight) {
    return {
      success: false,
      eventId,
      eventType,
      alreadyProcessed: false,
      error: `Event ${eventId} is currently being processed by another concurrent worker.`,
    };
  }

  try {
    switch (eventType) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        await handleCheckoutSessionCompleted(event.data.object as Stripe.Checkout.Session);
        break;
      }

      case "checkout.session.async_payment_failed": {
        const failedSession = event.data.object as Stripe.Checkout.Session;
        const failedUserId = failedSession.metadata?.userId || failedSession.client_reference_id;
        console.warn(
          `[Stripe Webhook] checkout.session.async_payment_failed: session=${failedSession.id}, user=${failedUserId || "unknown"}`
        );
        if (failedUserId) {
          await CreditRepository.recordFailedTransaction(
            failedUserId,
            `Falha no pagamento assíncrono do Checkout Stripe (${failedSession.id}).`,
            `async_fail_${failedSession.id}`
          );
        }
        break;
      }

      case "customer.subscription.deleted": {
        await handleSubscriptionDeleted(event.data.object as Stripe.Subscription);
        break;
      }

      case "customer.subscription.updated": {
        await handleSubscriptionUpdated(event.data.object as Stripe.Subscription);
        break;
      }

      case "invoice.payment_failed": {
        await handleInvoicePaymentFailed(event.data.object as Stripe.Invoice);
        break;
      }

      case "invoice.payment_succeeded":
      case "invoice.paid": {
        const invResult = await handleInvoicePaidOrSucceeded(
          event.data.object as Stripe.Invoice,
          eventType
        );
        if (invResult.inFlight) {
          await WebhookRepository.markFailed(
            "stripe",
            eventId,
            "Invoice is currently in-flight by a concurrent worker."
          ).catch(() => {});
          return {
            success: false,
            eventId,
            eventType,
            alreadyProcessed: false,
            error: "Invoice is currently in-flight by a concurrent worker.",
          };
        }
        break;
      }

      case "charge.dispute.created": {
        await handleChargeDisputeCreated(event.data.object as Stripe.Dispute);
        break;
      }

      case "charge.dispute.closed": {
        await handleChargeDisputeClosed(event.data.object as Stripe.Dispute);
        break;
      }

      case "charge.refunded": {
        await handleChargeRefunded(event.data.object as Stripe.Charge);
        break;
      }

      default: {
        // Unhandled event type, silently acknowledge
        break;
      }
    }

    // Mark event as processed
    await WebhookRepository.markProcessed("stripe", eventId);

    return {
      success: true,
      eventId,
      eventType,
      alreadyProcessed: false,
      message: `Event ${eventId} (${eventType}) processed successfully.`,
    };
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : "Unknown error processing webhook event";
    console.error(`[Stripe Webhook Error] Event ${eventId}:`, error);

    // Only mark invoice failed if it was an actual processing failure rather than concurrency
    if (
      (eventType === "invoice.payment_succeeded" || eventType === "invoice.paid") &&
      (event.data?.object as Stripe.Invoice)?.id &&
      !errorMsg.includes("in-flight") &&
      !errorMsg.includes("concurrently")
    ) {
      const failedInvId = (event.data.object as Stripe.Invoice).id;
      await WebhookRepository.markFailed("stripe_invoice", failedInvId, errorMsg).catch(() => {});
    }

    await WebhookRepository.markFailed("stripe", eventId, errorMsg);

    return {
      success: false,
      eventId,
      eventType,
      error: errorMsg,
    };
  }
}
