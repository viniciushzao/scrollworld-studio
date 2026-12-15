/**
 * In-Memory Store for Domain Mail Repository (Test & No-DB Fallback)
 */

import * as crypto from "node:crypto";
import {
  DomainMailboxDTO,
  MailDirection,
  MailFolder,
  MailMessageDTO,
  MailSuppressionDTO,
  MailSuppressionReason,
  MailThreadDTO,
  MailThreadSource,
} from "@/types/domain-mail.types";
import { getConfiguredMailDomain, normalizeEmailAddress } from "@/services/mail/mail-security.service";

export interface MemMailbox {
  id: string;
  localPart: string;
  address: string;
  displayName: string;
  isActive: boolean;
  isCatchAll: boolean;
  canSend?: boolean;
  canReceive?: boolean;
  createdAt: Date;
}

export interface MemThread {
  id: string;
  mailboxId: string;
  subject: string;
  externalEmail: string;
  externalName: string | null;
  folder: MailFolder;
  source: MailThreadSource;
  unreadCount: number;
  isStarred?: boolean;
  deletedAt?: Date | null;
  repliedAt: Date | null;
  lastMessageAt: Date;
  createdAt: Date;
}

export interface MemMessage {
  id: string;
  threadId: string;
  direction: MailDirection;
  fromEmail: string;
  fromName: string | null;
  toEmail: string;
  toName: string | null;
  ccEmails?: string[];
  bccEmails?: string[];
  subject: string;
  textBody: string;
  htmlBody: string | null;
  rfcMessageId: string | null;
  inReplyTo: string | null;
  references: string[];
  providerMessageId: string | null;
  createdAt: Date;
}

export interface MemSuppression {
  id: string;
  email: string;
  reason: MailSuppressionReason;
  source: string;
  createdAt: Date;
}

