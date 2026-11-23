/**
 * Stripe SDK Client Initialization & Configuration Helper
 * OrbitFlow Studio Production Billing Architecture
 */

import Stripe from "stripe";

let stripeSingleton: Stripe | null = null;

/**
 * Returns whether Stripe secret key is configured in the environment
 */
export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY.trim() !== "");
}

/**
 * Returns a configured Stripe SDK instance
 * Throws a descriptive configuration error if STRIPE_SECRET_KEY is absent
 */
export function getStripeClient(): Stripe {
  const apiKey = process.env.STRIPE_SECRET_KEY;

  if (!apiKey || apiKey.trim() === "") {
    throw new Error(
      "STRIPE_SECRET_KEY is not configured in environment variables. Please provide a valid Stripe secret key."
    );
  }

  if (!stripeSingleton) {
    stripeSingleton = new Stripe(apiKey, {
      apiVersion: "2026-09-30.endive",
      typescript: true,
      appInfo: {
        name: "OrbitFlow Studio",
        version: "0.1.0",
        url: "https://orbitflow.studio",
      },
    });
  }

  return stripeSingleton;
}

/**
 * Sets or overrides the Stripe SDK singleton instance (useful for isolated unit testing)
 */
export function setStripeClient(client: Stripe | null): void {
  stripeSingleton = client;
}

/**
 * Resolves the application base URL for Stripe Checkout redirects and Customer Portal return URLs
 */
export function getAppBaseUrl(): string {
  const url =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    process.env.NEXTAUTH_URL ||
    "http://localhost:3000";

  return url.replace(/\/+$/, "");
}
