/**
 * Ad Platforms Telemetry & Conversion Dispatcher (Meta Pixel & Google Tag)
 * Strictly typed, resilient, and non-blocking.
 */

declare global {
  interface Window {
    fbq?: (
      action: "track" | "trackCustom" | "init",
      eventName: string,
      params?: Record<string, unknown>
    ) => void;
    gtag?: (
      command: "event" | "config" | "js" | "set",
      actionOrTarget: string | Date,
      params?: Record<string, unknown>
    ) => void;
    dataLayer?: unknown[];
  }
}

export type PaidAdEventName =
  | "PageView"
  | "CompleteRegistration"
  | "InitiateCheckout"
  | "Purchase"
  | "ViewContent"
  | "Lead"
  | "ProjectCreated";

export interface PaidAdEventPayload {
  content_name?: string;
  content_category?: string;
  content_ids?: string[];
  value?: number;
  currency?: string;
  transaction_id?: string;
  plan_id?: string;
  [key: string]: unknown;
}

/**
 * Dispatches an event to the Meta Pixel if available
 */
export function trackMetaPixel(
  eventName: PaidAdEventName | string,
  params: PaidAdEventPayload = {}
): void {
  if (typeof window === "undefined" || typeof window.fbq !== "function") {
    return;
  }

  const standardEvents = new Set([
    "PageView",
    "CompleteRegistration",
    "InitiateCheckout",
    "Purchase",
    "ViewContent",
    "Lead",
  ]);

  try {
    if (standardEvents.has(eventName)) {
      window.fbq("track", eventName, params);
    } else {
      window.fbq("trackCustom", eventName, params);
    }
  } catch {
    // Non-blocking telemetry fallback
  }
}

/**
 * Dispatches an event to Google Tag / GA4 / Google Ads if available
 */
export function trackGoogleTag(
  eventName: string,
  params: PaidAdEventPayload = {}
): void {
  if (typeof window === "undefined" || typeof window.gtag !== "function") {
    return;
  }

  try {
    window.gtag("event", eventName, params);
  } catch {
    // Non-blocking telemetry fallback
  }
}

/**
 * Unified dispatch to both Meta Pixel and Google Tag with standard e-commerce mappings
 */
export function trackPaidAdConversion(
  eventName: PaidAdEventName,
  payload: PaidAdEventPayload = {}
): void {
  const currency = payload.currency || "USD";

  switch (eventName) {
    case "CompleteRegistration":
      trackMetaPixel("CompleteRegistration", {
        content_name: "Email OTP Verification",
        currency,
        value: payload.value ?? 2.0,
      });
      trackGoogleTag("sign_up", {
        method: "Email OTP",
        currency,
        value: payload.value ?? 2.0,
      });
      break;

    case "InitiateCheckout":
      trackMetaPixel("InitiateCheckout", {
        content_name: payload.plan_id || "Plan Checkout",
        currency,
        value: payload.value ?? 0,
      });
      trackGoogleTag("begin_checkout", {
        currency,
        value: payload.value ?? 0,
        items: payload.plan_id ? [{ item_id: payload.plan_id }] : undefined,
      });
      break;

    case "Purchase":
      trackMetaPixel("Purchase", {
        content_name: payload.plan_id || "Subscription / TopUp",
        currency,
        value: payload.value ?? 0,
        transaction_id: payload.transaction_id,
      });
      trackGoogleTag("purchase", {
        transaction_id: payload.transaction_id,
        currency,
        value: payload.value ?? 0,
        items: payload.plan_id ? [{ item_id: payload.plan_id }] : undefined,
      });
      break;

    case "ViewContent":
      trackMetaPixel("ViewContent", {
        content_name: payload.content_name || "Pricing Section",
        content_category: "Pricing",
      });
      trackGoogleTag("view_item_list", {
        item_list_name: "Pricing Plans",
      });
      break;

    case "ProjectCreated":
      trackMetaPixel("ProjectCreated", payload);
      trackGoogleTag("project_created", payload);
      break;

    default:
      trackMetaPixel(eventName, payload);
      trackGoogleTag(eventName, payload);
      break;
  }
}
