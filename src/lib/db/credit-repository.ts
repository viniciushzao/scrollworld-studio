/**
 * Credit Repository with Atomic Deduction & Financial Integrity (ADR-003)
 *
 * Enforces SPEC.md Welcome Credit Rules:
 * - `DEFAULT_INITIAL_BALANCE = 2.00` (US$ 2,00)
 * - Users with status === 'PENDENTE' start at US$ 0,00 (`initializePendingBalance`)
 * - Upon OTP email verification (`status: 'ATIVO'`), `grantWelcomeCreditsIdempotent` releases US$ 2,00 exactly once.
 */

import { prisma, isDatabaseConfigured } from "./prisma";
import {
  DBCreditTransaction,
  CreditTransactionRecord,
  CreditDeductionResult,
  CreditAddResult,
  CreditTransactionContext,
  memoryBalances,
  memoryTransactions,
  memoryRefIds,
  hasMemoryReferenceId,
  recordMemoryReferenceId,
  roundCreditCents,
  appendMemoryTransaction,
  deductCreditsInMemory,
  addCreditsInMemory,
} from "./credit-memory-store";
import {
  getOrSeedBalanceInDb,
  executeGrantWelcomeCreditsInDb,
  executeDeductCreditsInDb,
  executeAddCreditsInDb,
} from "./credit-atomic-ops";

export type {
  DBCreditTransaction,
  CreditTransactionRecord,
  CreditDeductionResult,
  CreditAddResult,
  CreditTransactionContext,
};

export class CreditRepository {
  public static readonly DEFAULT_INITIAL_BALANCE = 2.00;

  public static roundCents(value: number): number {
    return roundCreditCents(value);
  }

  public static async initializePendingBalance(userId: string): Promise<number> {
    if (!userId || userId.startsWith("guest")) return 0;

    if (isDatabaseConfigured()) {
      try {
        await prisma.creditBalance.upsert({
          where: { userId },
          update: { balance: 0 },
          create: { userId, balance: 0 },
        });
      } catch {}
    }

    memoryBalances.set(userId, 0);
    return 0;
  }

  public static async grantWelcomeCreditsIdempotent(
    userId: string
  ): Promise<{ granted: number; balanceAfter: number; alreadyGranted: boolean }> {
    const welcomeReferenceId = `welcome_email_verified_${userId}`;
    const grantAmount = CreditRepository.DEFAULT_INITIAL_BALANCE;

    const txs = memoryTransactions.get(userId) || [];
    if (txs.some((t) => t.referenceId === welcomeReferenceId)) {
      const currentBal = await this.getBalance(userId);
      return { granted: 0, balanceAfter: currentBal, alreadyGranted: true };
    }

    if (isDatabaseConfigured()) {
      try {
        const result = await executeGrantWelcomeCreditsInDb(userId, grantAmount);
        memoryBalances.set(userId, result.balanceAfter);
        return result;
      } catch (err: unknown) {
        const errObj = err as { code?: string };
        if (errObj?.code === "P2002") {
          const currentBal = await this.getBalance(userId);
          return { granted: 0, balanceAfter: currentBal, alreadyGranted: true };
        }
        if (process.env.NODE_ENV === "production") {
          throw err;
        }
      }
    }

    const current = memoryBalances.get(userId) ?? 0;
    const newBal = CreditRepository.roundCents(current + grantAmount);
    memoryBalances.set(userId, newBal);
    appendMemoryTransaction(
      userId,
      grantAmount,
      "Welcome bonus credit unlocked after email verification",
      welcomeReferenceId
    );

    return { granted: grantAmount, balanceAfter: newBal, alreadyGranted: false };
  }

  public static async deductCreditsAtomic(
    userId: string,
    amountUsd: number,
    description?: string,
    referenceId?: string
  ): Promise<CreditDeductionResult> {
    if (!userId || userId.startsWith("guest")) {
      return {
        success: false,
        remainingBalance: 0,
        balanceAfter: 0,
        error: "AUTH_REQUIRED_FOR_CREDITS",
      };
    }

    const cost = Math.max(0, CreditRepository.roundCents(amountUsd));
    if (cost === 0) {
      try {
        const current = await this.getBalance(userId);
        return { success: true, remainingBalance: current, balanceAfter: current };
      } catch {
        return {
          success: false,
          remainingBalance: 0,
          balanceAfter: 0,
          error: "Database unavailable",
        };
      }
    }

    if (isDatabaseConfigured()) {
      try {
        const result = await executeDeductCreditsInDb(
          userId,
          cost,
          CreditRepository.DEFAULT_INITIAL_BALANCE,
          description,
          referenceId
        );
        if (process.env.NODE_ENV !== "production" && result.success) {
          memoryBalances.set(userId, result.remainingBalance);
          recordMemoryReferenceId(userId, referenceId);
        }
        return result;
      } catch (err: unknown) {
        const errObj = err as { code?: string };
        if (errObj?.code === "P2002" && referenceId) {
          try {
            const currentBal = await this.getBalance(userId);
            return {
              success: true,
              remainingBalance: currentBal,
              balanceAfter: currentBal,
              duplicate: true,
            };
          } catch {
            return {
              success: true,
              remainingBalance: 0,
              balanceAfter: 0,
              duplicate: true,
            };
          }
        }
        if (process.env.NODE_ENV === "production") {
          console.error("[CreditRepository.deductCreditsAtomic] Production DB failure:", err);
          return {
            success: false,
            remainingBalance: 0,
            balanceAfter: 0,
            error: "Database unavailable",
          };
        }
        console.warn("[CreditRepository.deductCreditsAtomic] DB unavailable, using memory store fallback:", err);
      }
    }

    return deductCreditsInMemory(
      userId,
      cost,
      CreditRepository.DEFAULT_INITIAL_BALANCE,
      description,
      referenceId
    );
  }

