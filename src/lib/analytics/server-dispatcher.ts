/**
 * Asynchronous Server Dispatcher for PostHog & Mixpanel
 * Dispatches ingested events to external product analytics providers via HTTP.
 * 100% autonomous fallback: If keys are absent or invalid, it gracefully skips
 * external calls with zero crashes, timeouts, or blocking overhead.
 */

import * as crypto from "node:crypto";
import { ExternalDispatchResult } from "./types";
import { sanitizePII } from "./pii-sanitizer";

export interface ServerDispatchEventPayload {
  eventName: string;
  distinctId: string;
  sessionId?: string | null;
  projectId?: string | null;
  properties?: Record<string, any>;
  timestamp?: string | Date;
  ipAddress?: string | null;
}

/**
 * Normalizes host URL ensuring https:// prefix and removing trailing slash
 */
function normalizeHost(host?: string): string {
  if (!host) return "https://us.i.posthog.com";
  let clean = host.trim();
  if (!clean.startsWith("http://") && !clean.startsWith("https://")) {
    clean = `https://${clean}`;
  }
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "https://us.i.posthog.com";
    }
    return clean.replace(/\/+$/, "");
  } catch {
    return "https://us.i.posthog.com";
  }
}

/**
 * Checks if a key is a valid non-empty, non-placeholder credential
 */
function isValidCredential(key?: string): boolean {
  if (!key) return false;
  const trimmed = key.trim();
  if (trimmed.length < 5) return false;
  if (
    trimmed.startsWith("your_") ||
    trimmed.includes("placeholder") ||
    trimmed === "sk_test_..."
  ) {
    return false;
  }
  return true;
}

export async function dispatchToExternalProviders(
  payload: ServerDispatchEventPayload
): Promise<ExternalDispatchResult> {
  const result: ExternalDispatchResult = {};

  const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY || process.env.POSTHOG_KEY;
  const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST || process.env.POSTHOG_HOST;
  const mixpanelToken = process.env.NEXT_PUBLIC_MIXPANEL_TOKEN || process.env.MIXPANEL_TOKEN;

  const sanitizedProperties = sanitizePII(payload.properties || {});
  const isoTimestamp = payload.timestamp
    ? new Date(payload.timestamp).toISOString()
    : new Date().toISOString();

  const dispatchPromises: Promise<void>[] = [];

  // 1. PostHog HTTP Ingestion API
  if (isValidCredential(posthogKey)) {
    const posthogEndpoint = `${normalizeHost(posthogHost)}/capture/`;
    const posthogBody = {
      api_key: posthogKey,
      event: payload.eventName,
      properties: {
        distinct_id: payload.distinctId,
        $session_id: payload.sessionId || undefined,
        $ip: null,
        projectId: payload.projectId || undefined,
        ...sanitizedProperties,
      },
      timestamp: isoTimestamp,
    };

    const p = (async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3500);

        const res = await fetch(posthogEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(posthogBody),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);
        result.posthog = {
          success: res.ok,
          status: res.status,
          skipped: false,
        };
      } catch (err: any) {
        result.posthog = {
          success: false,
          skipped: false,
          error: err?.name === "AbortError" ? "Timeout" : err?.message || "PostHog dispatch failed",
        };
      }
    })();
    dispatchPromises.push(p);
  } else {
    result.posthog = { success: true, skipped: true };
  }

  // 2. Mixpanel HTTP Ingestion API
  if (isValidCredential(mixpanelToken)) {
    const mixpanelEndpoint = "https://api.mixpanel.com/track";
    const mixpanelBody = [
      {
        event: payload.eventName,
        properties: {
          token: mixpanelToken,
          distinct_id: payload.distinctId,
          $insert_id: `evt_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
          time: Math.floor(new Date(isoTimestamp).getTime() / 1000),
          $session_id: payload.sessionId || undefined,
          ip: "0",
          projectId: payload.projectId || undefined,
          ...sanitizedProperties,
        },
      },
    ];

    const p = (async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3500);

        const res = await fetch(mixpanelEndpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/plain",
          },
          body: JSON.stringify(mixpanelBody),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);
        const text = await res.text().catch(() => "");
        const isRejectedByMixpanel = text.trim() === "0" || text.includes('"status":0') || text.includes('"status": 0');

        result.mixpanel = {
          success: res.ok && !isRejectedByMixpanel,
          status: res.status,
          skipped: false,
          error: isRejectedByMixpanel ? "Mixpanel rejected payload (status: 0)" : undefined,
        };
      } catch (err: any) {
        result.mixpanel = {
          success: false,
          skipped: false,
          error: err?.name === "AbortError" ? "Timeout" : err?.message || "Mixpanel dispatch failed",
        };
      }
    })();
    dispatchPromises.push(p);
  } else {
    result.mixpanel = { success: true, skipped: true };
  }

  if (dispatchPromises.length > 0) {
    await Promise.allSettled(dispatchPromises);
  }

  return result;
}
