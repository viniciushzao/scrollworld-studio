/**
 * Webhook Event Types, Key Helpers, and Bounded In-Memory Store
 */

import * as crypto from "node:crypto";
import { BoundedMap } from "./BoundedMap";

export type WebhookStatus = "PENDING" | "PROCESSED" | "FAILED";

export interface DBWebhookEvent {
  id: string;
  provider: string;
  eventType: string;
  eventId: string | null;
  payload: any;
  status: WebhookStatus;
  processedAt: Date | null;
  error: string | null;
  attempts: number;
  createdAt: Date;
  updatedAt: Date;
}

export type WebhookEventRecord = DBWebhookEvent;

export interface WebhookRecordResult {
  event: DBWebhookEvent;
  isNew: boolean;
  alreadyProcessed: boolean;
  inFlight?: boolean;
  claimedAttempts?: number;
}

export const STALE_PENDING_MS = 5 * 60 * 1000;

export const inMemoryWebhookEvents = new BoundedMap<string, DBWebhookEvent>(2000);

export function makeWebhookKey(provider: string, eventId: string): string {
  return `${provider}:${eventId}`;
}

export function recordWebhookInMemory(
  provider: string,
  eventId: string,
  eventType: string,
  payload: any
): WebhookRecordResult {
  const key = makeWebhookKey(provider, eventId);
  const cached = inMemoryWebhookEvents.get(key);
  if (cached) {
    cached.attempts += 1;
    const isStalePending =
      cached.status === "PENDING" &&
      Date.now() - new Date(cached.updatedAt).getTime() > STALE_PENDING_MS;
    
    let inFlight = cached.status === "PENDING" && !isStalePending;

    if (isStalePending) {
      cached.updatedAt = new Date();
      inFlight = false;
    } else if (cached.status === "FAILED") {
      // Claim retry lock atomically in memory
      cached.status = "PENDING";
      cached.updatedAt = new Date();
      inFlight = false;
    }

    return {
      event: cached,
      isNew: false,
      alreadyProcessed: cached.status === "PROCESSED",
      inFlight,
    };
  }

  const newEvent: DBWebhookEvent = {
    id: `wh_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    provider,
    eventId,
    eventType,
    payload,
    status: "PENDING",
    processedAt: null,
    error: null,
    attempts: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  inMemoryWebhookEvents.set(key, newEvent);
  inMemoryWebhookEvents.set(newEvent.id, newEvent);
  return {
    event: newEvent,
    isNew: true,
    alreadyProcessed: false,
  };
}