  public static async getBalance(userId: string): Promise<number> {
    if (!userId || userId.startsWith("guest")) return 0;

    if (isDatabaseConfigured()) {
      try {
        const bal = await getOrSeedBalanceInDb(
          userId,
          CreditRepository.DEFAULT_INITIAL_BALANCE
        );
        if (process.env.NODE_ENV !== "production") {
          memoryBalances.set(userId, bal);
        }
        return bal;
      } catch {
        if (process.env.NODE_ENV === "production") {
          throw new Error("Database unavailable");
        }
      }
    }

    let memBalance = memoryBalances.get(userId);
    if (memBalance === undefined) {
      const memUser = (globalThis as unknown as {
        __userRepoStore?: { inMemoryUsers?: Map<string, { status?: string }> };
      }).__userRepoStore?.inMemoryUsers?.get(userId);
      memBalance =
        memUser?.status === "PENDENTE" ? 0 : CreditRepository.DEFAULT_INITIAL_BALANCE;
      memoryBalances.set(userId, memBalance);
      if (memBalance > 0) {
        const welcomeRef = `welcome_email_verified_${userId}`;
        const txs = memoryTransactions.get(userId) || [];
        if (!txs.some((t) => t.referenceId === welcomeRef)) {
          appendMemoryTransaction(
            userId,
            memBalance,
            "Welcome bonus credit unlocked after email verification",
            welcomeRef
          );
        }
      }
    }
    return CreditRepository.roundCents(memBalance);
  }

  public static async addCredits(
    userId: string,
    amountUsd: number,
    description?: string,
    referenceId?: string
  ): Promise<number | CreditAddResult> {
    if (!userId || userId.startsWith("guest")) {
      throw new Error("Cannot add credits to an unauthenticated guest account");
    }

    const amount = Math.max(0, CreditRepository.roundCents(amountUsd));
    if (amount === 0) {
      return this.getBalance(userId);
    }

    if (referenceId) {
      if (isDatabaseConfigured()) {
        try {
          const existingTx = await prisma.creditTransaction.findFirst({
            where: { userId, referenceId },
          });
          if (existingTx) {
            const currentBalance = await this.getBalance(userId);
            return { success: true, balanceAfter: currentBalance, duplicate: true };
          }
        } catch {
          if (process.env.NODE_ENV === "production") {
            throw new Error("Database unavailable");
          }
        }
      } else {
        if (hasMemoryReferenceId(userId, referenceId)) {
          const memUser = (globalThis as { __userRepoStore?: { inMemoryUsers?: Map<string, { status?: string }> } }).__userRepoStore?.inMemoryUsers?.get(userId);
          const fallbackDefault = memUser?.status === "PENDENTE" ? 0 : CreditRepository.DEFAULT_INITIAL_BALANCE;
          const currentBalance = CreditRepository.roundCents(
            memoryBalances.get(userId) ?? fallbackDefault
          );
          return { success: true, balanceAfter: currentBalance, duplicate: true };
        }
      }
    }

    if (isDatabaseConfigured()) {
      try {
        const result = await executeAddCreditsInDb(
          userId,
          amount,
          CreditRepository.DEFAULT_INITIAL_BALANCE,
          description,
          referenceId
        );

        if (typeof result === "object" && result.duplicate) {
          return result;
        }

        const newBal = CreditRepository.roundCents(Number(result));
        if (process.env.NODE_ENV !== "production") {
          memoryBalances.set(userId, newBal);
          recordMemoryReferenceId(userId, referenceId);
        }
        return newBal;
      } catch (err: unknown) {
        const errObj = err as { code?: string };
        if (errObj?.code === "P2002") {
          const currentBal = await this.getBalance(userId);
          return { success: true, balanceAfter: currentBal, duplicate: true };
        }
        if (process.env.NODE_ENV === "production") {
          console.error("[CreditRepository.addCredits] Production DB failure:", err);
          throw new Error("Database unavailable: credit addition failed");
        }
        console.warn("[CreditRepository.addCredits] DB unavailable, using memory store fallback:", err);
      }
    }

    return addCreditsInMemory(
      userId,
      amount,
      CreditRepository.DEFAULT_INITIAL_BALANCE,
      description,
      referenceId
    );
  }

  public static async getTransactions(
    userId: string,
    limit: number = 20
  ): Promise<DBCreditTransaction[]> {
    if (!userId || userId.startsWith("guest")) return [];

    if (isDatabaseConfigured()) {
      try {
        const txs = await prisma.creditTransaction.findMany({
          where: { userId },
          orderBy: { createdAt: "desc" },
          take: Math.min(Math.max(1, limit), 100),
        });
        return txs as DBCreditTransaction[];
      } catch (err) {
        if (process.env.NODE_ENV === "production") {
          throw new Error(`Failed to load transactions: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }

    const list = memoryTransactions.get(userId) || [];
    return list.slice(0, limit);
  }

  public static async recordFailedTransaction(
    userId: string,
    description: string,
    referenceId?: string
  ): Promise<void> {
    const auditRef = referenceId ? `failed_${referenceId}_${Date.now()}` : null;
    if (isDatabaseConfigured()) {
      try {
        await prisma.creditTransaction.create({
          data: {
            userId,
            amount: 0,
            description,
            referenceId: auditRef,
          },
        });
        return;
      } catch {}
    }

    appendMemoryTransaction(userId, 0, description, auditRef);
  }

  public static clearInMemory(): void {
    memoryBalances.clear();
    memoryTransactions.clear();
    memoryRefIds.clear();
  }
}

export const deductCreditsAtomic = CreditRepository.deductCreditsAtomic.bind(CreditRepository);
export default CreditRepository;
