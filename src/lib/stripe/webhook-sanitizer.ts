/**
 * Redacts customer PII from Stripe webhook events before persisting to database
 * Ensures addresses, phone numbers, full names, and sensitive billing details are stripped.
 */

import Stripe from "stripe";
import { sanitizePII } from "@/lib/analytics/pii-sanitizer";

export function redactStripeEventPayload(event: Stripe.Event): Record<string, unknown> {
  if (!event || typeof event !== "object") {
    return event as unknown as Record<string, unknown>;
  }

  // Clone top-level event structure
  const sanitized: Record<string, unknown> = {
    id: event.id,
    object: event.object,
    api_version: event.api_version,
    created: event.created,
    type: event.type,
    livemode: event.livemode,
  };

  const dataObj = (event.data?.object || {}) as Record<string, any>;
  const redactedDataObj: Record<string, any> = { ...dataObj };

  // 1. Redact customer details
  if (redactedDataObj.customer_details) {
    redactedDataObj.customer_details = {
      email: redactedDataObj.customer_details.email
        ? sanitizePII(redactedDataObj.customer_details.email)
        : undefined,
      name: "[REDACTED]",
      phone: "[REDACTED]",
      address: {
        city: "[REDACTED]",
        country: redactedDataObj.customer_details.address?.country || null,
        line1: "[REDACTED]",
        line2: "[REDACTED]",
        postal_code: "[REDACTED]",
        state: "[REDACTED]",
      },
    };
  }

  // 2. Redact shipping details
  if (redactedDataObj.shipping_details) {
    redactedDataObj.shipping_details = "[REDACTED]";
  }
  if (redactedDataObj.shipping) {
    redactedDataObj.shipping = "[REDACTED]";
  }

  // 3. Redact billing details in charges if present
  if (redactedDataObj.charges?.data && Array.isArray(redactedDataObj.charges.data)) {
    redactedDataObj.charges = {
      ...redactedDataObj.charges,
      data: redactedDataObj.charges.data.map((c: any) => ({
        ...c,
        billing_details: "[REDACTED]",
      })),
    };
  }

  // 4. Run general PII sanitizer across the rest of the object
  sanitized.data = {
    object: sanitizePII(redactedDataObj),
  };

  return sanitized;
}
