/**
 * SMTP Mailer Service using Nodemailer
 * 
 * Configured via environment variables:
 * - SMTP_HOST: Hostname of SMTP provider (e.g., smtp.resend.com, smtp.sendgrid.net)
 * - SMTP_PORT: Port (default: 587)
 * - SMTP_USER: Username / API Key
 * - SMTP_PASS: Password / Secret
 * - SMTP_FROM: Default sender address (e.g., "OrbitFlow Studio <no-reply@scrollworld.studio>")
 * 
 * Supports secure mock/sandbox mode during testing and development.
 */

import nodemailer, { Transporter } from "nodemailer";

export interface SendEmailOptions {
  to: string;
  subject: string;
  html?: string;
  text?: string;
  from?: string;
  replyTo?: string;
  cc?: string | string[];
  bcc?: string | string[];
}

export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  accepted?: string[];
  rejected?: string[];
  sandbox: boolean;
  error?: string;
}

export interface SentEmailRecord {
  id: string;
  to: string;
  from: string;
  subject: string;
  html?: string;
  text?: string;
  sentAt: Date;
}

export class SmtpMailer {
  private static instance: SmtpMailer;
  private transporter: Transporter | null = null;
  private sandboxTransporter: Transporter | null = null;
  private forcedSandbox: boolean | null = null;
  private sentMailsBuffer: SentEmailRecord[] = [];

  constructor() {
    this.initTransporters();
  }

  public static getInstance(): SmtpMailer {
    if (!SmtpMailer.instance) {
      SmtpMailer.instance = new SmtpMailer();
    }
    return SmtpMailer.instance;
  }

  private initTransporters(): void {
    // Check if real SMTP config exists
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT) || 587;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    if (host && user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: {
          user,
          pass,
        },
      });
    } else {
      this.transporter = null;
    }

    // Default JSON / sandbox transport for tests
    this.sandboxTransporter = nodemailer.createTransport({
      jsonTransport: true,
    });
  }

  public isSandboxMode(): boolean {
    if (this.forcedSandbox !== null) {
      return this.forcedSandbox;
    }
    if (
      process.env.NODE_ENV === "test" ||
      process.env.SMTP_SANDBOX === "true" ||
      !process.env.SMTP_HOST ||
      !this.transporter
    ) {
      return true;
    }
    return false;
  }

  public setSandboxMode(enabled: boolean | null): void {
    this.forcedSandbox = enabled;
  }

  public getSentEmails(): readonly SentEmailRecord[] {
    return [...this.sentMailsBuffer];
  }

  public getLastSentEmail(): SentEmailRecord | null {
    if (this.sentMailsBuffer.length === 0) return null;
    return this.sentMailsBuffer[this.sentMailsBuffer.length - 1];
  }

  public clearSentEmails(): void {
    this.sentMailsBuffer = [];
  }

  public async verifyConnection(): Promise<boolean> {
    if (this.isSandboxMode()) {
      return true;
    }
    if (!this.transporter) {
      this.initTransporters();
    }
    if (!this.transporter) {
      return false;
    }
    try {
      await this.transporter.verify();
      return true;
    } catch {
      return false;
    }
  }

  public async sendMail(options: SendEmailOptions): Promise<SendEmailResult> {
    const rawTo = typeof options.to === "string" ? options.to.trim() : "";
    const rawSubject = typeof options.subject === "string" ? options.subject.trim() : "";
    const rawFrom = typeof options.from === "string" ? options.from.trim() : "";

    // CRLF header injection defense
    if (/[\r\n]/.test(rawTo) || /[\r\n]/.test(rawSubject) || /[\r\n]/.test(rawFrom)) {
      return {
        success: false,
        sandbox: this.isSandboxMode(),
        error: "CRLF header injection detected in email parameters.",
      };
    }

    if (!rawTo || !rawTo.includes("@") || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawTo)) {
      return {
        success: false,
        sandbox: this.isSandboxMode(),
        error: "Recipient email (options.to) is invalid or missing.",
      };
    }

    if (!rawSubject) {
      return {
        success: false,
        sandbox: this.isSandboxMode(),
        error: "Email subject is required.",
      };
    }

    const defaultFrom = process.env.SMTP_FROM || "OrbitFlow Studio <no-reply@scrollworld.studio>";
    const fromAddress = rawFrom || defaultFrom;
    const emailId = `mail_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    const isSandbox = this.isSandboxMode();

    if (isSandbox) {
      const record: SentEmailRecord = {
        id: emailId,
        to: rawTo,
        from: fromAddress,
        subject: rawSubject,
        html: options.html,
        text: options.text,
        sentAt: new Date(),
      };
      this.sentMailsBuffer.push(Object.freeze(record));

      return {
        success: true,
        messageId: emailId,
        accepted: [rawTo],
        rejected: [],
        sandbox: true,
      };
    }

    try {
      if (!this.transporter) {
        this.initTransporters();
      }

      if (!this.transporter) {
        throw new Error("SMTP Transporter not configured. Check SMTP_HOST, SMTP_USER, and SMTP_PASS.");
      }

      const info = await this.transporter.sendMail({
        from: fromAddress,
        to: rawTo,
        subject: rawSubject,
        text: options.text,
        html: options.html,
        replyTo: options.replyTo,
        cc: options.cc,
        bcc: options.bcc,
      });

      const accepted = Array.isArray(info.accepted) ? info.accepted.map(String) : [rawTo];
      const rejected = Array.isArray(info.rejected) ? info.rejected.map(String) : [];

      return {
        success: true,
        messageId: info.messageId || emailId,
        accepted,
        rejected,
        sandbox: false,
      };
    } catch (err: any) {
      console.error("[SmtpMailer Error]:", err?.message || err);
      return {
        success: false,
        error: err?.message || "Failed to send email via SMTP transporter.",
        sandbox: false,
      };
    }
  }
}

export const smtpMailer = SmtpMailer.getInstance();
