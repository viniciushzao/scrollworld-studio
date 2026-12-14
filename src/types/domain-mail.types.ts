/**
 * Strict TypeScript contracts for Domain Mail (`orbitflow.space`),
 * OrbitFlow Mail Hub (Gmail-style workspace), Cloudflare inbound webhook,
 * and outbound agent sync. Zero `any` policy enforced per AGENTS.md.
 */

export type MailDirection = "INBOUND" | "OUTBOUND";
export type MailFolder = "INBOX" | "SENT" | "ARCHIVED" | "SPAM" | "TRASH";
export type MailHubView =
  | "INBOX"
  | "STARRED"
  | "SENT"
  | "DRAFTS"
  | "ALL"
  | "ARCHIVED"
  | "SPAM"
  | "TRASH";
export type MailThreadSource = "MANUAL" | "OUTBOUND_AGENT" | "INBOUND";
export type MailSuppressionReason =
  | "OPTED_OUT"
  | "HARD_BOUNCE"
  | "INVALID_EMAIL"
  | "SPAM_COMPLAINT";

export interface MailLabelDTO {
  id: string;
  name: string;
  color: string;
  createdAtIso: string;
}

export interface DomainMailboxDTO {
  id: string;
  localPart: string;
  address: string;
  displayName: string;
  isActive: boolean;
  isCatchAll: boolean;
  canSend: boolean;
  canReceive: boolean;
  createdAtIso: string;
}

export interface MailboxCountsDTO {
  mailboxId: string;
  inboxUnread: number;
  inboxTotal: number;
  sentTotal: number;
  draftsTotal: number;
  trashTotal: number;
  starredTotal: number;
}

export interface MailMessageDTO {
  id: string;
  threadId: string;
  direction: MailDirection;
  fromEmail: string;
  fromName: string | null;
  toEmail: string;
  toName: string | null;
  ccEmails: string[];
  bccEmails: string[];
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
  isStarred: boolean;
  deletedAtIso: string | null;
  repliedAtIso: string | null;
  lastMessageAtIso: string;
  labels: MailLabelDTO[];
  lastMessagePreview?: string;
}

export interface MailDraftDTO {
  id: string;
  mailboxId: string;
  mailboxAddress: string;
  threadId: string | null;
  toEmail: string;
  toName: string | null;
  ccEmails: string[];
  bccEmails: string[];
  subject: string;
  textBody: string;
  includeSignature: boolean;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface SaveMailDraftInput {
  id?: string;
  mailboxId: string;
  threadId?: string | null;
  toEmail?: string;
  toName?: string | null;
  ccEmails?: string[];
  bccEmails?: string[];
  subject?: string;
  textBody?: string;
  includeSignature?: boolean;
}

export interface UpdateMailThreadInput {
  folder?: MailFolder;
  isStarred?: boolean;
  unreadCount?: number;
  labelIds?: string[];
}

export type BulkThreadAction =
  | "MARK_READ"
  | "MARK_UNREAD"
  | "STAR"
  | "UNSTAR"
  | "ARCHIVE"
  | "MOVE_TO_TRASH"
  | "RESTORE"
  | "DELETE_FOREVER";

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
  cc?: string[];
  bcc?: string[];
  subject: string;
  textBody: string;
  htmlBody?: string;
  threadId?: string;
  draftId?: string;
  includeSignature?: boolean;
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
    | "MAILBOX_SEND_DISABLED"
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
