/**
 * Data Retention & Sensitive Log Purge Service
 * Enforces automated purging policies with bounded batches and advisory lock safety.
 */

import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";
import { logPrivacyAudit } from "@/lib/privacy/audit-log";
import { inMemoryOtpByEmail } from "@/services/email/verification-store";

const BOT_LOG_BATCH_SIZE = 5000;
const BOT_LOG_MAX_BATCHES = 50;

export interface RetentionPurgeSummary {
  expiredOtpsPurged: number;
  jobLogsPurged: number;
  webhookEventsPurged: number;
  emailLogsPurged: number;
  productEventsPurged: number;
  analyticsEventsPurged: number;
  botIncidentLogsPurged: number;
  failedModels: string[];
  skippedDueToLock?: boolean;
  timestamp: string;
}

export async function purgeExpiredOtpRecords(): Promise<number> {
  let count = 0;
  const now = new Date();
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

  try {
    for (const [email, record] of inMemoryOtpByEmail.entries()) {
      const isExpired = new Date(record.expiresAt).getTime() < now.getTime();
      const isOldConsumed =
        record.consumedAt &&
        new Date(record.createdAt).getTime() < oneDayAgo.getTime();

      if (isExpired || isOldConsumed) {
        inMemoryOtpByEmail.delete(email);
        count++;
      }
    }
  } catch (err) {
    console.error("[RetentionPurge] In-memory OTP purge error:", err);
  }

  if (isDatabaseConfigured()) {
    const res = await prisma.otpVerification.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: now } },
          { consumedAt: { not: null }, createdAt: { lt: oneDayAgo } },
        ],
      },
    });
    if (res?.count) {
      count += res.count;
    }
  }

  return count;
}

export async function purgeOldJobLogs(retentionDays = 14): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  const threshold = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  const res = await prisma.jobLog.deleteMany({
    where: { timestamp: { lt: threshold } },
  });
  return res?.count || 0;
}

export async function purgeOldWebhookEvents(retentionDays = 30): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  const threshold = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  const res = await prisma.webhookEvent.deleteMany({
    where: {
      status: { in: ["PROCESSED", "FAILED"] },
      createdAt: { lt: threshold },
    },
  });
  return res?.count || 0;
}

export async function purgeOldEmailDeliveryLogs(retentionDays = 60): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  const threshold = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  const res = await prisma.emailDeliveryLog.deleteMany({
    where: { createdAt: { lt: threshold } },
  });
  return res?.count || 0;
}

export async function purgeProcessedProductEvents(retentionDays = 7): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  const threshold = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  const res = await prisma.productEventQueue.deleteMany({
    where: {
      processedByAgent: true,
      createdAt: { lt: threshold },
    },
  });
  return res?.count || 0;
}

export async function purgeOldAnalyticsEvents(retentionDays = 90): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  const threshold = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  const res = await prisma.analyticsEvent.deleteMany({
    where: { createdAt: { lt: threshold } },
  });
  return res?.count || 0;
}

/**
 * Purges bot defense incident logs in bounded batches to avoid table locks and WAL spikes.
 */
export async function purgeOldBotIncidentLogs(retentionDays = 30): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  const safeDays =
    Number.isFinite(retentionDays) && retentionDays >= 1
      ? Math.floor(retentionDays)
      : 30;
  const threshold = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000);

  let totalDeleted = 0;
  for (let batch = 0; batch < BOT_LOG_MAX_BATCHES; batch++) {
    const rows = (await prisma.botIncidentLog.findMany({
      where: { createdAt: { lt: threshold } },
      select: { id: true },
      take: BOT_LOG_BATCH_SIZE,
    })) as Array<{ id: string }>;

    if (rows.length === 0) break;

    const res = await prisma.botIncidentLog.deleteMany({
      where: { id: { in: rows.map((r) => r.id) } },
    });
    totalDeleted += res?.count || 0;

    if (rows.length < BOT_LOG_BATCH_SIZE) break;
  }

  return totalDeleted;
}

async function runPurgeStep(
  label: string,
  fn: () => Promise<number>,
  failedModels: string[]
): Promise<number> {
  try {
    return await fn();
  } catch (err) {
    console.error(`[RetentionPurge] Failed purging ${label}:`, err);
    failedModels.push(label);
    return 0;
  }
}

export async function executeCompleteRetentionPurge(): Promise<RetentionPurgeSummary> {
  const failedModels: string[] = [];
  let lockAcquired = false;

  if (isDatabaseConfigured()) {
    try {
      const lockRows = (await prisma.$queryRawUnsafe(
        "SELECT pg_try_advisory_lock(hashtext('scrollworld_retention_purge')) AS locked"
      )) as Array<{ locked: boolean }>;
      lockAcquired = Boolean(lockRows?.[0]?.locked);
      if (!lockAcquired) {
        return {
          expiredOtpsPurged: 0,
          jobLogsPurged: 0,
          webhookEventsPurged: 0,
          emailLogsPurged: 0,
          productEventsPurged: 0,
          analyticsEventsPurged: 0,
          botIncidentLogsPurged: 0,
          failedModels: [],
          skippedDueToLock: true,
          timestamp: new Date().toISOString(),
        };
      }
    } catch (err) {
      console.error("[RetentionPurge] Failed acquiring advisory lock:", err);
    }
  }

  try {
    const expiredOtpsPurged = await runPurgeStep("OtpVerification", purgeExpiredOtpRecords, failedModels);
    const jobLogsPurged = await runPurgeStep("JobLog", () => purgeOldJobLogs(14), failedModels);
    const webhookEventsPurged = await runPurgeStep("WebhookEvent", () => purgeOldWebhookEvents(30), failedModels);
    const emailLogsPurged = await runPurgeStep("EmailDeliveryLog", () => purgeOldEmailDeliveryLogs(60), failedModels);
    const productEventsPurged = await runPurgeStep("ProductEventQueue", () => purgeProcessedProductEvents(7), failedModels);
    const analyticsEventsPurged = await runPurgeStep("AnalyticsEvent", () => purgeOldAnalyticsEvents(90), failedModels);
    const botIncidentLogsPurged = await runPurgeStep("BotIncidentLog", () => purgeOldBotIncidentLogs(30), failedModels);

    const summary: RetentionPurgeSummary = {
      expiredOtpsPurged,
      jobLogsPurged,
      webhookEventsPurged,
      emailLogsPurged,
      productEventsPurged,
      analyticsEventsPurged,
      botIncidentLogsPurged,
      failedModels,
      timestamp: new Date().toISOString(),
    };

    if (isDatabaseConfigured()) {
      await logPrivacyAudit({
        actorType: "SYSTEM",
        action: "RETENTION_PURGE",
        resource: "RetentionPurgeSummary",
        redactedMetadata: {
          expiredOtpsPurged,
          jobLogsPurged,
          webhookEventsPurged,
          emailLogsPurged,
          productEventsPurged,
          analyticsEventsPurged,
          botIncidentLogsPurged,
          failedModelsCount: failedModels.length,
        },
      }).catch((auditErr) => {
        console.error("[RetentionPurge] Failed writing LGPD audit entry:", auditErr);
      });
    }

    return summary;
  } finally {
    if (lockAcquired && isDatabaseConfigured()) {
      await prisma
        .$queryRawUnsafe("SELECT pg_advisory_unlock(hashtext('scrollworld_retention_purge'))")
        .catch(() => {});
    }
  }
}
