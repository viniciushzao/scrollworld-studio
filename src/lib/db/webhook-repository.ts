/**
 * Webhook Event Repository with In-Memory Store Fallback
 * Provides replay protection, idempotency tracking, and audit logging
 * for Stripe and other external webhook integrations with bounded cache.
 */

import * as crypto from "node:crypto";
import { prisma, isDatabaseConfigured } from "./prisma";
import { sanitizePII } from "@/lib/analytics/pii-sanitizer";
import {
  WebhookStatus,
  DBWebhookEvent,
  WebhookEventRecord,
  WebhookRecordResult,
  STALE_PENDING_MS,
  inMemoryWebhookEvents,
  makeWebhookKey,
  recordWebhookInMemory,
} from "./webhook-memory-store";

export type {
  WebhookStatus,
  DBWebhookEvent,
  WebhookEventRecord,
  WebhookRecordResult,
};

export class WebhookRepository {
  private static makeKey(provider: string, eventId: string): string {
    return makeWebhookKey(provider, eventId);
  }

  public static async isEventProcessed(provider: string, eventId: string): Promise<boolean> {
    if (!eventId) return false;

    if (isDatabaseConfigured()) {
      try {
        const event = await prisma.webhookEvent.findUnique({
          where: { provider_eventId: { provider, eventId } },
        });
        if (event && event.status === "PROCESSED") return true;
      } catch {}
    }

    const cached = inMemoryWebhookEvents.get(this.makeKey(provider, eventId));
    return cached?.status === "PROCESSED";
  }

