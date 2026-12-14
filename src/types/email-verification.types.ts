/**
 * Strict TypeScript Contracts for Transactional Email Verification (OTP + Brevo)
 * Zero `any` policy enforced per AGENTS.md and SPEC.md.
 */

export type AccountStatus = "PENDENTE" | "ATIVO" | "BLOQUEADO";

export type EmailDeliveryStatus =
  | "QUEUED"
  | "SENT"
  | "DELIVERED"
  | "OPENED"
  | "SOFT_BOUNCE"
  | "HARD_BOUNCE"
  | "INVALID_EMAIL"
  | "SPAM_COMPLAINT"
  | "BLOCKED"
  | "ERROR";

export type BrevoWebhookEventType =
  | "request"
  | "sent"
  | "delivered"
  | "unique_opened"
  | "opened"
  | "soft_bounce"
  | "deferred"
  | "hard_bounce"
  | "invalid_email"
  | "spam"
  | "complaint"
  | "blocked"
  | "error";

export interface UserVerificationState {
  userId: string;
  email: string;
  nome: string;
  status: AccountStatus;
  emailVerifiedAt: Date | null;
}

export interface OtpVerificationRecord {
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
}

export interface EmailDeliveryLog {
  id: string;
  userId: string;
  email: string;
  brevoMessageId: string;
  templateOrSubject: string;
  status: EmailDeliveryStatus;
  rawWebhookPayload?: Record<string, unknown>;
  errorReason?: string | null;
  updatedAt: Date;
  createdAt: Date;
}

export interface BrevoSendEmailPayload {
  toEmail: string;
  toName: string;
  cc?: string[];
  bcc?: string[];
  subject: string;
  htmlContent: string;
  textContent?: string;
  sender?: {
    name: string;
    email: string;
  };
  replyTo?: string;
  otpCode?: string;
  tags?: string[];
  headers?: Record<string, string>;
}

export interface BrevoSendEmailResult {
  success: boolean;
  messageId: string;
  status: EmailDeliveryStatus;
  error?: string;
}

export type BrevoTransportHook = (
  payload: BrevoSendEmailPayload
) => Promise<{ messageId: string }>;

export interface BrevoWebhookPayload {
  event: BrevoWebhookEventType | string;
  email: string;
  "message-id"?: string;
  messageId?: string;
  id?: number | string;
  date?: string;
  ts?: number;
  ts_event?: number;
  subject?: string;
  tag?: string;
  tags?: string[];
  reason?: string;
  sending_ip?: string;
  [key: string]: unknown;
}

export interface IssueOtpResult {
  success: boolean;
  otpRecord?: OtpVerificationRecord;
  messageId?: string;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
  retryAfterSeconds?: number;
  code?:
    | "OTP_ISSUED"
    | "COOLDOWN_ACTIVE"
    | "HOURLY_LIMIT_EXCEEDED"
    | "EMAIL_SUPPRESSED"
    | "ALREADY_VERIFIED"
    | "DISPATCH_ERROR";
  error?: string;
}

export interface VerifyOtpResult {
  success: boolean;
  status?: AccountStatus;
  verifiedAt?: Date;
  creditsGranted?: number;
  remainingAttempts?: number;
  httpStatus: number;
  code:
    | "VERIFIED"
    | "CODE_INVALID"
    | "CODE_EXPIRED"
    | "MAX_ATTEMPTS_EXCEEDED"
    | "ALREADY_VERIFIED"
    | "USER_NOT_FOUND"
    | "OTP_NOT_FOUND"
    | "ACCOUNT_BLOCKED";
  message: string;
}

export interface EmailHealthMetrics {
  sentLast24h: number;
  deliveredCount: number;
  openedCount: number;
  softBounceCount: number;
  hardBounceCount: number;
  spamCount: number;
  suppressedEmailsCount: number;
  deliveryRatePercent: number;
  bounceRatePercent: number;
  conversionRatePercent: number;
  averageActivationTimeSeconds: number;
  highBounceAlert: boolean;
}
