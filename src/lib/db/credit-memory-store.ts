/**
 * Credit Repository Types, Bounded In-Memory Stores, and Cent Rounding Helpers
 */

import * as crypto from "node:crypto";
import { BoundedMap } from "./BoundedMap";

export interface DBCreditTransaction {
  id: string;
  userId: string;
  amount: number;
  description: string;
  referenceId?: string | null;
  createdAt: Date;
}

export type CreditTransactionRecord = DBCreditTransaction;

export interface CreditDeductionResult {
  success: boolean;
  remainingBalance: number;
  balanceAfter: number;
  duplicate?: boolean;
  error?: string;
}

export interface CreditAddResult {
  success: boolean;
  balanceAfter: number;
  duplicate?: boolean;
  error?: string;
}

export interface CreditTransactionContext {
  user?: {
    findUnique: (args: { where: { id: string } }) => Promise<{ status?: string } | null>;
  };
  creditTransaction: {
    findFirst: (args: Record<string, unknown>) => Promise<DBCreditTransaction | null>;
    create: (args: { data: Record<string, unknown> }) => Promise<DBCreditTransaction>;
  };
  creditBalance: {
    findUnique: (args: { where: { userId: string } }) => Promise<{ balance: number } | null>;
    upsert: (args: Record<string, unknown>) => Promise<{ balance: number }>;
  };
  $queryRaw: <T = unknown>(query: TemplateStringsArray, ...values: unknown[]) => Promise<T>;
}

const gCredit = globalThis as unknown as {
  __creditRepoStore?: {
    memoryBalances: BoundedMap<string, number>;
    memoryTransactions: BoundedMap<string, DBCreditTransaction[]>;
    memoryRefIds?: BoundedMap<string, Set<string>>;
  };
};
if (!gCredit.__creditRepoStore) {
  gCredit.__creditRepoStore = {
    memoryBalances: new BoundedMap<string, number>(500),
    memoryTransactions: new BoundedMap<string, DBCreditTransaction[]>(500),
    memoryRefIds: new BoundedMap<string, Set<string>>(500),
  };
}
if (!gCredit.__creditRepoStore.memoryRefIds) {
  gCredit.__creditRepoStore.memoryRefIds = new BoundedMap<string, Set<string>>(500);
}

export const memoryBalances: BoundedMap<string, number> = gCredit.__creditRepoStore.memoryBalances;
export const memoryTransactions: BoundedMap<string, DBCreditTransaction[]> =
  gCredit.__creditRepoStore.memoryTransactions;
export const memoryRefIds: BoundedMap<string, Set<string>> = gCredit.__creditRepoStore.memoryRefIds;

export function hasMemoryReferenceId(userId: string, referenceId?: string | null): boolean {
  if (!referenceId) return false;
  if (memoryRefIds.get(userId)?.has(referenceId)) return true;
  const txs = memoryTransactions.get(userId) || [];
  return txs.some((t) => t.referenceId === referenceId);
}

export function recordMemoryReferenceId(userId: string, referenceId?: string | null): void {
  if (!referenceId) return;
  let refs = memoryRefIds.get(userId);
  if (!refs) {
    refs = new Set<string>();
    memoryRefIds.set(userId, refs);
  }
  refs.add(referenceId);
}

export function roundCreditCents(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function appendMemoryTransaction(
  userId: string,
  amount: number,
  description: string,
  referenceId?: string | null
): void {
  recordMemoryReferenceId(userId, referenceId);
  const txs = memoryTransactions.get(userId) || [];
  txs.unshift({
    id: `tx_${crypto.randomBytes(6).toString("hex")}`,
    userId,
    amount,
    description,
    referenceId: referenceId || null,
    createdAt: new Date(),
  });
  memoryTransactions.set(userId, txs.slice(0, 100));
}

export function deductCreditsInMemory(
  userId: string,
  cost: number,
  defaultInitialBalance: number,
  description?: string,
  referenceId?: string
): CreditDeductionResult {
  let currentBalance = memoryBalances.get(userId);
  if (currentBalance === undefined) {
    const memUser = (globalThis as any).__userRepoStore?.inMemoryUsers?.get(userId);
    currentBalance = memUser?.status === "PENDENTE" ? 0 : defaultInitialBalance;
    memoryBalances.set(userId, currentBalance);
    if (currentBalance > 0) {
      const welcomeRef = `welcome_email_verified_${userId}`;
      const txs = memoryTransactions.get(userId) || [];
      if (!txs.some((t) => t.referenceId === welcomeRef)) {
        appendMemoryTransaction(
          userId,
          currentBalance,
          "Welcome bonus credit unlocked after email verification",
          welcomeRef
        );
      }
    }
  }

  if (referenceId && hasMemoryReferenceId(userId, referenceId)) {
    return {
      success: true,
      remainingBalance: currentBalance,
      balanceAfter: currentBalance,
      duplicate: true,
    };
  }

  if (currentBalance < cost) {
    return {
      success: false,
      remainingBalance: currentBalance,
      balanceAfter: currentBalance,
      error: "INSUFFICIENT_CREDITS",
    };
  }

  const newBalance = roundCreditCents(currentBalance - cost);
  memoryBalances.set(userId, newBalance);
  appendMemoryTransaction(
    userId,
    -cost,
    description || "Video rendering generation cost",
    referenceId || null
  );

  return { success: true, remainingBalance: newBalance, balanceAfter: newBalance };
}

export function addCreditsInMemory(
  userId: string,
  amount: number,
  defaultInitialBalance: number,
  description?: string,
  referenceId?: string
): number | CreditAddResult {
  let initialBase = defaultInitialBalance;
  const memUser = (globalThis as { __userRepoStore?: { inMemoryUsers?: Map<string, { status?: string }> } }).__userRepoStore?.inMemoryUsers?.get(userId);
  if (memUser && memUser.status === "PENDENTE") {
    initialBase = 0;
  }
  const existingMemBal = memoryBalances.get(userId);
  const txs = memoryTransactions.get(userId) || [];
  if (referenceId && hasMemoryReferenceId(userId, referenceId)) {
    return {
      success: true,
      balanceAfter: roundCreditCents(existingMemBal ?? initialBase),
      duplicate: true,
    };
  }
  if (existingMemBal === undefined && initialBase > 0) {
    const welcomeRef = `welcome_email_verified_${userId}`;
    if (!txs.some((t) => t.referenceId === welcomeRef)) {
      appendMemoryTransaction(
        userId,
        initialBase,
        "Welcome bonus credit unlocked after email verification",
        welcomeRef
      );
    }
  }
  const current = existingMemBal ?? initialBase;
  const newBal = roundCreditCents(current + amount);
  memoryBalances.set(userId, newBal);

  appendMemoryTransaction(
    userId,
    amount,
    description || "Credit deposit / top-up",
    referenceId || null
  );
  return newBal;
}
