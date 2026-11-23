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

export async function POST(request: NextRequest) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret || webhookSecret.trim() === "") {
    console.error("[Stripe Webhook] Server configuration error: STRIPE_WEBHOOK_SECRET is not set.");
    return NextResponse.json(
      {
        success: false,
        error: "Webhook secret unconfigured",
        message: "STRIPE_WEBHOOK_SECRET is not configured on the server.",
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
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: "Failed to read request body",
        details: err?.message,
      },
      { status: 400 }
    );
  }

  let stripeEvent: any;
  try {
    stripeEvent = Stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err: any) {
    console.warn(`[Stripe Webhook] Cryptographic signature verification failed:`, err?.message);
    return NextResponse.json(
      {
        success: false,
        error: "Invalid signature",
        message: `Stripe signature verification failed: ${err?.message}`,
      },
      { status: 400 }
    );
  }

  // Process the verified event with idempotency and replay protection
  try {
    const result = await processStripeWebhookEvent(stripeEvent);

    if (!result.success) {
      return NextResponse.json(
        {
          received: true,
          success: false,
          error: result.error || "Webhook processing failed",
          eventId: result.eventId,
          eventType: result.eventType,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      received: true,
      success: true,
      eventId: result.eventId,
      eventType: result.eventType,
      alreadyProcessed: result.alreadyProcessed || false,
    });
  } catch (err: any) {
    console.error(`[Stripe Webhook] Handler failure:`, err);
    return NextResponse.json(
      {
        received: true,
        success: false,
        error: err?.message || "Webhook handling failure",
      },
      { status: 500 }
    );
  }
}
