/**
 * Stripe Webhook Ingestion & Signature Verification Endpoint
 * Route: POST /api/webhooks/stripe
 *
 * Enforces cryptographic HMAC-SHA256 signature verification (stripe.webhooks.constructEvent),
 * executes idempotent credit persistence (ADR-003), and promotes/downgrades user roles.
 */

import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { getStripeClient } from "@/lib/stripe/client";
import { processStripeWebhookEvent } from "@/lib/stripe/webhook-handler";
import { createSafeErrorResponse } from "@/lib/security/error-sanitizer";

export async function POST(request: NextRequest) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret || webhookSecret.trim() === "") {
    console.error("[Stripe Webhook] Server configuration error: webhook secret is not set.");
    return NextResponse.json(
      {
        success: false,
        error: "Webhook secret unconfigured",
        message: "Payment webhook configuration is incomplete on the server.",
      },
      { status: 500 }
    );
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json(
      {
        success: false,
        error: "Missing signature",
        message: "Header 'stripe-signature' is required for authenticating Stripe webhook calls.",
      },
      { status: 400 }
    );
  }

  let rawBody: string;
  try {
    // Next.js 15: Read raw string body for cryptographic signature verification
    rawBody = await request.text();
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: "Failed to read request body",
      },
      { status: 400 }
    );
  }

  let stripeEvent: Stripe.Event;
  try {
    stripeEvent = Stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.warn(`[Stripe Webhook] Cryptographic signature verification failed:`, errMsg);
    return NextResponse.json(
      {
        success: false,
        error: "Invalid signature",
        message: "Invalid Stripe webhook signature.",
      },
      { status: 400 }
    );
  }

  // Process the verified event with idempotency and replay protection
  try {
    const result = await processStripeWebhookEvent(stripeEvent);

    if (!result.success) {
      return createSafeErrorResponse(new Error(result.error || "Webhook processing failed"), {
        publicError: "Webhook processing failed",
        logPrefix: "[Stripe Webhook]",
        extraFields: {
          received: true,
          eventId: result.eventId,
          eventType: result.eventType,
        },
      });
    }

    return NextResponse.json({
      received: true,
      success: true,
      eventId: result.eventId,
      eventType: result.eventType,
      alreadyProcessed: result.alreadyProcessed || false,
    });
  } catch (err: unknown) {
    return createSafeErrorResponse(err, {
      publicError: "Webhook handling failure",
      logPrefix: "[Stripe Webhook]",
      extraFields: { received: true },
    });
  }
}
