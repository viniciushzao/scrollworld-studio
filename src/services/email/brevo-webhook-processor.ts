/**
 * Brevo Transactional Webhook Processor & Deliverability Health Metrics Aggregator
 */

import * as crypto from "node:crypto";
import { isDatabaseConfigured } from "@/lib/db/prisma";
import { UserRepository } from "@/lib/db/user-repository";
import {
  BrevoWebhookPayload,
  EmailDeliveryLog,
  EmailDeliveryStatus,
  EmailHealthMetrics,
} from "@/types/email-verification.types";
import {
  extPrisma,
  inMemoryOtpByEmail,
  inMemoryDeliveryLogs,
  suppressedEmails,
  activationDurationsSeconds,
  suppressEmailInStore,
} from "./verification-store";

// Monotonic status ranking: prevent out-of-order events from downgrading delivery state
const STATUS_RANK: Record<string, number> = {
  QUEUED: 1,
  SENT: 2,
  DELIVERED: 3,
  OPENED: 4,
  CLICKED: 5,
  SOFT_BOUNCE: 6,
  HARD_BOUNCE: 10,
  INVALID_EMAIL: 10,
  SPAM: 10,
  SPAM_COMPLAINT: 10,
  BLOCKED: 10,
  ERROR: 10,
};

export async function executeProcessBrevoWebhook(
  payload: BrevoWebhookPayload
): Promise<{
  success: boolean;
  status: EmailDeliveryStatus;
  suppressed: boolean;
}> {
  const rawEvent = String(payload.event || "").toLowerCase().trim();
  const email = String(payload.email || "").toLowerCase().trim();
  const messageId =
    String(payload["message-id"] || payload.messageId || "").trim() ||
    `<webhook_${crypto.randomBytes(6).toString("hex")}@scrollworld.studio>`;

  let mappedStatus: EmailDeliveryStatus = "SENT";
  let shouldSuppress = false;
  let shouldBlockAccount = false;

  switch (rawEvent) {
    case "request":
    case "sent":
      mappedStatus = "SENT";
      break;
    case "delivered":
      mappedStatus = "DELIVERED";
      break;
    case "opened":
    case "unique_opened":
      mappedStatus = "OPENED";
      break;
    case "soft_bounce":
    case "deferred":
      mappedStatus = "SOFT_BOUNCE";
      break;
    case "hard_bounce":
      mappedStatus = "HARD_BOUNCE";
      shouldSuppress = true;
      shouldBlockAccount = true;
      break;
    case "invalid_email":
      mappedStatus = "INVALID_EMAIL";
      shouldSuppress = true;
      shouldBlockAccount = true;
      break;
    case "spam":
    case "complaint":
      mappedStatus = "SPAM_COMPLAINT";
      shouldSuppress = true;
      shouldBlockAccount = true;
      break;
    case "blocked":
      mappedStatus = "BLOCKED";
      shouldSuppress = true;
      shouldBlockAccount = true;
      break;
    default:
      mappedStatus = "ERROR";
      break;
  }

  if (shouldSuppress && email) {
    suppressEmailInStore(email);
  }

  const user = email ? await UserRepository.findByEmail(email) : null;
  if (shouldBlockAccount && user && user.status === "PENDENTE") {
    await UserRepository.updateVerificationStatus(user.id, "BLOQUEADO", null);
  }

  const now = new Date();
  let existingLog = inMemoryDeliveryLogs.get(messageId);

  // If not found in memory, query PostgreSQL to prevent out-of-order downgrade
  if (!existingLog && isDatabaseConfigured() && extPrisma.emailDeliveryLog?.findUnique) {
    try {
      const dbLog = await extPrisma.emailDeliveryLog.findUnique({
        where: { brevoMessageId: messageId },
      });
      if (dbLog) {
        existingLog = {
          id: dbLog.id,
          userId: dbLog.userId,
          email: dbLog.email,
          brevoMessageId: dbLog.brevoMessageId,
          templateOrSubject: dbLog.templateOrSubject,
          status: dbLog.status as EmailDeliveryStatus,
          rawWebhookPayload: (dbLog.rawWebhookPayload as Record<string, unknown>) || {},
          errorReason: dbLog.errorReason,
          createdAt: dbLog.createdAt,
          updatedAt: dbLog.updatedAt,
        };
      }
    } catch {}
  }

  const currentRank = existingLog?.status ? STATUS_RANK[existingLog.status] || 0 : 0;
  const incomingRank = STATUS_RANK[mappedStatus] || 0;
  const effectiveStatus = incomingRank >= currentRank ? mappedStatus : existingLog!.status;

  const updatedLog: EmailDeliveryLog = {
    id: existingLog?.id || `edl_${crypto.randomBytes(8).toString("hex")}`,
    userId: existingLog?.userId || user?.id || "usr_webhook_external",
    email: email || existingLog?.email || "unknown@scrollworld.studio",
    brevoMessageId: messageId,
    templateOrSubject: String(
      payload.subject || existingLog?.templateOrSubject || "OTP Verification"
    ),
    status: effectiveStatus,
    rawWebhookPayload: payload as Record<string, unknown>,
    errorReason: payload.reason ? String(payload.reason) : existingLog?.errorReason || null,
    createdAt: existingLog?.createdAt || now,
    updatedAt: now,
  };

  inMemoryDeliveryLogs.set(messageId, updatedLog);

  if (isDatabaseConfigured() && user) {
    try {
      await extPrisma.emailDeliveryLog?.upsert({
        where: { brevoMessageId: messageId },
        update: {
          status: effectiveStatus,
          errorReason: updatedLog.errorReason,
          rawWebhookPayload: payload as object,
        },
        create: {
          id: updatedLog.id,
          userId: user.id,
          email: updatedLog.email,
          brevoMessageId: messageId,
          templateOrSubject: updatedLog.templateOrSubject,
          status: effectiveStatus,
          errorReason: updatedLog.errorReason,
          rawWebhookPayload: payload as object,
        },
      });
    } catch {}
  }

  return {
    success: true,
    status: mappedStatus,
    suppressed: shouldSuppress,
  };
}