  public static async recordEvent(data: {
    provider: string;
    eventType: string;
    eventId?: string | null;
    payload: any;
    status?: WebhookStatus;
  }): Promise<DBWebhookEvent & WebhookRecordResult>;
  public static async recordEvent(
    provider: string,
    eventId: string,
    eventType: string,
    payload: any
  ): Promise<WebhookRecordResult>;
  public static async recordEvent(
    providerOrData:
      | string
      | {
          provider: string;
          eventType: string;
          eventId?: string | null;
          payload: any;
          status?: WebhookStatus;
        },
    eventIdArg?: string,
    eventTypeArg?: string,
    payloadArg?: any
  ): Promise<any> {
    if (typeof providerOrData === "object") {
      const { provider, eventType, eventId, payload, status } = providerOrData;
      const finalEventId =
        eventId || `evt_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
      const result = await this.recordEvent(provider, finalEventId, eventType, payload);
      const ev = result.event;
      if (status === "PROCESSED" && ev.status !== "PROCESSED") {
        const marked = await this.markProcessed(provider, finalEventId);
        if (marked) {
          Object.assign(ev, marked);
        } else {
          ev.status = "PROCESSED";
        }
      } else if (status && status !== ev.status) {
        ev.status = status;
      }
      return Object.assign(ev, {
        event: ev,
        isNew: result.isNew,
        alreadyProcessed: result.alreadyProcessed,
        inFlight: result.inFlight,
      });
    }

    const provider = providerOrData;
    const eventId = eventIdArg!;
    const eventType = eventTypeArg!;
    const payload = payloadArg;
    const key = this.makeKey(provider, eventId);

    if (isDatabaseConfigured()) {
      try {
        const existing = await prisma.webhookEvent.findUnique({
          where: { provider_eventId: { provider, eventId } },
        });

        if (existing) {
          const isStalePending =
            existing.status === "PENDING" &&
            Date.now() - new Date(existing.updatedAt).getTime() > STALE_PENDING_MS;
          const alreadyProcessed = existing.status === "PROCESSED";
          let inFlight = existing.status === "PENDING" && !isStalePending;

          let claimedAttempts = existing.attempts;

          if (isStalePending) {
            try {
              const staleThreshold = new Date(Date.now() - STALE_PENDING_MS);
              const claimed = await prisma.webhookEvent.updateMany({
                where: { id: existing.id, status: "PENDING", updatedAt: { lt: staleThreshold } },
                data: { attempts: { increment: 1 }, updatedAt: new Date() },
              });
              if (claimed.count === 0) inFlight = true;
              else claimedAttempts = existing.attempts + 1;
            } catch {
              inFlight = true;
            }
          } else if (existing.status === "FAILED") {
            try {
              const claimed = await prisma.webhookEvent.updateMany({
                where: { id: existing.id, status: "FAILED" },
                data: { status: "PENDING", attempts: { increment: 1 }, updatedAt: new Date() },
              });
              inFlight = claimed.count === 0;
              if (!inFlight) claimedAttempts = existing.attempts + 1;
            } catch {
              inFlight = true;
            }
          }

          return { event: existing as DBWebhookEvent, isNew: false, alreadyProcessed, inFlight, claimedAttempts };
        }

        const created = await prisma.webhookEvent.create({
          data: {
            provider,
            eventId,
            eventType,
            payload: sanitizePII(typeof payload === "object" ? payload : { raw: payload }),
            status: "PENDING",
            attempts: 1,
          },
        });

        const typedEvent = created as DBWebhookEvent;
        if (process.env.NODE_ENV !== "production") {
          inMemoryWebhookEvents.set(key, typedEvent);
          inMemoryWebhookEvents.set(typedEvent.id, typedEvent);
        }
        return { event: typedEvent, isNew: true, alreadyProcessed: false, claimedAttempts: 1 };
      } catch (err: any) {
        if (err?.code === "P2002") {
          const existing = await prisma.webhookEvent.findUnique({
            where: { provider_eventId: { provider, eventId } },
          });
          if (existing) {
            const isStalePending =
              existing.status === "PENDING" &&
              Date.now() - new Date(existing.updatedAt).getTime() > STALE_PENDING_MS;
            let inFlight = existing.status === "PENDING" && !isStalePending;

            if (isStalePending) {
              try {
                const staleThreshold = new Date(Date.now() - STALE_PENDING_MS);
                const claimed = await prisma.webhookEvent.updateMany({
                  where: { id: existing.id, status: "PENDING", updatedAt: { lt: staleThreshold } },
                  data: { attempts: { increment: 1 }, updatedAt: new Date() },
                });
                if (claimed.count === 0) inFlight = true;
              } catch {
                inFlight = true;
              }
            } else if (existing.status === "FAILED") {
              try {
                const claimed = await prisma.webhookEvent.updateMany({
                  where: { id: existing.id, status: "FAILED" },
                  data: { status: "PENDING", attempts: { increment: 1 }, updatedAt: new Date() },
                });
                if (claimed.count === 0) inFlight = true;
              } catch {
                inFlight = true;
              }
            }

            return {
              event: existing as DBWebhookEvent,
              isNew: false,
              alreadyProcessed: existing.status === "PROCESSED",
              inFlight,
            };
          }
        }
        if (process.env.NODE_ENV === "production") throw err;
      }
    }

    return recordWebhookInMemory(provider, eventId, eventType, payload);
  }

  public static async markProcessed(
    provider: string,
    eventId: string
  ): Promise<DBWebhookEvent | null> {
    const key = this.makeKey(provider, eventId);
    const now = new Date();

    if (isDatabaseConfigured()) {
      try {
        const updated = await prisma.webhookEvent.update({
          where: { provider_eventId: { provider, eventId } },
          data: { status: "PROCESSED", processedAt: now, error: null },
        });
        if (updated) {
          const typedEvent = updated as DBWebhookEvent;
          if (process.env.NODE_ENV !== "production") {
            inMemoryWebhookEvents.set(key, typedEvent);
            inMemoryWebhookEvents.set(typedEvent.id, typedEvent);
          }
          return typedEvent;
        }
      } catch (err: any) {
        if (process.env.NODE_ENV === "production" && err?.code !== "P2002") {
          console.error("[WebhookRepository.markProcessed] Production DB failure:", err);
          throw err;
        }
      }
    }

    const cached = inMemoryWebhookEvents.get(key);
    if (cached) {
      cached.status = "PROCESSED";
      cached.processedAt = now;
      cached.updatedAt = now;
      cached.error = null;
      return cached;
    }

    return null;
  }

  public static markEventProcessed = WebhookRepository.markProcessed;

  public static async updateStatus(
    idOrProvider: string,
    statusOrEventId: string,
    error?: string
  ): Promise<DBWebhookEvent | null> {
    if (["PENDING", "PROCESSED", "FAILED"].includes(statusOrEventId)) {
      const id = idOrProvider;
      const status = statusOrEventId as WebhookStatus;
      const now = new Date();

      if (isDatabaseConfigured()) {
        try {
          const updated = await prisma.webhookEvent.update({
            where: { id },
            data: {
              status,
              processedAt: status === "PROCESSED" ? now : undefined,
              error: error || null,
              attempts: { increment: 1 },
            },
          });
          if (updated) {
            const typed = updated as DBWebhookEvent;
            if (process.env.NODE_ENV !== "production") {
              inMemoryWebhookEvents.set(typed.id, typed);
              if (typed.eventId) {
                inMemoryWebhookEvents.set(this.makeKey(typed.provider, typed.eventId), typed);
              }
            }
            return typed;
          }
        } catch (err: any) {
          if (process.env.NODE_ENV === "production" && err?.code !== "P2002") throw err;
        }
      }

      const cached = inMemoryWebhookEvents.get(id);
      if (cached) {
        cached.status = status;
        cached.error = error || null;
        cached.attempts += 1;
        if (status === "PROCESSED") cached.processedAt = now;
        cached.updatedAt = now;
        return cached;
      }
      return null;
    }

    return this.markProcessed(idOrProvider, statusOrEventId);
  }

  public static async markFailed(
    provider: string,
    eventId: string,
    error: string,
    expectedAttempts?: number
  ): Promise<DBWebhookEvent | null> {
    const key = this.makeKey(provider, eventId);
    const now = new Date();

    if (isDatabaseConfigured()) {
      try {
        // Enforce state + attempts fencing precondition: only transition active PENDING claim -> FAILED
        await prisma.webhookEvent.updateMany({
          where: {
            provider,
            eventId,
            status: "PENDING",
            ...(typeof expectedAttempts === "number" ? { attempts: expectedAttempts } : {}),
          },
          data: { status: "FAILED", error, updatedAt: now },
        });

        const current = await prisma.webhookEvent.findUnique({
          where: { provider_eventId: { provider, eventId } },
        });

        if (current) {
          const typedEvent = current as DBWebhookEvent;
          if (process.env.NODE_ENV !== "production") {
            inMemoryWebhookEvents.set(key, typedEvent);
            inMemoryWebhookEvents.set(typedEvent.id, typedEvent);
          }
          return typedEvent;
        }
      } catch (err: any) {
        if (process.env.NODE_ENV === "production" && err?.code !== "P2002") {
          console.error("[WebhookRepository.markFailed] Production DB failure:", err);
          throw err;
        }
      }
    }

    const cached = inMemoryWebhookEvents.get(key);
    if (cached) {
      if (cached.status === "PENDING") {
        cached.status = "FAILED";
        cached.error = error;
        cached.updatedAt = now;
      }
      return cached;
    }

    return null;
  }

  public static clearInMemory(): void {
    inMemoryWebhookEvents.clear();
  }
}

export default WebhookRepository;
