/**
 * Agent Heartbeat, Agent Log, and Agent Approval Repository Operations
 */

import * as crypto from "node:crypto";
import { prisma, isDatabaseConfigured } from "../prisma";
import {
  DBAgentHeartbeat,
  DBAgentLog,
  DBAgentApproval,
  memoryHeartbeats,
  memoryLogs,
  memoryApprovals,
} from "./types-and-memory";

export async function recordHeartbeatOp(data: {
  machineName: string;
  ipHash: string;
  monthlySpendUsd?: number;
}): Promise<DBAgentHeartbeat> {
  const now = new Date();
  const spend = Number(data.monthlySpendUsd) || 0;

  if (isDatabaseConfigured()) {
    try {
      const existing = await prisma.agentHeartbeat.findFirst({
        where: { machineName: data.machineName },
      });
      if (existing) {
        const updated = await prisma.agentHeartbeat.update({
          where: { id: existing.id },
          data: { lastPingAt: now, ipHash: data.ipHash, monthlySpendUsd: spend },
        });
        return {
          id: updated.id,
          machineName: updated.machineName,
          lastPingAt: updated.lastPingAt,
          ipHash: updated.ipHash,
          monthlySpendUsd: Number(updated.monthlySpendUsd),
          createdAt: updated.createdAt,
          updatedAt: updated.updatedAt,
        };
      } else {
        const created = await prisma.agentHeartbeat.create({
          data: { machineName: data.machineName, lastPingAt: now, ipHash: data.ipHash, monthlySpendUsd: spend },
        });
        return {
          id: created.id,
          machineName: created.machineName,
          lastPingAt: created.lastPingAt,
          ipHash: created.ipHash,
          monthlySpendUsd: Number(created.monthlySpendUsd),
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        };
      }
    } catch {}
  }

  const key = data.machineName;
  const existing = memoryHeartbeats.get(key);
  const record: DBAgentHeartbeat = {
    id: existing ? existing.id : `hb_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    machineName: data.machineName,
    lastPingAt: now,
    ipHash: data.ipHash,
    monthlySpendUsd: spend,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
  };
  memoryHeartbeats.set(key, record);
  return record;
}

export async function getLatestHeartbeatOp(): Promise<DBAgentHeartbeat | null> {
  if (isDatabaseConfigured()) {
    try {
      const hb = await prisma.agentHeartbeat.findFirst({
        orderBy: { lastPingAt: "desc" },
      });
      if (hb) {
        return {
          id: hb.id,
          machineName: hb.machineName,
          lastPingAt: hb.lastPingAt,
          ipHash: hb.ipHash,
          monthlySpendUsd: Number(hb.monthlySpendUsd),
          createdAt: hb.createdAt,
          updatedAt: hb.updatedAt,
        };
      }
    } catch {}
  }

  const list = Array.from(memoryHeartbeats.values()).sort(
    (a, b) => b.lastPingAt.getTime() - a.lastPingAt.getTime()
  );
  return list[0] || null;
}

export async function createAgentLogOp(data: {
  interactionId: string;
  previousInteractionId?: string | null;
  agentName: string;
  thinkingLevel?: "low" | "medium" | "high" | string;
  eventTrigger: string;
  actionSummary: string;
  outputPayloadJson?: any;
  tokensInput?: number;
  tokensOutput?: number;
  costUsd?: number;
  status?: "SUCCESS" | "ERROR" | "AWAITING_APPROVAL" | string;
}): Promise<DBAgentLog> {
  const logId = `log_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
  const cost =
    typeof data.costUsd === "number"
      ? data.costUsd
      : Number(
          (
            (Number(data.tokensInput) || 0) * 0.00000075 +
            (Number(data.tokensOutput) || 0) * 0.00000375
          ).toFixed(6)
        );

  const record: DBAgentLog = {
    id: logId,
    interactionId: data.interactionId,
    previousInteractionId: data.previousInteractionId || null,
    agentName: data.agentName,
    thinkingLevel: data.thinkingLevel || "low",
    eventTrigger: data.eventTrigger,
    actionSummary: data.actionSummary,
    outputPayloadJson: data.outputPayloadJson || null,
    tokensInput: Number(data.tokensInput) || 0,
    tokensOutput: Number(data.tokensOutput) || 0,
    costUsd: cost,
    status: data.status || "SUCCESS",
    createdAt: new Date(),
  };

  if (isDatabaseConfigured()) {
    try {
      const created = await prisma.agentLog.create({
        data: {
          id: record.id,
          interactionId: record.interactionId,
          previousInteractionId: record.previousInteractionId,
          agentName: record.agentName,
          thinkingLevel: record.thinkingLevel,
          eventTrigger: record.eventTrigger,
          actionSummary: record.actionSummary,
          outputPayloadJson: record.outputPayloadJson,
          tokensInput: record.tokensInput,
          tokensOutput: record.tokensOutput,
          costUsd: record.costUsd,
          status: record.status,
        },
      });
      return {
        id: created.id,
        interactionId: created.interactionId,
        previousInteractionId: created.previousInteractionId,
        agentName: created.agentName,
        thinkingLevel: created.thinkingLevel,
        eventTrigger: created.eventTrigger,
        actionSummary: created.actionSummary,
        outputPayloadJson: created.outputPayloadJson,
        tokensInput: created.tokensInput,
        tokensOutput: created.tokensOutput,
        costUsd: Number(created.costUsd),
        status: created.status,
        createdAt: created.createdAt,
      };
    } catch {}
  }

  memoryLogs.set(logId, record);
  return record;
}

export async function listRecentLogsOp(limit: number = 50): Promise<DBAgentLog[]> {
  if (isDatabaseConfigured()) {
    try {
      const records = await prisma.agentLog.findMany({
        orderBy: { createdAt: "desc" },
        take: limit,
      });
      return records.map((r: any) => ({
        id: r.id,
        interactionId: r.interactionId,
        previousInteractionId: r.previousInteractionId,
        agentName: r.agentName,
        thinkingLevel: r.thinkingLevel,
        eventTrigger: r.eventTrigger,
        actionSummary: r.actionSummary,
        outputPayloadJson: r.outputPayloadJson,
        tokensInput: r.tokensInput,
        tokensOutput: r.tokensOutput,
        costUsd: Number(r.costUsd),
        status: r.status,
        createdAt: r.createdAt,
      }));
    } catch {}
  }

  return Array.from(memoryLogs.values())
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, limit);
}

