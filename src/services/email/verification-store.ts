/**
 * Email Verification Persistence Store, Rate Limits & Configuration Helpers
 */

import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";
import { BoundedMap } from "@/lib/db/BoundedMap";
import {
  EmailDeliveryLog,
  OtpVerificationRecord,
} from "@/types/email-verification.types";

export interface PrismaExtendedClient {
  $transaction?: <T>(fn: (tx: PrismaExtendedClient) => Promise<T>) => Promise<T>;
  user?: {
    update: (args: Record<string, unknown>) => Promise<unknown>;
  };
  otpVerification?: {
    findFirst: (args: Record<string, unknown>) => Promise<{
      id: string;
      userId: string;
      email: string;
      codeHash: string;
      attempts: number;
      maxAttempts: number;
      expiresAt: Date;
      lastSentAt: Date;
      consumedAt: Date | null;
      createdAt: Date;
    } | null>;
    findUnique: (args: Record<string, unknown>) => Promise<{
      id: string;
      userId?: string;
      email?: string;
      codeHash?: string;
      attempts?: number;
      maxAttempts?: number;
      expiresAt?: Date;
      lastSentAt?: Date;
      consumedAt?: Date | null;
      createdAt?: Date;
    } | null>;
    create: (args: Record<string, unknown>) => Promise<unknown>;
    update: (args: Record<string, unknown>) => Promise<{
      id?: string;
      attempts?: number;
      consumedAt?: Date | null;
    } | unknown>;
  };
  emailDeliveryLog?: {
    findUnique: (args: Record<string, unknown>) => Promise<{
      id: string;
      userId: string;
      email: string;
      brevoMessageId: string;
      templateOrSubject: string;
      status: string;
      rawWebhookPayload?: unknown;
      errorReason?: string | null;
      createdAt: Date;
      updatedAt: Date;
    } | null>;
    create: (args: Record<string, unknown>) => Promise<unknown>;
    upsert: (args: Record<string, unknown>) => Promise<unknown>;
  };
}

interface GlobalEmailVerificationStore {
  otpByEmail?: BoundedMap<string, OtpVerificationRecord>;
  resendHistory?: BoundedMap<string, number[]>;
  deliveryLogs?: BoundedMap<string, EmailDeliveryLog>;
  suppressedEmails?: Set<string>;
  activationDurationsSeconds?: number[];
}

const gVerification = globalThis as unknown as {
  __emailVerificationStore?: GlobalEmailVerificationStore;
};

if (!gVerification.__emailVerificationStore) {
  gVerification.__emailVerificationStore = {};
}

export const extPrisma = prisma as unknown as PrismaExtendedClient;

export const inMemoryOtpByEmail: BoundedMap<string, OtpVerificationRecord> =
  gVerification.__emailVerificationStore.otpByEmail ||
  (gVerification.__emailVerificationStore.otpByEmail = new BoundedMap<string, OtpVerificationRecord>(500));

export const inMemoryResendHistory: BoundedMap<string, number[]> =
  gVerification.__emailVerificationStore.resendHistory ||
  (gVerification.__emailVerificationStore.resendHistory = new BoundedMap<string, number[]>(500));

export const inMemoryDeliveryLogs: BoundedMap<string, EmailDeliveryLog> =
  gVerification.__emailVerificationStore.deliveryLogs ||
  (gVerification.__emailVerificationStore.deliveryLogs = new BoundedMap<string, EmailDeliveryLog>(500));

export const suppressedEmails: Set<string> =
  gVerification.__emailVerificationStore.suppressedEmails ||
  (gVerification.__emailVerificationStore.suppressedEmails = new Set<string>());

export const activationDurationsSeconds: number[] =
  gVerification.__emailVerificationStore.activationDurationsSeconds ||
  (gVerification.__emailVerificationStore.activationDurationsSeconds = []);

export function getOtpTtlMinutes(): number {
  const raw = Number(process.env.OTP_TTL_MINUTES);
  return Number.isFinite(raw) && raw > 0 ? raw : 15;
}

export function getOtpMaxAttempts(): number {
  const raw = Number(process.env.OTP_MAX_ATTEMPTS);
  return Number.isFinite(raw) && raw > 0 ? raw : 5;
}

export function getResendCooldownSeconds(): number {
  const raw = Number(process.env.OTP_RESEND_COOLDOWN_SECONDS);
  return Number.isFinite(raw) && raw > 0 ? raw : 60;
}

export function isEmailSuppressedInStore(email: string): boolean {
  if (!email) return false;
  return suppressedEmails.has(email.toLowerCase().trim());
}

export function suppressEmailInStore(email: string): void {
  if (!email) return;
  suppressedEmails.add(email.toLowerCase().trim());
}

export async function findLatestOtpRecordInStore(
  email: string
): Promise<OtpVerificationRecord | null> {
  const normalizedEmail = email.toLowerCase().trim();

  if (isDatabaseConfigured()) {
    try {
      const dbRec = await extPrisma.otpVerification?.findFirst({
        where: { email: normalizedEmail },
        orderBy: { createdAt: "desc" },
      });
      if (dbRec) {
        const mapped: OtpVerificationRecord = {
          id: dbRec.id,
          userId: dbRec.userId,
          email: dbRec.email,
          codeHash: dbRec.codeHash,
          attempts: dbRec.attempts,
          maxAttempts: dbRec.maxAttempts,
          expiresAt: dbRec.expiresAt,
          lastSentAt: dbRec.lastSentAt,
          consumedAt: dbRec.consumedAt,
          createdAt: dbRec.createdAt,
        };
        inMemoryOtpByEmail.set(normalizedEmail, mapped);
        return mapped;
      }
    } catch {}
  }

  return inMemoryOtpByEmail.get(normalizedEmail) || null;
}

export async function saveOtpRecordInStore(record: OtpVerificationRecord): Promise<void> {
  if (isDatabaseConfigured()) {
    try {
      await extPrisma.otpVerification?.create({
        data: {
          id: record.id,
          userId: record.userId,
          email: record.email,
          codeHash: record.codeHash,
          attempts: record.attempts,
          maxAttempts: record.maxAttempts,
          expiresAt: record.expiresAt,
          lastSentAt: record.lastSentAt,
          consumedAt: null,
          createdAt: record.createdAt,
        },
      });
    } catch {}
  }

  inMemoryOtpByEmail.set(record.email, record);
}

export async function saveInitialDeliveryLogInStore(deliveryLog: EmailDeliveryLog): Promise<void> {
  inMemoryDeliveryLogs.set(deliveryLog.brevoMessageId, deliveryLog);

  if (isDatabaseConfigured()) {
    try {
      await extPrisma.emailDeliveryLog?.create({
        data: {
          id: deliveryLog.id,
          userId: deliveryLog.userId,
          email: deliveryLog.email,
          brevoMessageId: deliveryLog.brevoMessageId,
          templateOrSubject: deliveryLog.templateOrSubject,
          status: deliveryLog.status,
          errorReason: deliveryLog.errorReason,
        },
      });
    } catch {}
  }
}

export function clearEmailVerificationMemoryStore(): void {
  inMemoryOtpByEmail.clear();
  inMemoryResendHistory.clear();
  inMemoryDeliveryLogs.clear();
  suppressedEmails.clear();
  activationDurationsSeconds.length = 0;
}
