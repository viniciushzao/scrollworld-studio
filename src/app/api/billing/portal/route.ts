/**
 * Stripe Customer Billing Portal Route Handler
 * Endpoint: POST /api/billing/portal
 *
 * Directs subscribed users to Stripe's hosted Customer Portal to update credit cards,
 * manage invoices, or adjust/cancel subscriptions without manual support.
 */

import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/security/auth";
import { getStripeClient, getAppBaseUrl, isStripeConfigured } from "@/lib/stripe/client";
import { checkRateLimit, getClientIdentifier, createRateLimitHeaders, RateLimitPresets } from "@/lib/security/rate-limit";
import { UserRepository } from "@/lib/db/user-repository";

export async function POST(request: NextRequest) {
  try {
    // 1. Rate limiting
    const clientIp = getClientIdentifier(request);
    const rateCheck = await checkRateLimit(clientIp, RateLimitPresets.PUBLIC_API);
    if (!rateCheck.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Too many requests",
          message: `Muitas requisições. Tente novamente em ${rateCheck.retryAfterSeconds || 60} segundos.`,
        },
        { status: 429, headers: createRateLimitHeaders(rateCheck) }
      );
    }

    const authUser = getAuthenticatedUser(request.headers);
    if (!authUser || authUser.role === "GUEST") {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized",
          code: "AUTH_REQUIRED",
          message: "Autenticação necessária para acessar o portal de faturamento.",
        },
        { status: 401 }
      );
    }

    if (!isStripeConfigured()) {
      return NextResponse.json(
        {
          success: false,
          error: "Billing portal unavailable",
          code: "STRIPE_NOT_CONFIGURED",
          message: "O gateway Stripe não está configurado.",
        },
        { status: 503 }
      );
    }

    const stripe = getStripeClient();
    const appBaseUrl = getAppBaseUrl();

    // Check dbUser?.stripeCustomerId first before falling back to stripe.customers.list
    const dbUser = (await UserRepository.findById(authUser.id)) ||
      (authUser.email ? await UserRepository.findByEmail(authUser.email) : null);
    let customerId: string | null = dbUser?.stripeCustomerId || null;

    // Fallback: Look up customer in Stripe by email
    if (!customerId && authUser.email) {
      const customers = await stripe.customers.list({
        email: authUser.email,
        limit: 1,
      });

      if (customers.data.length > 0) {
        customerId = customers.data[0].id;
      }
    }

    // Secondary fallback: search by metadata.userId
    if (!customerId) {
      try {
        const searchResult = await stripe.customers.search({
          query: `metadata['userId']:'${authUser.id}'`,
          limit: 1,
        });
        if (searchResult.data.length > 0) {
          customerId = searchResult.data[0].id;
        }
      } catch {
        // Customer search might fail in restricted test keys or non-indexed customers
      }
    }

    if (!customerId) {
      return NextResponse.json(
        {
          success: false,
          error: "No active Stripe customer found",
          code: "NO_CUSTOMER_FOUND",
          message:
            "Nenhuma conta de faturamento ou assinatura anterior foi localizada para seu e-mail. Adquira um plano ou recarga primeiro.",
        },
        { status: 404 }
      );
    }

    // Create billing portal session
    const returnUrl = `${appBaseUrl}/studio`;
    const portalConfigId = process.env.STRIPE_PORTAL_CONFIG_ID?.trim();
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl,
      ...(portalConfigId ? { configuration: portalConfigId } : {}),
    });

    return NextResponse.json({
      success: true,
      url: portalSession.url,
    });
  } catch (error: unknown) {
    const details = error instanceof Error ? error.message : String(error);
    console.error("[API POST /api/billing/portal] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to open billing portal",
        details,
      },
      { status: 500 }
    );
  }
}
