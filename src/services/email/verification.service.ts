/**
 * Email Verification & Transactional Lifecycle Service
 *
 * Implements SPEC.md & AGENTS.md requirements:
 * 1. OTP issuance with 15-minute TTL (900s), HMAC-SHA256 hashing, and 60-second resend cooldown.
 * 2. Max 5 resend requests per hour per email.
 * 3. Constant-time verification (`verifyOtpCode`) with max 5 attempts brute-force lock (`HTTP 429`).
 * 4. State transition `PENDENTE` -> `ATIVO` and idempotent release of US$ 2.00 welcome credits.
 * 5. Brevo Webhook processing (`delivered`, `opened`, `soft_bounce`, `hard_bounce`, `spam`) + suppression list.
 * 6. Deliverability health metrics (`getEmailHealthMetrics`).
 */

import * as crypto from "node:crypto";
import { isDatabaseConfigured } from "@/lib/db/prisma";
import { UserRepository } from "@/lib/db/user-repository";
import {
  BrevoWebhookPayload,
  EmailDeliveryLog,
  EmailDeliveryStatus,
  EmailHealthMetrics,
  IssueOtpResult,
  OtpVerificationRecord,
  VerifyOtpResult,
} from "@/types/email-verification.types";
import {
  generateOtpCode,
  hashOtpCode,
  verifySecretTokenTimingSafe,
} from "./otp-crypto.service";
import { BrevoEmailProvider } from "./brevo.provider";
import {
  extPrisma,
  inMemoryOtpByEmail,
  inMemoryResendHistory,
  getOtpTtlMinutes,
  getOtpMaxAttempts,
  getResendCooldownSeconds,
  isEmailSuppressedInStore,
  suppressEmailInStore,
  findLatestOtpRecordInStore,
  saveOtpRecordInStore,
  saveInitialDeliveryLogInStore,
  clearEmailVerificationMemoryStore,
} from "./verification-store";
import { executeVerifyCodeAndActivateUser } from "./otp-verifier";
import {
  executeProcessBrevoWebhook,
  computeDeliverabilityHealthMetrics,
} from "./brevo-webhook-processor";

export class EmailVerificationService {
  /**
   * Checks if an email is on the suppression list due to hard_bounce or spam complaint.
   */
  public static isEmailSuppressed(email: string): boolean {
    return isEmailSuppressedInStore(email);
  }

  public static suppressEmail(email: string): void {
    suppressEmailInStore(email);
  }

  /**
   * Retrieves the latest OTP verification record for an email address.
   */
  public static async getLatestOtpRecord(
    email: string
  ): Promise<OtpVerificationRecord | null> {
    return findLatestOtpRecordInStore(email);
  }

