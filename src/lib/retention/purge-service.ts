/**
 * Data Retention & Sensitive Log Purge Service
 * Enforces automated purging policies for:
 * - Expired & consumed OTP codes (> 24 hours)
 * - Pipeline telemetry & execution job logs (> 14 days)
 * - External webhook delivery & audit events (> 30 days)
 * - Email delivery logs (> 60 days)
 * - Processed analytics product events (> 7 days)
 */

import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";
import { inMemoryOtpByEmail } from "@/services/email/verification-store";

export interface RetentionPurgeSummary {
  expiredOtpsPurged: number;
  jobLogsPurged: number;
  webhookEventsPurged: number;
  emailLogsPurged: number;
  productEventsPurged: number;
  analyticsEventsPurged: number;
  timestamp: string;
}

/**
 * Purges expired and consumed OTP records older than 24 hours
 */
export async function purgeExpiredOtpRecords(): Promise<number> {
  let count = 0;
  const now = new Date();
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

  // 1. Purge in-memory records
  try {
    for (const [email, record] of (inMemoryOtpByEmail as any).entries?.() || []) {
      const isExpired = new Date(record.expiresAt).getTime() < now.getTime();
      const isOldConsumed =
        record.consumedAt &&
        new Date(record.createdAt).getTime() < oneDayAgo.getTime();

      if (isExpired || isOldConsumed) {
        inMemoryOtpByEmail.delete(email);
        count++;
      }
    }
  } catch {}

  // 2. Purge PostgreSQL records
  if (isDatabaseConfigured()) {
    try {
      const res = await (prisma as any).otpVerification?.deleteMany({
        where: {
          OR: [
            { expiresAt: { lt: now } },
            {
              consumedAt: { not: null },
              createdAt: { lt: oneDayAgo },
            },
          ],
        },
      });
      if (res?.count) {
        count += res.count;
      }
    } catch {}
  }

  return count;
}

/**
 * Purges pipeline job logs older than the retention threshold (default: 14 days)
 */
export async function purgeOldJobLogs(retentionDays = 14): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  const threshold = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

  try {
    const res = await (prisma as any).jobLog?.deleteMany({
      where: {
        timestamp: { lt: threshold },
      },
    });
    return res?.count || 0;
  } catch {
    return 0;
  }
}

/**
 * Purges processed external webhook events older than retention threshold (default: 30 days)
 */
export async function purgeOldWebhookEvents(retentionDays = 30): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  const threshold = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

  try {
    const res = await (prisma as any).webhookEvent?.deleteMany({
      where: {
        status: { in: ["PROCESSED", "FAILED"] },
        createdAt: { lt: threshold },
      },
    });
    return res?.count || 0;
  } catch {
    return 0;
  }
}

/**
 * Purges email delivery logs older than retention threshold (default: 60 days)
 */
export async function purgeOldEmailDeliveryLogs(retentionDays = 60): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  const threshold = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

  try {
    const res = await (prisma as any).emailDeliveryLog?.deleteMany({
      where: {
        createdAt: { lt: threshold },
      },
    });
    return res?.count || 0;
  } catch {
    return 0;
  }
}

/**
 * Purges processed product queue events older than retention threshold (default: 7 days)
 */
export async function purgeProcessedProductEvents(retentionDays = 7): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  const threshold = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

  try {
    const res = await (prisma as any).productEventQueue?.deleteMany({
      where: {
        processedByAgent: true,
        createdAt: { lt: threshold },
      },
    });
    return res?.count || 0;
  } catch {
    return 0;
  }
}

/**
 * Purges analytics events older than retention threshold (default: 90 days)
 */
export async function purgeOldAnalyticsEvents(retentionDays = 90): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  const threshold = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

  try {
    const res = await (prisma as any).analyticsEvent?.deleteMany({
      where: {
        createdAt: { lt: threshold },
      },
    });
    return res?.count || 0;
  } catch {
    return 0;
  }
}

/**
 * Runs a complete retention purge cycle across all tables
 */
export async function executeCompleteRetentionPurge(): Promise<RetentionPurgeSummary> {
  const [
    expiredOtpsPurged,
    jobLogsPurged,
    webhookEventsPurged,
    emailLogsPurged,
    productEventsPurged,
    analyticsEventsPurged,
  ] = await Promise.all([
    purgeExpiredOtpRecords(),
    purgeOldJobLogs(14),
    purgeOldWebhookEvents(30),
    purgeOldEmailDeliveryLogs(60),
    purgeProcessedProductEvents(7),
    purgeOldAnalyticsEvents(90),
  ]);

  return {
    expiredOtpsPurged,
    jobLogsPurged,
    webhookEventsPurged,
    emailLogsPurged,
    productEventsPurged,
    analyticsEventsPurged,
    timestamp: new Date().toISOString(),
  };
}
