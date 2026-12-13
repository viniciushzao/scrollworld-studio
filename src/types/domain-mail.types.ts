/**
 * Strict TypeScript contracts for Domain Mail (`orbitflow.space`),
 * Cloudflare Email Routing inbound webhook, and outbound agent sync.
 * Zero `any` policy enforced per AGENTS.md.
 */

export type MailDirection = "INBOUND" | "OUTBOUND";
export type MailFolder = "INBOX" | "SENT" | "ARCHIVED" | "SPAM";
export type MailThreadSource = "MANUAL" | "OUTBOUND_AGENT" | "INBOUND";
export type MailSuppressionReason =
  | "OPTED_OUT"
  | "HARD_BOUNCE"
  | "INVALID_EMAIL"
  | "SPAM_COMPLAINT";

export interface DomainMailboxDTO {
  id: string;
  localPart: string;
  address: string;
  displayName: string;
  isActive: boolean;
  isCatchAll: boolean;
  createdAtIso: string;
}

export interface MailMessageDTO {
  id: string;
  threadId: string;
  direction: MailDirection;
  fromEmail: string;
  fromName: string | null;
  toEmail: string;
  toName: string | null;
  subject: string;
  textBody: string;
  htmlBody: string | null;
  rfcMessageId: string | null;
  inReplyTo: string | null;
  references: string[];
  providerMessageId: string | null;
  createdAtIso: string;
}

export interface MailThreadDTO {
  id: string;
  mailboxId: string;
  mailboxAddress: string;
  subject: string;
  externalEmail: string;
  externalName: string | null;
  folder: MailFolder;
  source: MailThreadSource;
  unreadCount: number;
  repliedAtIso: string | null;
  lastMessageAtIso: string;
  lastMessagePreview?: string;
}

export interface MailSuppressionDTO {
  id: string;
  email: string;
  reason: MailSuppressionReason;
  source: string;
  createdAtIso: string;
}

export interface InboundMailWebhookPayload {
  to: string;
  from: string;
  fromName?: string | null;
  subject: string;
  textBody: string;
  htmlBody?: string | null;
  rfcMessageId?: string | null;
  inReplyTo?: string | null;
  references?: string[];
  receivedAtIso?: string;
}

export interface InboundIngestResult {
  status: "INGESTED" | "DUPLICATE" | "NOT_FOUND" | "INVALID";
  threadId?: string;
  messageId?: string;
  mailboxAddress?: string;
  reason?: string;
}

export interface SendDomainMailInput {
  fromAddress: string;
  toEmail: string;
  toName?: string;
  subject: string;
  textBody: string;
  htmlBody?: string;
  threadId?: string;
  source?: MailThreadSource;
  skipSuppressionCheck?: boolean;
}

export interface SendDomainMailResult {
  success: boolean;
  threadId?: string;
  message?: MailMessageDTO;
  providerMessageId?: string;
  error?: string;
  code?:
    | "MAILBOX_NOT_FOUND"
    | "MAILBOX_INACTIVE"
    | "INVALID_RECIPIENT"
    | "HEADER_INJECTION"
    | "SUPPRESSED_RECIPIENT"
    | "PROVIDER_ERROR";
}

export interface OutboundSyncCheckResult {
  email: string;
  allowed: boolean;
  reason:
    | "ALLOWED"
    | "SUPPRESSED"
    | "ALREADY_REPLIED"
    | "INVALID_EMAIL";
  suppressionReason?: MailSuppressionReason;
  unsubscribeUrl?: string;
}

export interface OutboundSyncRecordInput {
  fromAddress?: string;
  toEmail: string;
  toName?: string;
  subject: string;
  textBody: string;
  providerMessageId?: string;
  rfcMessageId?: string;
}
