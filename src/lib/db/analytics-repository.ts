/**
 * Analytics Event Repository
 * Records telemetry, interaction dwell/scrub metrics, and funnels with bounded memory & bounded query limits.
 */

import * as crypto from "node:crypto";
import { prisma, isDatabaseConfigured } from "./prisma";
import { BoundedMap } from "./BoundedMap";
import { anonymizeIpAddress } from "@/lib/analytics/pii-sanitizer";

export interface DBAnalyticsEvent {
  id: string;
  projectId?: string | null;
  userId?: string | null;
  eventType: string;
  eventData?: any;
  sessionId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  createdAt: Date;
}

export type AnalyticsEventRecord = DBAnalyticsEvent;

const memoryAnalytics = new BoundedMap<string, DBAnalyticsEvent[]>(1000);

export class AnalyticsRepository {
  static async trackEvent(data: {
    projectId?: string;
    userId?: string;
    eventType: string;
    eventData?: any;
    sessionId?: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<DBAnalyticsEvent> {
    const eventId = `ae_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const anonymizedIp = data.ipAddress ? anonymizeIpAddress(data.ipAddress) : null;
    const event: DBAnalyticsEvent = {
      id: eventId,
      projectId: data.projectId || null,
      userId: data.userId || null,
      eventType: data.eventType,
      eventData: data.eventData || null,
      sessionId: data.sessionId || null,
      ipAddress: anonymizedIp,
      userAgent: data.userAgent || null,
      createdAt: new Date(),
    };

    if (isDatabaseConfigured()) {
      try {
        const created = await prisma.analyticsEvent.create({
          data: {
            id: event.id,
            projectId: event.projectId,
            userId: event.userId,
            eventType: event.eventType,
            eventData: event.eventData,
            sessionId: event.sessionId,
            ipAddress: event.ipAddress,
            userAgent: event.userAgent,
          },
        });
        return created as unknown as DBAnalyticsEvent;
      } catch {}
    }

    const key = event.projectId || "global";
    const list = memoryAnalytics.get(key) || [];
    list.unshift(event);
    memoryAnalytics.set(key, list.slice(0, 500));
    return event;
  }

  static async getEvents(filter?: {
    eventType?: string | string[];
    projectId?: string;
    userId?: string;
    sessionId?: string;
    limit?: number;
  }): Promise<DBAnalyticsEvent[]> {
    const boundedLimit = Math.min(Math.max(1, filter?.limit || 1000), 1000);

    if (isDatabaseConfigured()) {
      try {
        const where: any = {};
        if (filter?.eventType) {
          where.eventType = Array.isArray(filter.eventType)
            ? { in: filter.eventType }
            : filter.eventType;
        }
        if (filter?.projectId) where.projectId = filter.projectId;
        if (filter?.userId) where.userId = filter.userId;
        if (filter?.sessionId) where.sessionId = filter.sessionId;

        const events = await prisma.analyticsEvent.findMany({
          where,
          orderBy: { createdAt: "desc" },
          take: boundedLimit,
        });
        return events as unknown as DBAnalyticsEvent[];
      } catch {}
    }

    let allEvents: DBAnalyticsEvent[] = [];
    if (filter?.projectId) {
      allEvents = [...(memoryAnalytics.get(filter.projectId) || [])];
    } else {
      for (const list of memoryAnalytics.values()) {
        allEvents.push(...list);
      }
    }

    let filtered = allEvents;
    if (filter?.eventType) {
      const types = Array.isArray(filter.eventType) ? filter.eventType : [filter.eventType];
      filtered = filtered.filter((e) => types.includes(e.eventType));
    }
    if (filter?.userId) {
      filtered = filtered.filter((e) => e.userId === filter.userId);
    }
    if (filter?.sessionId) {
      filtered = filtered.filter((e) => e.sessionId === filter.sessionId);
    }

    filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return filtered.slice(0, boundedLimit);
  }

  static async clearEvents(): Promise<void> {
    memoryAnalytics.clear();
    if (isDatabaseConfigured()) {
      try {
        await prisma.analyticsEvent.deleteMany({});
      } catch {}
    }
  }

  static clearInMemory(): void {
    memoryAnalytics.clear();
  }
}

export default AnalyticsRepository;
