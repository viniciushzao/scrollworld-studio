/**
 * Brevo Transactional Email Provider (REST API v3)
 *
 * Integrates with `https://api.brevo.com/v3/smtp/email` using strict TypeScript contracts.
 * Supports deterministic transport hooks/spies (`setTransportHook`) for automated TDD suites.
 */

import * as crypto from "node:crypto";
import {
  BrevoSendEmailPayload,
  BrevoSendEmailResult,
  BrevoTransportHook,
} from "@/types/email-verification.types";
import { buildVerificationEmailTemplate } from "./email-template.builder";

const BREVO_SMTP_API_URL = "https://api.brevo.com/v3/smtp/email";

interface BrevoApiSuccessResponse {
  messageId?: string;
  messageIds?: string[];
}

interface BrevoApiErrorResponse {
  code?: string;
  message?: string;
}

export class BrevoEmailProvider {
  private static transportHook: BrevoTransportHook | null = null;
  private static sentHistory: BrevoSendEmailPayload[] = [];

  /**
   * Registers a custom transport hook/spy for deterministic testing (`tests/email-verification.spec.ts`).
   */
  public static setTransportHook(hook: BrevoTransportHook | null): void {
    this.transportHook = hook;
  }

  public static clearTransportHook(): void {
    this.transportHook = null;
  }

  public static getSentHistory(): ReadonlyArray<BrevoSendEmailPayload> {
    return this.sentHistory;
  }

  public static clearSentHistory(): void {
    this.sentHistory = [];
  }

  public static getSenderConfig(): { name: string; email: string } {
    return {
      name: process.env.BREVO_SENDER_NAME || "Orbit Flow Space",
      email: process.env.BREVO_SENDER_EMAIL || "noreply@orbitflow.space",
    };
  }

  /**
   * Dispatches a transactional email via Brevo REST API v3 (or registered transport hook).
   */
  public static async sendTransactionalEmail(
    payload: BrevoSendEmailPayload
  ): Promise<BrevoSendEmailResult> {
    // Only accumulate sent history in test environments or when a test hook is active
    if (process.env.NODE_ENV === "test" || this.transportHook !== null) {
      this.sentHistory.push(payload);
      if (this.sentHistory.length > 50) {
        this.sentHistory.shift();
      }
    }

    // 1. If a test/spy transport hook is registered, execute it deterministically
    if (this.transportHook) {
      try {
        const hookRes = await this.transportHook(payload);
        return {
          success: true,
          messageId:
            hookRes.messageId ||
            `<brevo_${crypto.randomBytes(8).toString("hex")}@orbitflow.studio>`,
          status: "SENT",
        };
      } catch (err) {
        return {
          success: false,
          messageId: "",
          status: "ERROR",
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    const apiKey = process.env.BREVO_API_KEY;
    const sender = this.getSenderConfig();

    // 2. If BREVO_API_KEY is not configured in local/dev environment, simulate local delivery
    if (!apiKey || apiKey.trim() === "" || apiKey.startsWith("xkeysib-...")) {
      if (process.env.NODE_ENV === "production") {
        return {
          success: false,
          messageId: "",
          status: "ERROR",
          error: "BREVO_API_KEY is not configured in production",
        };
      }

      const fallbackMessageId = `<dev_brevo_${crypto.randomBytes(8).toString("hex")}@orbitflow.studio>`;
      return {
        success: true,
        messageId: fallbackMessageId,
        status: "SENT",
      };
    }

    // 3. Real HTTP POST to Brevo v3 `/smtp/email`
    try {
      const effectiveSender = payload.sender ?? sender;
      const requestBody = {
        sender: {
          name: effectiveSender.name,
          email: effectiveSender.email,
        },
        to: [
          {
            email: payload.toEmail,
            name: payload.toName || payload.toEmail.split("@")[0],
          },
        ],
        ...(payload.cc && payload.cc.length > 0
          ? { cc: payload.cc.map((email) => ({ email })) }
          : {}),
        ...(payload.bcc && payload.bcc.length > 0
          ? { bcc: payload.bcc.map((email) => ({ email })) }
          : {}),
        ...(payload.replyTo ? { replyTo: { email: payload.replyTo } } : {}),
        subject: payload.subject,
        htmlContent: payload.htmlContent,
        ...(payload.textContent ? { textContent: payload.textContent } : {}),
        ...(payload.tags && payload.tags.length > 0 ? { tags: payload.tags } : {}),
        ...(payload.headers ? { headers: payload.headers } : {}),
      };

      const response = await fetch(BREVO_SMTP_API_URL, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          "api-key": apiKey.trim(),
        },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        let errorDetail = `HTTP ${response.status}`;
        try {
          const errJson = (await response.json()) as BrevoApiErrorResponse;
          if (errJson.message) {
            errorDetail = `${errJson.code || response.status}: ${errJson.message}`;
          }
        } catch {
          // ignore JSON parse failure on error body
        }
        return {
          success: false,
          messageId: "",
          status: "ERROR",
          error: `Brevo API error (${errorDetail})`,
        };
      }

      const data = (await response.json()) as BrevoApiSuccessResponse;
      const messageId =
        data.messageId ||
        (data.messageIds && data.messageIds[0]) ||
        `<brevo_${crypto.randomBytes(8).toString("hex")}@orbitflow.studio>`;

      return {
        success: true,
        messageId,
        status: "SENT",
      };
    } catch (err) {
      return {
        success: false,
        messageId: "",
        status: "ERROR",
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * Builds and sends the 6-digit OTP verification email using OrbitFlow Studio Design Tokens.
   */
  public static async sendVerificationOtpEmail(params: {
    toEmail: string;
    toName: string;
    otpCode: string;
    ttlMinutes?: number;
  }): Promise<BrevoSendEmailResult> {
    const rendered = buildVerificationEmailTemplate({
      recipientName: params.toName,
      recipientEmail: params.toEmail,
      otpCode: params.otpCode,
      ttlMinutes: params.ttlMinutes ?? 15,
    });

    return this.sendTransactionalEmail({
      toEmail: params.toEmail,
      toName: params.toName,
      subject: rendered.subject,
      htmlContent: rendered.htmlContent,
      textContent: rendered.textContent,
      otpCode: params.otpCode,
      tags: ["email-verification", "otp", "orbitflow-studio"],
    });
  }

  /**
   * Deletes a contact from Brevo lists upon account erasure (GDPR / LGPD compliance)
   */
  public static async deleteContact(email: string): Promise<boolean> {
    if (!email || process.env.NODE_ENV === "test") {
      return true;
    }
    const apiKey = process.env.BREVO_API_KEY;
    if (!apiKey || apiKey.startsWith("xkeysib-...")) {
      return true;
    }
    try {
      const encodedEmail = encodeURIComponent(email.toLowerCase().trim());
      const res = await fetch(`https://api.brevo.com/v3/contacts/${encodedEmail}`, {
        method: "DELETE",
        headers: {
          "api-key": apiKey,
          accept: "application/json",
        },
      });
      return res.ok || res.status === 404;
    } catch {
      return false;
    }
  }
}

export default BrevoEmailProvider;