  /**
   * Issues a new 6-digit OTP code, persists its HMAC-SHA256 hash with 15m TTL,
   * and dispatches the transactional email via Brevo.
   */
  public static async issueAndSendOtp(params: {
    userId: string;
    email: string;
    name: string;
    enforceCooldown?: boolean;
  }): Promise<IssueOtpResult> {
    const normalizedEmail = params.email.toLowerCase().trim();
    const ttlMinutes = getOtpTtlMinutes();
    const expiresInSeconds = ttlMinutes * 60;
    const cooldownSeconds = getResendCooldownSeconds();
    const maxAttempts = getOtpMaxAttempts();

    // 1. Check suppression list (hard_bounce / spam)
    if (this.isEmailSuppressed(normalizedEmail)) {
      return {
        success: false,
        expiresInSeconds: 0,
        resendCooldownSeconds: cooldownSeconds,
        code: "EMAIL_SUPPRESSED",
        error:
          "Este endereço de email está bloqueado devido a falha permanente de entrega (bounce/spam).",
      };
    }

    // 2. Check if user is already verified
    const existingUser = await UserRepository.findByEmail(normalizedEmail);
    if (existingUser && existingUser.status === "ATIVO" && params.enforceCooldown) {
      return {
        success: false,
        expiresInSeconds: 0,
        resendCooldownSeconds: cooldownSeconds,
        code: "ALREADY_VERIFIED",
        error: "Este email já foi verificado e a conta está ativa.",
      };
    }

    const now = new Date();
    const existingOtp = await this.getLatestOtpRecord(normalizedEmail);

    // 3. Enforce 60-second resend cooldown when requested
    if (params.enforceCooldown && existingOtp) {
      const elapsedSeconds = Math.floor(
        (now.getTime() - existingOtp.lastSentAt.getTime()) / 1000
      );
      if (elapsedSeconds < cooldownSeconds) {
        const retryAfterSeconds = Math.max(1, cooldownSeconds - elapsedSeconds);
        return {
          success: false,
          expiresInSeconds,
          resendCooldownSeconds: cooldownSeconds,
          retryAfterSeconds,
          code: "COOLDOWN_ACTIVE",
          error: `Aguarde ${retryAfterSeconds} segundos antes de solicitar um novo código.`,
        };
      }

      const oneHourAgo = now.getTime() - 60 * 60 * 1000;
      const history = (inMemoryResendHistory.get(normalizedEmail) || []).filter(
        (ts) => ts > oneHourAgo
      );
      if (history.length >= 5) {
        return {
          success: false,
          expiresInSeconds,
          resendCooldownSeconds: cooldownSeconds,
          retryAfterSeconds: 3600,
          code: "HOURLY_LIMIT_EXCEEDED",
          error: "Limite máximo de 5 reenvios por hora atingido. Tente novamente mais tarde.",
        };
      }
      history.push(now.getTime());
      inMemoryResendHistory.set(normalizedEmail, history);
    }

    // 4. Generate 6-digit CSPRNG OTP and compute HMAC-SHA256 hash
    const plainOtpCode = generateOtpCode();
    const codeHash = hashOtpCode(plainOtpCode);
    const expiresAt = new Date(now.getTime() + expiresInSeconds * 1000);

    const record: OtpVerificationRecord = {
      id: `otp_${crypto.randomBytes(8).toString("hex")}`,
      userId: params.userId,
      email: normalizedEmail,
      codeHash,
      attempts: 0,
      maxAttempts,
      expiresAt,
      lastSentAt: now,
      consumedAt: null,
      createdAt: now,
    };

    await saveOtpRecordInStore(record);

    // 5. Dispatch email via Brevo provider
    const dispatchResult = await BrevoEmailProvider.sendVerificationOtpEmail({
      toEmail: normalizedEmail,
      toName: params.name,
      otpCode: plainOtpCode,
      ttlMinutes,
    });

    const messageId =
      dispatchResult.messageId ||
      `<brevo_${crypto.randomBytes(8).toString("hex")}@orbitflow.space>`;

    const deliveryLog: EmailDeliveryLog = {
      id: `edl_${crypto.randomBytes(8).toString("hex")}`,
      userId: params.userId,
      email: normalizedEmail,
      brevoMessageId: messageId,
      templateOrSubject: "OTP Email Verification",
      status: dispatchResult.success ? "SENT" : "ERROR",
      errorReason: dispatchResult.error || null,
      createdAt: now,
      updatedAt: now,
    };

    await saveInitialDeliveryLogInStore(deliveryLog);

    return {
      success: true,
      otpRecord: record,
      messageId,
      expiresInSeconds,
      resendCooldownSeconds: cooldownSeconds,
      code: "OTP_ISSUED",
    };
  }

  public static async issueOtpForUser(params: {
    userId: string;
    email: string;
    name: string;
  }): Promise<IssueOtpResult> {
    return this.issueAndSendOtp({
      ...params,
      enforceCooldown: false,
    });
  }