export interface MemDraft {
  id: string;
  mailboxId: string;
  threadId: string | null;
  toEmail: string;
  toName: string | null;
  ccEmails: string[];
  bccEmails: string[];
  subject: string;
  textBody: string;
  includeSignature: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface MemLabel {
  id: string;
  name: string;
  color: string;
  createdAt: Date;
}

const gMailMem = globalThis as unknown as {
  __domainMailboxes?: Map<string, MemMailbox>;
  __mailThreads?: Map<string, MemThread>;
  __mailMessages?: Map<string, MemMessage>;
  __mailSuppressions?: Map<string, MemSuppression>;
  __mailDrafts?: Map<string, MemDraft>;
  __mailLabels?: Map<string, MemLabel>;
  __mailThreadLabels?: Map<string, Set<string>>;
};

const memMailboxes = gMailMem.__domainMailboxes ?? new Map<string, MemMailbox>();
const memThreads = gMailMem.__mailThreads ?? new Map<string, MemThread>();
const memMessages = gMailMem.__mailMessages ?? new Map<string, MemMessage>();
const memSuppressions = gMailMem.__mailSuppressions ?? new Map<string, MemSuppression>();
const memDrafts = gMailMem.__mailDrafts ?? new Map<string, MemDraft>();
const memLabels = gMailMem.__mailLabels ?? new Map<string, MemLabel>();
const memThreadLabels = gMailMem.__mailThreadLabels ?? new Map<string, Set<string>>();

gMailMem.__domainMailboxes = memMailboxes;
gMailMem.__mailThreads = memThreads;
gMailMem.__mailMessages = memMessages;
gMailMem.__mailSuppressions = memSuppressions;
gMailMem.__mailDrafts = memDrafts;
gMailMem.__mailLabels = memLabels;
gMailMem.__mailThreadLabels = memThreadLabels;

export function getMailMemoryState() {
  return {
    memMailboxes,
    memThreads,
    memMessages,
    memSuppressions,
    memDrafts,
    memLabels,
    memThreadLabels,
  };
}

export function mapMailboxRow(row: MemMailbox): DomainMailboxDTO {
  return {
    id: row.id,
    localPart: row.localPart,
    address: row.address,
    displayName: row.displayName,
    isActive: row.isActive,
    isCatchAll: row.isCatchAll,
    canSend: row.canSend ?? true,
    canReceive: row.canReceive ?? true,
    createdAtIso: row.createdAt.toISOString(),
  };
}

export function mapMessageRow(row: MemMessage): MailMessageDTO {
  return {
    id: row.id,
    threadId: row.threadId,
    direction: row.direction,
    fromEmail: row.fromEmail,
    fromName: row.fromName,
    toEmail: row.toEmail,
    toName: row.toName,
    ccEmails: row.ccEmails ?? [],
    bccEmails: row.bccEmails ?? [],
    subject: row.subject,
    textBody: row.textBody,
    htmlBody: row.htmlBody,
    rfcMessageId: row.rfcMessageId,
    inReplyTo: row.inReplyTo,
    references: row.references,
    providerMessageId: row.providerMessageId,
    createdAtIso: row.createdAt.toISOString(),
  };
}

export function mapSuppressionRow(row: MemSuppression): MailSuppressionDTO {
  return {
    id: row.id,
    email: row.email,
    reason: row.reason,
    source: row.source,
    createdAtIso: row.createdAt.toISOString(),
  };
}

function mapMemThread(t: MemThread, preview?: string): MailThreadDTO {
  const mbx = memMailboxes.get(t.mailboxId);
  const { memThreadLabels, memLabels } = getMailMemoryState();
  const labelIds = memThreadLabels.get(t.id);
  const labels = labelIds
    ? Array.from(labelIds)
        .map((id) => memLabels.get(id))
        .filter((l): l is NonNullable<typeof l> => Boolean(l))
        .map((l) => ({
          id: l.id,
          name: l.name,
          color: l.color,
          createdAtIso: l.createdAt.toISOString(),
        }))
    : [];
  return {
    id: t.id,
    mailboxId: t.mailboxId,
    mailboxAddress: mbx?.address || "",
    subject: t.subject,
    externalEmail: t.externalEmail,
    externalName: t.externalName,
    folder: t.folder,
    source: t.source,
    unreadCount: t.unreadCount,
    isStarred: t.isStarred ?? false,
    deletedAtIso: t.deletedAt ? t.deletedAt.toISOString() : null,
    repliedAtIso: t.repliedAt ? t.repliedAt.toISOString() : null,
    lastMessageAtIso: t.lastMessageAt.toISOString(),
    labels,
    ...(preview !== undefined ? { lastMessagePreview: preview } : {}),
  };
}

export const DomainMailMemoryStore = {
  clear(): void {
    memMailboxes.clear();
    memThreads.clear();
    memMessages.clear();
    memSuppressions.clear();
    memDrafts.clear();
    memLabels.clear();
    memThreadLabels.clear();
  },

  createMailbox(input: {
    localPart: string;
    displayName: string;
    isCatchAll?: boolean;
    canSend?: boolean;
    canReceive?: boolean;
  }): DomainMailboxDTO {
    const domain = getConfiguredMailDomain();
    const localPart = input.localPart.trim().toLowerCase();
    const address = `${localPart}@${domain}`;
    const isCatchAll = Boolean(input.isCatchAll);

    for (const existing of memMailboxes.values()) {
      if (existing.address === address) {
        throw new Error(`Mailbox '${address}' already exists.`);
      }
      if (isCatchAll && existing.isCatchAll) existing.isCatchAll = false;
    }

    const row: MemMailbox = {
      id: `mbx_${crypto.randomUUID()}`,
      localPart,
      address,
      displayName: input.displayName.trim(),
      isActive: true,
      isCatchAll,
      canSend: input.canSend ?? true,
      canReceive: input.canReceive ?? true,
      createdAt: new Date(),
    };
    memMailboxes.set(row.id, row);
    return mapMailboxRow(row);
  },

  listMailboxes(): DomainMailboxDTO[] {
    return [...memMailboxes.values()]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map(mapMailboxRow);
  },

  findMailboxByAddress(address: string): DomainMailboxDTO | null {
    const normalized = normalizeEmailAddress(address);
    const found = [...memMailboxes.values()].find((m) => m.address === normalized);
    return found ? mapMailboxRow(found) : null;
  },

  findCatchAllMailbox(): DomainMailboxDTO | null {
    const found = [...memMailboxes.values()].find((m) => m.isActive && m.isCatchAll);
    return found ? mapMailboxRow(found) : null;
  },

  updateMailbox(
    id: string,
    patch: {
      isActive?: boolean;
      isCatchAll?: boolean;
      displayName?: string;
      canSend?: boolean;
      canReceive?: boolean;
    }
  ): DomainMailboxDTO | null {
    const row = memMailboxes.get(id);
    if (!row) return null;
    if (patch.isCatchAll) {
      for (const other of memMailboxes.values()) other.isCatchAll = false;
    }
    if (typeof patch.isActive === "boolean") row.isActive = patch.isActive;
    if (typeof patch.isCatchAll === "boolean") row.isCatchAll = patch.isCatchAll;
    if (typeof patch.canSend === "boolean") row.canSend = patch.canSend;
    if (typeof patch.canReceive === "boolean") row.canReceive = patch.canReceive;
    if (typeof patch.displayName === "string") row.displayName = patch.displayName.trim();
    return mapMailboxRow(row);
  },

  findMessageByRfcId(rfcMessageId: string): MailMessageDTO | null {
    const found = [...memMessages.values()].find((m) => m.rfcMessageId === rfcMessageId);
    return found ? mapMessageRow(found) : null;
  },

  findThreadForInbound(input: {
    mailboxId: string;
    externalEmail: string;
    refIds: string[];
  }): MailThreadDTO | null {
    const normalizedExternal = normalizeEmailAddress(input.externalEmail);
    if (input.refIds.length > 0) {
      const refMsg = [...memMessages.values()].find(
        (m) => m.rfcMessageId && input.refIds.includes(m.rfcMessageId)
      );
      if (refMsg) {
        const th = memThreads.get(refMsg.threadId);
        if (th) return mapMemThread(th);
      }
    }
    const fallback = [...memThreads.values()]
      .filter((t) => t.mailboxId === input.mailboxId && t.externalEmail === normalizedExternal)
      .sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime())[0];
    return fallback ? mapMemThread(fallback) : null;
  },

