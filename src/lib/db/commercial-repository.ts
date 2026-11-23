/**
 * Commercial Repository with Resilient Persistence & In-Memory Fallback
 * Provides consistent CRUD access for the 5 autonomous commercial models:
 * - ProductEventQueue (product_events_queue)
 * - AgentHeartbeat (agent_heartbeat)
 * - AgentLog (agent_logs)
 * - AgentApproval (agent_approvals)
 * - CommercialMetricsSnapshot (commercial_metrics_snapshot)
 */

import {
  DBProductEvent,
  DBAgentHeartbeat,
  DBAgentLog,
  DBAgentApproval,
  DBCommercialSnapshot,
  clearCommercialMemoryStores,
} from "./commercial/types-and-memory";
import {
  createProductEventOp,
  getUnprocessedEventsOp,
  markEventsProcessedOp,
  listAllEventsOp,
} from "./commercial/event-queue-repository";
import {
  recordHeartbeatOp,
  getLatestHeartbeatOp,
  createAgentLogOp,
  listRecentLogsOp,
  getMonthlySpendUsdOp,
  createApprovalOp,
  getPendingApprovalsOp,
  getApprovalByIdOp,
  updateApprovalStatusOp,
  getDecisionsOp,
  markApprovalsExecutedOp,
} from "./commercial/agent-ops-repository";
import {
  saveSnapshotOp,
  getLatestSnapshotOp,
} from "./commercial/metrics-snapshot-repository";

export type {
  DBProductEvent,
  DBAgentHeartbeat,
  DBAgentLog,
  DBAgentApproval,
  DBCommercialSnapshot,
};

export class CommercialRepository {
  public static async createProductEvent(data: {
    userId?: string | null;
    userEmail?: string | null;
    companyDomain?: string | null;
    eventName: string;
    metadataJson?: any;
  }): Promise<DBProductEvent> {
    return createProductEventOp(data);
  }

  public static async getUnprocessedEvents(limit: number = 100): Promise<DBProductEvent[]> {
    return getUnprocessedEventsOp(limit);
  }

  public static async markEventsProcessed(ids: string[]): Promise<number> {
    return markEventsProcessedOp(ids);
  }

  public static async listAllEvents(limit: number = 500): Promise<DBProductEvent[]> {
    return listAllEventsOp(limit);
  }

  public static async recordHeartbeat(data: {
    machineName: string;
    ipHash: string;
    monthlySpendUsd?: number;
  }): Promise<DBAgentHeartbeat> {
    return recordHeartbeatOp(data);
  }

  public static async getLatestHeartbeat(): Promise<DBAgentHeartbeat | null> {
    return getLatestHeartbeatOp();
  }

  public static isHeartbeatOnline(
    heartbeat: DBAgentHeartbeat | null,
    thresholdSeconds: number = 120
  ): boolean {
    if (!heartbeat || !heartbeat.lastPingAt) return false;
    const diffMs = Date.now() - new Date(heartbeat.lastPingAt).getTime();
    return diffMs < thresholdSeconds * 1000;
  }

  public static async createAgentLog(data: {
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
    return createAgentLogOp(data);
  }

  public static async listRecentLogs(limit: number = 50): Promise<DBAgentLog[]> {
    return listRecentLogsOp(limit);
  }

  public static async getMonthlySpendUsd(date: Date = new Date()): Promise<number> {
    return getMonthlySpendUsdOp(date);
  }

  public static async createApproval(data: {
    agentName: string;
    actionType: "EMAIL_DISPATCH" | "SALES_PROPOSAL" | "GITHUB_PR" | string;
    title: string;
    description: string;
    payloadJson: any;
  }): Promise<DBAgentApproval> {
    return createApprovalOp(data);
  }

  public static async getPendingApprovals(): Promise<DBAgentApproval[]> {
    return getPendingApprovalsOp();
  }

  public static async getApprovalById(id: string): Promise<DBAgentApproval | null> {
    return getApprovalByIdOp(id);
  }

  public static async updateApprovalStatus(
    id: string,
    status: "APPROVED" | "REJECTED" | "PENDING",
    decidedAt: Date = new Date()
  ): Promise<DBAgentApproval | null> {
    return updateApprovalStatusOp(id, status, decidedAt);
  }

  public static async getDecisions(limit: number = 50): Promise<DBAgentApproval[]> {
    return getDecisionsOp(limit);
  }

  public static async markApprovalsExecuted(ids: string[]): Promise<number> {
    return markApprovalsExecutedOp(ids);
  }

  public static async saveSnapshot(data: {
    ttvMinutes: number;
    freeToPaidRate: number;
    winRate: number;
    newMrrUsd: number;
    acvUsd: number;
    cacUsd: number;
    ltvCacRatio: number;
    fixedToolsCostUsd?: number;
  }): Promise<DBCommercialSnapshot> {
    return saveSnapshotOp(data);
  }

  public static async getLatestSnapshot(): Promise<DBCommercialSnapshot | null> {
    return getLatestSnapshotOp();
  }

  public static clearMemoryStores(): void {
    clearCommercialMemoryStores();
  }
}

export default CommercialRepository;
