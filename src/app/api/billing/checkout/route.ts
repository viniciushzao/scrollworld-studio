/**
 * Stripe Checkout Session Creation Route Handler
 * Endpoint: POST /api/billing/checkout
 *
 * Initiates Stripe Hosted Checkout for recurring subscriptions (Creator Pro, Studio Team)
 * or one-time credit top-up packages (Starter 10, 25, 50).
 */

import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { z } from "zod";
import {
  getAuthenticatedUser,
  authenticateUserFromRequest,
  hasPermission,
  sanitizeCallbackUrl,
} from "@/lib/security/auth";
import { getStripeClient, getAppBaseUrl, isStripeConfigured } from "@/lib/stripe/client";
import { buildStripeLineItems, BillingInterval } from "@/lib/stripe/plans";
import {
  getUsdExchangeRate,
  mapCountryToCurrency,
  resolveCountryFromRequest,
} from "@/lib/stripe/currency";
import {
  checkRateLimitAsync,
  getClientIdentifier,
  createRateLimitHeaders,
  RateLimitPresets,
} from "@/lib/security/rate-limit";
import { UserRepository } from "@/lib/db/user-repository";

const CheckoutRequestSchema = z.object({
  planId: z.string().trim().min(1, "O parâmetro 'planId' é obrigatório."),
  interval: z.enum(["month", "year"]).optional().default("month"),
  successUrl: z.string().optional(),
  cancelUrl: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    // Rate limit check
    const clientIp = getClientIdentifier(request);
    const rateCheck = await checkRateLimitAsync(clientIp, RateLimitPresets.PUBLIC_API);
    if (!rateCheck.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Too many requests",
          message: `Muitas requisições. Aguarde ${rateCheck.retryAfterSeconds || 60} segundos.`,
        },
        { status: 429, headers: createRateLimitHeaders(rateCheck) }
      );
    }

    // 1. Enforce authenticated session (header first, fallback to token/cookie auth)
    let authUser = getAuthenticatedUser(request.headers);
    if (!authUser || authUser.role === "GUEST") {
      authUser = await authenticateUserFromRequest(request.headers, request.cookies);
    }
    if (!authUser || authUser.role === "GUEST") {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized",
          code: "AUTH_REQUIRED",
          message: "Autenticação necessária para realizar compras ou recargas. Faça login primeiro.",
        },
        { status: 401 }
      );
    }

    if (!hasPermission(authUser.role, "credits:topup")) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden",
          code: "INSUFFICIENT_PERMISSIONS",
          message: "Sua conta não possui permissão para iniciar checkout de faturamento.",
        },
        { status: 403 }
      );
    }

    // 2. Parse and validate request body with Zod
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid request payload",
          message: "O corpo da requisição deve ser um JSON válido.",
        },
        { status: 400 }
      );
    }

    const parsedBody = CheckoutRequestSchema.safeParse(rawBody);
    if (!parsedBody.success) {
      const missingPlanId = parsedBody.error.issues.some((issue) => issue.path.includes("planId"));
      return NextResponse.json(
        {
          success: false,
          error: missingPlanId ? "Missing planId" : "Invalid request payload",
          message: parsedBody.error.issues[0]?.message || "Dados de checkout inválidos.",
        },
        { status: 400 }
      );
    }

    const { planId, successUrl: rawSuccessUrl, cancelUrl: rawCancelUrl } = parsedBody.data;
    const interval: BillingInterval = parsedBody.data.interval;

    // 3. Resolve local currency from visitor country and build line items
    const visitorCountry = resolveCountryFromRequest(request);
    const localCurrency = mapCountryToCurrency(visitorCountry);
    const exchangeRate = await getUsdExchangeRate(localCurrency);

    let planConfig: ReturnType<typeof buildStripeLineItems>;
    try {
      planConfig = buildStripeLineItems({
        planId,
        interval,
        currency: localCurrency,
        exchangeRate,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Plano ou pacote inválido.";
      return NextResponse.json(
        {
          success: false,
          error: "Invalid plan or pack",
          message,
        },
        { status: 400 }
      );
    }

    // Check Stripe configuration
    if (!isStripeConfigured()) {
      return NextResponse.json(
        {
          success: false,
          error: "Payment gateway unavailable",
          code: "STRIPE_NOT_CONFIGURED",
          message:
            "O gateway Stripe ainda não foi configurado no servidor. Defina STRIPE_SECRET_KEY.",
        },
        { status: 503 }
      );
    }

    const stripe = getStripeClient();
    const appBaseUrl = getAppBaseUrl();

    // 4. Determine redirect URLs with strict open redirect defense
    let successUrl: string;
    if (rawSuccessUrl) {
      const sanitized = sanitizeCallbackUrl(rawSuccessUrl, "/studio?payment=success");
      successUrl = `${appBaseUrl}${sanitized}`;
    } else {
      successUrl = `${appBaseUrl}/studio?payment=success&session_id={CHECKOUT_SESSION_ID}&plan=${encodeURIComponent(planId)}`;
    }

    let cancelUrl: string;
    if (rawCancelUrl) {
      const sanitized = sanitizeCallbackUrl(rawCancelUrl, "/#pricing?payment=cancelled");
      cancelUrl = `${appBaseUrl}${sanitized}`;
    } else {
      cancelUrl = `${appBaseUrl}/#pricing?payment=cancelled`;
    }

    // 5. Create Stripe Checkout Session (bind existing stripeCustomerId to avoid duplicate customers)
    const dbUser = await UserRepository.findById(authUser.id);
    const existingCustomerId = dbUser?.stripeCustomerId || undefined;

    const sessionParams: Stripe.Checkout.SessionCreateParams = {
      mode: planConfig.mode,
      ...(existingCustomerId
        ? { customer: existingCustomerId }
        : { customer_email: authUser.email || undefined }),
      client_reference_id: authUser.id,
      line_items: planConfig.lineItems,
      metadata: {
        userId: authUser.id,
        userEmail: authUser.email || "",
        ...planConfig.metadata,
      },
      success_url: successUrl,
      cancel_url: cancelUrl,
      allow_promotion_codes: true,
      billing_address_collection: "auto",
      branding_settings: {
        display_name: "Orbit Flow Space",
        border_style: "rounded",
        button_color: "#0071e3",
      },
    };

    if (planConfig.mode === "subscription") {
      sessionParams.subscription_data = {
        metadata: {
          userId: authUser.id,
          userEmail: authUser.email || "",
          ...planConfig.metadata,
        },
      };
    } else if (planConfig.mode === "payment") {
      if (!existingCustomerId) {
        sessionParams.customer_creation = "always";
      }
      sessionParams.payment_intent_data = {
        statement_descriptor_suffix: "ORBITFLOW",
      };
    }

    const session = await stripe.checkout.sessions.create(sessionParams);

    return NextResponse.json({
      success: true,
      url: session.url,
      sessionId: session.id,
      mode: planConfig.mode,
    });
  } catch (error: unknown) {
    const details = error instanceof Error ? error.message : String(error);
    console.error("[API POST /api/billing/checkout] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to create checkout session",
        details: process.env.NODE_ENV !== "production" ? details : undefined,
      },
      { status: 500 }
    );
  }
}