  public static async resendOtpCode(params: {
    email: string;
    userId?: string;
    name?: string;
  }): Promise<IssueOtpResult> {
    const normalizedEmail = params.email.toLowerCase().trim();
    const existingUser = await UserRepository.findByEmail(normalizedEmail);
    const existingOtp = await this.getLatestOtpRecord(normalizedEmail);
    const expiresInSeconds = getOtpTtlMinutes() * 60;
    const resendCooldownSeconds = getResendCooldownSeconds();

    // Anti-enumeration (V1.3): silently no-op for unknown, active, or blocked accounts without burning Brevo quota
    if (
      (!existingUser && !existingOtp) ||
      existingUser?.status === "ATIVO" ||
      existingUser?.status === "BLOQUEADO"
    ) {
      return {
        success: true,
        expiresInSeconds,
        resendCooldownSeconds,
        code: "OTP_ISSUED",
      };
    }

    const userId =
      params.userId ||
      existingUser?.id ||
      existingOtp?.userId ||
      `usr_${crypto.randomBytes(6).toString("hex")}`;
    const name =
      params.name ||
      existingUser?.name ||
      normalizedEmail.split("@")[0] ||
      "Creator";

    return this.issueAndSendOtp({
      userId,
      email: normalizedEmail,
      name,
      enforceCooldown: true,
    });
  }

  public static async verifyOtpCode(params: {
    email: string;
    code: string;
  }): Promise<VerifyOtpResult> {
    return this.verifyCodeAndActivateUser(params);
  }

  public static async verifyCodeAndActivateUser(params: {
    email: string;
    code: string;
  }): Promise<VerifyOtpResult> {
    return executeVerifyCodeAndActivateUser(params);
  }

  public static verifyWebhookToken(providedToken: string | null | undefined): boolean {
    const expectedSecret =
      process.env.BREVO_WEBHOOK_SECRET || process.env.INTERNAL_API_SECRET;
    if (!expectedSecret) {
      return false;
    }
    return verifySecretTokenTimingSafe(providedToken, expectedSecret);
  }

  public static async processBrevoWebhook(
    payload: BrevoWebhookPayload
  ): Promise<{
    success: boolean;
    status: EmailDeliveryStatus;
    suppressed: boolean;
  }> {
    return executeProcessBrevoWebhook(payload);
  }

  public static async getEmailHealthMetrics(): Promise<EmailHealthMetrics> {
    return computeDeliverabilityHealthMetrics();
  }

  public static async forceExpireOtpForTesting(
    email: string,
    expiredDate: Date
  ): Promise<void> {
    const normalizedEmail = email.toLowerCase().trim();
    const existing = await this.getLatestOtpRecord(normalizedEmail);
    if (!existing) return;

    const updated: OtpVerificationRecord = {
      ...existing,
      expiresAt: expiredDate,
    };
    inMemoryOtpByEmail.set(normalizedEmail, updated);

    if (isDatabaseConfigured()) {
      try {
        await extPrisma.otpVerification?.update({
          where: { id: existing.id },
          data: { expiresAt: expiredDate },
        });
      } catch {}
    }
  }

  public static async backdateLastSentAtForTesting(
    email: string,
    secondsAgo: number
  ): Promise<void> {
    const normalizedEmail = email.toLowerCase().trim();
    const existing = await this.getLatestOtpRecord(normalizedEmail);
    if (!existing) return;

    const backdated = new Date(Date.now() - secondsAgo * 1000);
    const updated: OtpVerificationRecord = {
      ...existing,
      lastSentAt: backdated,
    };
    inMemoryOtpByEmail.set(normalizedEmail, updated);

    if (isDatabaseConfigured()) {
      try {
        await extPrisma.otpVerification?.update({
          where: { id: existing.id },
          data: { lastSentAt: backdated },
        });
      } catch {}
    }
  }

  public static clearInMemory(): void {
    clearEmailVerificationMemoryStore();
  }
}

export default EmailVerificationService;
