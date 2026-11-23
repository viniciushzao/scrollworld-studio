/**
 * Commercial Domain Types & Bounded In-Memory Stores
 */

import { BoundedMap } from "../BoundedMap";

export interface DBProductEvent {
  id: string;
  userId?: string | null;
  userEmail?: string | null;
  companyDomain?: string | null;
  eventName: string;
  metadataJson?: any;
  processedByAgent: boolean;
  createdAt: Date;
}

export interface DBAgentHeartbeat {
  id: string;
  machineName: string;
  lastPingAt: Date;
  ipHash: string;
  monthlySpendUsd: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface DBAgentLog {
  id: string;
  interactionId: string;
  previousInteractionId?: string | null;
  agentName: string;
  thinkingLevel: "low" | "medium" | "high" | string;
  eventTrigger: string;
  actionSummary: string;
  outputPayloadJson?: any;
  tokensInput: number;
  tokensOutput: number;
  costUsd: number;
  status: "SUCCESS" | "ERROR" | "AWAITING_APPROVAL" | string;
  createdAt: Date;
}

export interface DBAgentApproval {
  id: string;
  agentName: string;
  actionType: "EMAIL_DISPATCH" | "SALES_PROPOSAL" | "GITHUB_PR" | string;
  title: string;
  description: string;
  payloadJson: any;
  status: "PENDING" | "APPROVED" | "REJECTED" | string;
  decidedAt?: Date | null;
  executedByLocalPc: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface DBCommercialSnapshot {
  id: string;
  ttvMinutes: number;
  freeToPaidRate: number;
  winRate: number;
  newMrrUsd: number;
  acvUsd: number;
  cacUsd: number;
  ltvCacRatio: number;
  fixedToolsCostUsd: number;
  updatedAt: Date;
}

export const memoryEvents = new BoundedMap<string, DBProductEvent & { _seq?: number }>(1000);
export const memoryHeartbeats = new BoundedMap<string, DBAgentHeartbeat>(50);
export const memoryLogs = new BoundedMap<string, DBAgentLog & { _seq?: number }>(1000);
export const memoryApprovals = new BoundedMap<string, DBAgentApproval & { _seq?: number }>(500);
export const memorySnapshots = new BoundedMap<string, DBCommercialSnapshot & { _seq?: number }>(200);

let storeSeq = 0;

export function nextCommercialSeq(): number {
  return ++storeSeq;
}

export function clearCommercialMemoryStores(): void {
  memoryEvents.clear();
  memoryHeartbeats.clear();
  memoryLogs.clear();
  memoryApprovals.clear();
  memorySnapshots.clear();
  storeSeq = 0;
}
