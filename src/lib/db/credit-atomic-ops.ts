/**
 * Prisma Atomic SQL Credit Ledger Operations (`SELECT/UPDATE ... RETURNING` with IEEE-754 Cent Rounding)
 */

import { prisma } from "./prisma";
import {
  CreditTransactionContext,
  CreditDeductionResult,
  CreditAddResult,
  roundCreditCents,
} from "./credit-memory-store";

export async function getOrSeedBalanceInDb(
  userId: string,
  defaultInitialBalance: number
): Promise<number> {
  const userRecord = (await prisma.user.findUnique({
    where: { id: userId },
  })) as { status?: string } | null;
  const initialDefault =
    userRecord?.status === "PENDENTE" ? 0 : defaultInitialBalance;

  const existingBal = await prisma.creditBalance.findUnique({
    where: { userId },
  });
  if (!existingBal && initialDefault > 0) {
    const welcomeRef = `welcome_email_verified_${userId}`;
    try {
      const existingWelcome = await prisma.creditTransaction.findFirst({
        where: { userId, referenceId: welcomeRef },
      });
      if (!existingWelcome) {
        await prisma.creditTransaction.create({
          data: {
            userId,
            amount: initialDefault,
            description:
              "Welcome bonus credit unlocked after email verification",
            referenceId: welcomeRef,
          },
        });
      }
    } catch {}
  }

  const record =
    existingBal ||
    (await prisma.creditBalance.upsert({
      where: { userId },
      update: {},
      create: { userId, balance: initialDefault },
    }));
  return roundCreditCents(Number(record?.balance ?? initialDefault));
}

export async function ensureDefaultBalanceSeededInTx(
  tx: CreditTransactionContext,
  userId: string,
  defaultInitialBalance: number
): Promise<number> {
  const userRec = await tx.user?.findUnique?.({ where: { id: userId } });
  const initialDefault =
    userRec?.status === "PENDENTE" ? 0 : defaultInitialBalance;

  const existingBal = await tx.creditBalance.findUnique({ where: { userId } });
  if (!existingBal) {
    try {
      await tx.creditBalance.upsert({
        where: { userId },
        update: {},
        create: { userId, balance: roundCreditCents(initialDefault) },
      });
    } catch (err: any) {
      if (err?.code !== "P2002") {
        throw err;
      }
    }
    if (initialDefault > 0) {
      const welcomeRef = `welcome_email_verified_${userId}`;
      const existingWelcome = await tx.creditTransaction.findFirst({
        where: { userId, referenceId: welcomeRef },
      });
      if (!existingWelcome) {
        await tx.creditTransaction.create({
          data: {
            userId,
            amount: initialDefault,
            description:
              "Welcome bonus credit unlocked after email verification",
            referenceId: welcomeRef,
          },
        });
      }
    }
  }
  return initialDefault;
}

export async function executeGrantWelcomeCreditsInDb(
  userId: string,
  grantAmount: number
): Promise<{ granted: number; balanceAfter: number; alreadyGranted: boolean }> {
  const welcomeReferenceId = `welcome_email_verified_${userId}`;

  return prisma.$transaction(
    async (tx: CreditTransactionContext) => {
      const existingTx = await tx.creditTransaction.findFirst({
        where: { userId, referenceId: welcomeReferenceId },
      });
      if (existingTx) {
        const currentRec = await tx.creditBalance.findUnique({
          where: { userId },
        });
        const currentBal = currentRec
          ? roundCreditCents(Number(currentRec.balance))
          : 0;
        return { granted: 0, balanceAfter: currentBal, alreadyGranted: true };
      }

      await tx.creditTransaction.create({
        data: {
          userId,
          amount: grantAmount,
          description:
            "Welcome bonus credit unlocked after email verification",
          referenceId: welcomeReferenceId,
        },
      });

      await tx.creditBalance.upsert({
        where: { userId },
        create: { userId, balance: 0 },
        update: {},
      });

      const updatedRows = await tx.$queryRaw<Array<{ balance: number }>>`
        UPDATE credit_balances
        SET balance = ROUND((balance + ${grantAmount})::numeric, 2)::double precision, "updatedAt" = NOW()
        WHERE "userId" = ${userId}
        RETURNING balance
      `;
      const newBal = roundCreditCents(
        Number(updatedRows?.[0]?.balance ?? grantAmount)
      );
      return {
        granted: grantAmount,
        balanceAfter: newBal,
        alreadyGranted: false,
      };
    },
    { maxWait: 5000, timeout: 10000 }
  );
}

