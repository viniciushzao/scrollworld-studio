/**
 * Product Event Queue Repository Operations
 */

import * as crypto from "node:crypto";
import { prisma, isDatabaseConfigured } from "../prisma";
import { DBProductEvent, memoryEvents } from "./types-and-memory";

export async function createProductEventOp(data: {
  userId?: string | null;
  userEmail?: string | null;
  companyDomain?: string | null;
  eventName: string;
  metadataJson?: any;
}): Promise<DBProductEvent> {
  const eventId = `pe_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
  const eventRecord: DBProductEvent = {
    id: eventId,
    userId: data.userId || null,
    userEmail: data.userEmail || null,
    companyDomain: data.companyDomain || null,
    eventName: data.eventName,
    metadataJson: data.metadataJson || null,
    processedByAgent: false,
    createdAt: new Date(),
  };

  if (isDatabaseConfigured()) {
    try {
      const created = await prisma.productEventQueue.create({
        data: {
          id: eventRecord.id,
          userId: eventRecord.userId,
          userEmail: eventRecord.userEmail,
          companyDomain: eventRecord.companyDomain,
          eventName: eventRecord.eventName,
          metadataJson: eventRecord.metadataJson,
          processedByAgent: false,
        },
      });
      return {
        id: created.id,
        userId: created.userId,
        userEmail: created.userEmail,
        companyDomain: created.companyDomain,
        eventName: created.eventName,
        metadataJson: created.metadataJson,
        processedByAgent: created.processedByAgent,
        createdAt: created.createdAt,
      };
    } catch {}
  }

  memoryEvents.set(eventId, eventRecord);
  return eventRecord;
}

export async function getUnprocessedEventsOp(limit: number = 100): Promise<DBProductEvent[]> {
  if (isDatabaseConfigured()) {
    try {
      const records = await prisma.productEventQueue.findMany({
        where: { processedByAgent: false },
        orderBy: { createdAt: "asc" },
        take: limit,
      });
      return records.map((r: any) => ({
        id: r.id,
        userId: r.userId,
        userEmail: r.userEmail,
        companyDomain: r.companyDomain,
        eventName: r.eventName,
        metadataJson: r.metadataJson,
        processedByAgent: r.processedByAgent,
        createdAt: r.createdAt,
      }));
    } catch {}
  }

  return Array.from(memoryEvents.values())
    .filter((e) => !e.processedByAgent)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .slice(0, limit);
}

export async function markEventsProcessedOp(ids: string[]): Promise<number> {
  if (!ids || ids.length === 0) return 0;

  if (isDatabaseConfigured()) {
    try {
      const res = await prisma.productEventQueue.updateMany({
        where: { id: { in: ids } },
        data: { processedByAgent: true },
      });
      return res.count;
    } catch {}
  }

  let updatedCount = 0;
  for (const id of ids) {
    const existing = memoryEvents.get(id);
    if (existing && !existing.processedByAgent) {
      memoryEvents.set(id, { ...existing, processedByAgent: true });
      updatedCount++;
    }
  }
  return updatedCount;
}

export async function listAllEventsOp(limit: number = 500): Promise<DBProductEvent[]> {
  if (isDatabaseConfigured()) {
    try {
      const records = await prisma.productEventQueue.findMany({
        orderBy: { createdAt: "desc" },
        take: limit,
      });
      return records.map((r: any) => ({
        id: r.id,
        userId: r.userId,
        userEmail: r.userEmail,
        companyDomain: r.companyDomain,
        eventName: r.eventName,
        metadataJson: r.metadataJson,
        processedByAgent: r.processedByAgent,
        createdAt: r.createdAt,
      }));
    } catch {}
  }

  return Array.from(memoryEvents.values())
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, limit);
}