export async function getMonthlySpendUsdOp(date: Date = new Date()): Promise<number> {
  const startOfMonth = new Date(date.getFullYear(), date.getMonth(), 1);
  const endOfMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);

  if (isDatabaseConfigured()) {
    try {
      const result = await prisma.agentLog.aggregate({
        where: { createdAt: { gte: startOfMonth, lte: endOfMonth } },
        _sum: { costUsd: true },
      });
      return Number(result._sum.costUsd || 0);
    } catch {}
  }

  let sum = 0;
  for (const log of memoryLogs.values()) {
    if (log.createdAt >= startOfMonth && log.createdAt <= endOfMonth) {
      sum += log.costUsd;
    }
  }
  return Number(sum.toFixed(6));
}

export async function createApprovalOp(data: {
  agentName: string;
  actionType: "EMAIL_DISPATCH" | "SALES_PROPOSAL" | "GITHUB_PR" | string;
  title: string;
  description: string;
  payloadJson: any;
}): Promise<DBAgentApproval> {
  const approvalId = `app_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
  const now = new Date();
  const record: DBAgentApproval = {
    id: approvalId,
    agentName: data.agentName,
    actionType: data.actionType,
    title: data.title,
    description: data.description,
    payloadJson: data.payloadJson,
    status: "PENDING",
    decidedAt: null,
    executedByLocalPc: false,
    createdAt: now,
    updatedAt: now,
  };

  if (isDatabaseConfigured()) {
    try {
      const created = await prisma.agentApproval.create({
        data: {
          id: record.id,
          agentName: record.agentName,
          actionType: record.actionType,
          title: record.title,
          description: record.description,
          payloadJson: record.payloadJson,
          status: "PENDING",
        },
      });
      return {
        id: created.id,
        agentName: created.agentName,
        actionType: created.actionType,
        title: created.title,
        description: created.description,
        payloadJson: created.payloadJson,
        status: created.status,
        decidedAt: created.decidedAt,
        executedByLocalPc: created.executedByLocalPc,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      };
    } catch {}
  }

  memoryApprovals.set(approvalId, record);
  return record;
}

export async function getPendingApprovalsOp(): Promise<DBAgentApproval[]> {
  if (isDatabaseConfigured()) {
    try {
      const records = await prisma.agentApproval.findMany({
        where: { status: "PENDING" },
        orderBy: { createdAt: "desc" },
      });
      return records.map((r: any) => ({
        id: r.id,
        agentName: r.agentName,
        actionType: r.actionType,
        title: r.title,
        description: r.description,
        payloadJson: r.payloadJson,
        status: r.status,
        decidedAt: r.decidedAt,
        executedByLocalPc: r.executedByLocalPc,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }));
    } catch {}
  }

  return Array.from(memoryApprovals.values())
    .filter((a) => a.status === "PENDING")
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export async function getApprovalByIdOp(id: string): Promise<DBAgentApproval | null> {
  if (isDatabaseConfigured()) {
    try {
      const r = await prisma.agentApproval.findUnique({ where: { id } });
      if (r) {
        return {
          id: r.id,
          agentName: r.agentName,
          actionType: r.actionType,
          title: r.title,
          description: r.description,
          payloadJson: r.payloadJson,
          status: r.status,
          decidedAt: r.decidedAt,
          executedByLocalPc: r.executedByLocalPc,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        };
      }
    } catch {}
  }

  return memoryApprovals.get(id) || null;
}

export async function updateApprovalStatusOp(
  id: string,
  status: "APPROVED" | "REJECTED" | "PENDING",
  decidedAt: Date = new Date()
): Promise<DBAgentApproval | null> {
  if (isDatabaseConfigured()) {
    try {
      const updated = await prisma.agentApproval.update({
        where: { id },
        data: { status, decidedAt },
      });
      return {
        id: updated.id,
        agentName: updated.agentName,
        actionType: updated.actionType,
        title: updated.title,
        description: updated.description,
        payloadJson: updated.payloadJson,
        status: updated.status,
        decidedAt: updated.decidedAt,
        executedByLocalPc: updated.executedByLocalPc,
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
      };
    } catch {}
  }

  const existing = memoryApprovals.get(id);
  if (!existing) return null;
  const updated: DBAgentApproval = {
    ...existing,
    status,
    decidedAt,
    updatedAt: new Date(),
  };
  memoryApprovals.set(id, updated);
  return updated;
}

export async function getDecisionsOp(limit: number = 50): Promise<DBAgentApproval[]> {
  if (isDatabaseConfigured()) {
    try {
      const records = await prisma.agentApproval.findMany({
        where: { status: { in: ["APPROVED", "REJECTED"] } },
        orderBy: { decidedAt: "desc" },
        take: limit,
      });
      return records.map((r: any) => ({
        id: r.id,
        agentName: r.agentName,
        actionType: r.actionType,
        title: r.title,
        description: r.description,
        payloadJson: r.payloadJson,
        status: r.status,
        decidedAt: r.decidedAt,
        executedByLocalPc: r.executedByLocalPc,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }));
    } catch {}
  }

  return Array.from(memoryApprovals.values())
    .filter((a) => a.status === "APPROVED" || a.status === "REJECTED")
    .sort((a, b) => (b.decidedAt?.getTime() || 0) - (a.decidedAt?.getTime() || 0))
    .slice(0, limit);
}

export async function markApprovalsExecutedOp(ids: string[]): Promise<number> {
  if (!Array.isArray(ids) || ids.length === 0) return 0;

  if (isDatabaseConfigured()) {
    try {
      const result = await prisma.agentApproval.updateMany({
        where: { id: { in: ids } },
        data: { executedByLocalPc: true, updatedAt: new Date() },
      });
      return result.count;
    } catch {}
  }

  let count = 0;
  for (const id of ids) {
    const existing = memoryApprovals.get(id);
    if (existing) {
      memoryApprovals.set(id, {
        ...existing,
        executedByLocalPc: true,
        updatedAt: new Date(),
      });
      count++;
    }
  }
  return count;
}