export async function executeDeductCreditsInDb(
  userId: string,
  cost: number,
  defaultInitialBalance: number,
  description?: string,
  referenceId?: string
): Promise<CreditDeductionResult> {
  try {
    await prisma.user.upsert({
      where: { id: userId },
      update: {},
      create: { id: userId, name: "Creator", role: "CREATOR" },
    });
  } catch {}

  return prisma.$transaction(
    async (tx: CreditTransactionContext) => {
      if (referenceId) {
        const existingTx = await tx.creditTransaction.findFirst({
          where: { userId, referenceId },
        });
        if (existingTx) {
          const currentRec = await tx.creditBalance.findUnique({
            where: { userId },
          });
          const currentBal = currentRec
            ? roundCreditCents(Number(currentRec.balance))
            : 0;
          return {
            success: true,
            remainingBalance: currentBal,
            balanceAfter: currentBal,
            duplicate: true,
          };
        }
      }

      await ensureDefaultBalanceSeededInTx(tx, userId, defaultInitialBalance);

      const updatedRows = await tx.$queryRaw<Array<{ balance: number }>>`
        UPDATE credit_balances
        SET balance = ROUND((balance - ${cost})::numeric, 2)::double precision, "updatedAt" = NOW()
        WHERE "userId" = ${userId} AND ROUND(balance::numeric, 2) >= ${cost}::numeric
        RETURNING balance
      `;

      if (!updatedRows || updatedRows.length === 0) {
        const currentRec = await tx.creditBalance.findUnique({
          where: { userId },
        });
        const currentBal = currentRec
          ? roundCreditCents(Number(currentRec.balance))
          : 0;
        return {
          success: false,
          remainingBalance: currentBal,
          balanceAfter: currentBal,
          error: "INSUFFICIENT_CREDITS",
        };
      }

      const newBal = roundCreditCents(Number(updatedRows[0].balance));
      await tx.creditTransaction.create({
        data: {
          userId,
          amount: -cost,
          description: description || "Video rendering generation cost",
          referenceId: referenceId || null,
        },
      });

      return { success: true, remainingBalance: newBal, balanceAfter: newBal };
    },
    { maxWait: 5000, timeout: 10000 }
  );
}

export async function executeAddCreditsInDb(
  userId: string,
  amount: number,
  defaultInitialBalance: number,
  description?: string,
  referenceId?: string
): Promise<number | CreditAddResult> {
  try {
    await prisma.user.upsert({
      where: { id: userId },
      update: {},
      create: { id: userId, name: "Creator", role: "CREATOR" },
    });
  } catch {}

  return prisma.$transaction(
    async (tx: CreditTransactionContext) => {
      if (referenceId) {
        const existingTx = await tx.creditTransaction.findFirst({
          where: { userId, referenceId },
        });
        if (existingTx) {
          const currentRec = await tx.creditBalance.findUnique({
            where: { userId },
          });
          const currentBal = currentRec
            ? roundCreditCents(Number(currentRec.balance))
            : 0;
          return { success: true, balanceAfter: currentBal, duplicate: true };
        }
      }

      const initialBase = await ensureDefaultBalanceSeededInTx(
        tx,
        userId,
        defaultInitialBalance
      );

      await tx.creditTransaction.create({
        data: {
          userId,
          amount,
          description: description || "Credit deposit / top-up",
          referenceId: referenceId || null,
        },
      });

      const updatedRows = await tx.$queryRaw<Array<{ balance: number }>>`
        UPDATE credit_balances
        SET balance = ROUND((balance + ${amount})::numeric, 2)::double precision, "updatedAt" = NOW()
        WHERE "userId" = ${userId}
        RETURNING balance
      `;

      if (!updatedRows || updatedRows.length === 0) {
        throw new Error(`Failed to update credit balance for user ${userId}: record not found.`);
      }

      return roundCreditCents(Number(updatedRows[0].balance));
    },
    { maxWait: 5000, timeout: 10000 }
  );
}