  appendMessage(input: {
    threadId?: string;
    mailboxId: string;
    subject: string;
    externalEmail: string;
    externalName?: string | null;
    folder: MailFolder;
    source: MailThreadSource;
    direction: MailDirection;
    fromEmail: string;
    fromName?: string | null;
    toEmail: string;
    toName?: string | null;
    ccEmails?: string[];
    bccEmails?: string[];
    textBody: string;
    htmlBody?: string | null;
    rfcMessageId?: string | null;
    inReplyTo?: string | null;
    references?: string[];
    providerMessageId?: string | null;
  }): { threadId: string; message: MailMessageDTO } {
    const now = new Date();
    let th = input.threadId ? memThreads.get(input.threadId) : undefined;
    if (!th) {
      th = {
        id: `thr_${crypto.randomUUID()}`,
        mailboxId: input.mailboxId,
        subject: input.subject,
        externalEmail: normalizeEmailAddress(input.externalEmail),
        externalName: input.externalName ?? null,
        folder: input.folder,
        source: input.source,
        unreadCount: input.direction === "INBOUND" ? 1 : 0,
        repliedAt: null,
        lastMessageAt: now,
        createdAt: now,
      };
      memThreads.set(th.id, th);
    } else {
      th.lastMessageAt = now;
      if (input.direction === "INBOUND") {
        th.unreadCount += 1;
        th.folder = "INBOX";
        th.repliedAt = now;
      }
    }

    const msg: MemMessage = {
      id: `msg_${crypto.randomUUID()}`,
      threadId: th.id,
      direction: input.direction,
      fromEmail: normalizeEmailAddress(input.fromEmail),
      fromName: input.fromName ?? null,
      toEmail: normalizeEmailAddress(input.toEmail),
      toName: input.toName ?? null,
      ccEmails: (input.ccEmails ?? []).map(normalizeEmailAddress),
      bccEmails: (input.bccEmails ?? []).map(normalizeEmailAddress),
      subject: input.subject,
      textBody: input.textBody,
      htmlBody: input.htmlBody ?? null,
      rfcMessageId: input.rfcMessageId ?? null,
      inReplyTo: input.inReplyTo ?? null,
      references: input.references ?? [],
      providerMessageId: input.providerMessageId ?? null,
      createdAt: now,
    };
    memMessages.set(msg.id, msg);
    return { threadId: th.id, message: mapMessageRow(msg) };
  },

  listThreads(filters?: {
    mailboxId?: string;
    folder?: MailFolder;
    source?: MailThreadSource;
    limit?: number;
  }): MailThreadDTO[] {
    const limit = Math.min(Math.max(filters?.limit ?? 50, 1), 100);
    return [...memThreads.values()]
      .filter((t) => !filters?.mailboxId || t.mailboxId === filters.mailboxId)
      .filter((t) => !filters?.folder || t.folder === filters.folder)
      .filter((t) => !filters?.source || t.source === filters.source)
      .sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime())
      .slice(0, limit)
      .map((t) => {
        const latest = [...memMessages.values()]
          .filter((m) => m.threadId === t.id)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
        return mapMemThread(t, latest?.textBody.slice(0, 120));
      });
  },

  getThreadMessages(threadId: string): MailMessageDTO[] {
    return [...memMessages.values()]
      .filter((m) => m.threadId === threadId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map(mapMessageRow);
  },

  markThreadRead(threadId: string): void {
    const th = memThreads.get(threadId);
    if (th) th.unreadCount = 0;
  },

  hasInboundReplyFrom(email: string): boolean {
    const normalized = normalizeEmailAddress(email);
    return [...memMessages.values()].some(
      (m) => m.direction === "INBOUND" && m.fromEmail === normalized
    );
  },

  upsertSuppression(input: {
    email: string;
    reason: MailSuppressionReason;
    source: string;
  }): MailSuppressionDTO {
    const email = normalizeEmailAddress(input.email);
    const existing = memSuppressions.get(email);
    const row: MemSuppression = existing
      ? { ...existing, reason: input.reason, source: input.source }
      : {
          id: `sup_${crypto.randomUUID()}`,
          email,
          reason: input.reason,
          source: input.source,
          createdAt: new Date(),
        };
    memSuppressions.set(email, row);
    return mapSuppressionRow(row);
  },

  findSuppressionByEmail(email: string): MailSuppressionDTO | null {
    const found = memSuppressions.get(normalizeEmailAddress(email));
    return found ? mapSuppressionRow(found) : null;
  },

  listSuppressions(limit: number): MailSuppressionDTO[] {
    return [...memSuppressions.values()]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map(mapSuppressionRow);
  },

  removeSuppression(email: string): boolean {
    return memSuppressions.delete(normalizeEmailAddress(email));
  },
};