export async function computeDeliverabilityHealthMetrics(): Promise<EmailHealthMetrics> {
  const logs = Array.from(inMemoryDeliveryLogs.values());
  const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
  const recentLogs = logs.filter((l) => l.createdAt.getTime() >= cutoff24h);

  const sentLast24h = recentLogs.length;
  const deliveredCount = recentLogs.filter(
    (l) => l.status === "DELIVERED" || l.status === "OPENED"
  ).length;
  const openedCount = recentLogs.filter((l) => l.status === "OPENED").length;
  const softBounceCount = recentLogs.filter((l) => l.status === "SOFT_BOUNCE").length;
  const hardBounceCount = recentLogs.filter(
    (l) => l.status === "HARD_BOUNCE" || l.status === "INVALID_EMAIL"
  ).length;
  const spamCount = recentLogs.filter((l) => l.status === "SPAM_COMPLAINT").length;

  const totalBounces = softBounceCount + hardBounceCount;
  const deliveryRatePercent =
    sentLast24h > 0 ? Number(((deliveredCount / sentLast24h) * 100).toFixed(2)) : 100;
  const bounceRatePercent =
    sentLast24h > 0 ? Number(((totalBounces / sentLast24h) * 100).toFixed(2)) : 0;

  const allOtpRecords = Array.from(inMemoryOtpByEmail.values());
  const verifiedCount = allOtpRecords.filter((r) => r.consumedAt !== null).length;
  const conversionRatePercent =
    allOtpRecords.length > 0
      ? Number(((verifiedCount / allOtpRecords.length) * 100).toFixed(2))
      : 0;

  const averageActivationTimeSeconds =
    activationDurationsSeconds.length > 0
      ? Number(
          (
            activationDurationsSeconds.reduce((acc, v) => acc + v, 0) /
            activationDurationsSeconds.length
          ).toFixed(2)
        )
      : 0;

  return {
    sentLast24h,
    deliveredCount,
    openedCount,
    softBounceCount,
    hardBounceCount,
    spamCount,
    suppressedEmailsCount: suppressedEmails.size,
    deliveryRatePercent,
    bounceRatePercent,
    conversionRatePercent,
    averageActivationTimeSeconds,
    highBounceAlert: bounceRatePercent > 2.0,
  };
}
