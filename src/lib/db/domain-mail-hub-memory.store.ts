/**
 * In-Memory Store for OrbitFlow Mail Hub (Drafts, Labels, Search, Trash, Bulk & Counts)
 */

import * as crypto from "node:crypto";
import {
  BulkThreadAction,
  MailboxCountsDTO,
  MailDraftDTO,
  MailHubView,
  MailLabelDTO,
  MailThreadDTO,
  SaveMailDraftInput,
  UpdateMailThreadInput,
} from "@/types/domain-mail.types";
import { normalizeEmailAddress } from "@/services/mail/mail-security.service";
import { getMailMemoryState, MemDraft, MemLabel, MemThread } from "@/lib/db/domain-mail-memory.store";

function mapLabel(row: MemLabel): MailLabelDTO {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    createdAtIso: row.createdAt.toISOString(),
  };
}

function getThreadLabelDtos(threadId: string): MailLabelDTO[] {
  const { memLabels, memThreadLabels } = getMailMemoryState();
  const ids = memThreadLabels.get(threadId);
  if (!ids) return [];
  const list: MailLabelDTO[] = [];
  for (const labelId of ids) {
    const lbl = memLabels.get(labelId);
    if (lbl) list.push(mapLabel(lbl));
  }
  return list;
}

function mapHubThread(t: MemThread): MailThreadDTO {
  const { memMailboxes, memMessages } = getMailMemoryState();
  const mbx = memMailboxes.get(t.mailboxId);
  const latest = [...memMessages.values()]
    .filter((m) => m.threadId === t.id)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];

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
    labels: getThreadLabelDtos(t.id),
    lastMessagePreview: latest?.textBody.slice(0, 120),
  };
}

function mapDraft(d: MemDraft): MailDraftDTO {
  const { memMailboxes } = getMailMemoryState();
  const mbx = memMailboxes.get(d.mailboxId);
  return {
    id: d.id,
    mailboxId: d.mailboxId,
    mailboxAddress: mbx?.address || "",
    threadId: d.threadId,
    toEmail: d.toEmail,
    toName: d.toName,
    ccEmails: d.ccEmails,
    bccEmails: d.bccEmails,
    subject: d.subject,
    textBody: d.textBody,
    includeSignature: d.includeSignature,
    createdAtIso: d.createdAt.toISOString(),
    updatedAtIso: d.updatedAt.toISOString(),
  };
}

export const DomainMailHubMemoryStore = {
  clear(): void {
    const { memDrafts, memLabels, memThreadLabels } = getMailMemoryState();
    memDrafts.clear();
    memLabels.clear();
    memThreadLabels.clear();
  },

  listHubThreads(filters: {
    mailboxId?: string;
    view?: MailHubView;
    labelId?: string;
    q?: string;
    onlyUnread?: boolean;
    limit?: number;
  }): MailThreadDTO[] {
    const { memThreads, memMessages, memThreadLabels } = getMailMemoryState();
    const view = filters.view || "INBOX";
    const query = filters.q?.trim().toLowerCase() || "";
    const limit = Math.min(Math.max(filters.limit ?? 50, 1), 150);

    return [...memThreads.values()]
      .filter((t) => !filters.mailboxId || t.mailboxId === filters.mailboxId)
      .filter((t) => !filters.onlyUnread || t.unreadCount > 0)
      .filter((t) => {
        if (view === "INBOX") return t.folder === "INBOX";
        if (view === "ARCHIVED") return t.folder === "ARCHIVED";
        if (view === "SPAM") return t.folder === "SPAM";
        if (view === "TRASH") return t.folder === "TRASH";
        if (view === "STARRED") {
          return Boolean(t.isStarred) && t.folder !== "TRASH" && t.folder !== "SPAM";
        }
        if (view === "SENT") {
          if (t.folder === "TRASH" || t.folder === "SPAM") return false;
          return [...memMessages.values()].some(
            (m) => m.threadId === t.id && m.direction === "OUTBOUND"
          );
        }
        if (view === "ALL") return t.folder !== "TRASH" && t.folder !== "SPAM";
        return true;
      })
      .filter((t) => {
        if (!filters.labelId) return true;
        return memThreadLabels.get(t.id)?.has(filters.labelId) ?? false;
      })
      .filter((t) => {
        if (!query) return true;
        if (t.subject.toLowerCase().includes(query)) return true;
        if (t.externalEmail.toLowerCase().includes(query)) return true;
        if ((t.externalName || "").toLowerCase().includes(query)) return true;
        return [...memMessages.values()].some(
          (m) => m.threadId === t.id && m.textBody.toLowerCase().includes(query)
        );
      })
      .sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime())
      .slice(0, limit)
      .map(mapHubThread);
  },

  updateThread(threadId: string, patch: UpdateMailThreadInput): MailThreadDTO | null {
    const { memThreads, memThreadLabels } = getMailMemoryState();
    const th = memThreads.get(threadId);
    if (!th) return null;

    if (patch.folder !== undefined) {
      th.folder = patch.folder;
      th.deletedAt = patch.folder === "TRASH" ? new Date() : null;
    }
    if (typeof patch.isStarred === "boolean") th.isStarred = patch.isStarred;
    if (typeof patch.unreadCount === "number") th.unreadCount = Math.max(0, patch.unreadCount);
    if (Array.isArray(patch.labelIds)) {
      memThreadLabels.set(threadId, new Set(patch.labelIds));
    }
    return mapHubThread(th);
  },

  deleteThreadPermanently(threadId: string): {
    deleted: boolean;
    reason?: "NOT_FOUND" | "NOT_IN_TRASH";
  } {
    const { memThreads, memMessages, memThreadLabels, memDrafts } = getMailMemoryState();
    const th = memThreads.get(threadId);
    if (!th) return { deleted: false, reason: "NOT_FOUND" };
    if (th.folder !== "TRASH") return { deleted: false, reason: "NOT_IN_TRASH" };

    memThreads.delete(threadId);
    memThreadLabels.delete(threadId);
    for (const draft of memDrafts.values()) {
      if (draft.threadId === threadId) draft.threadId = null;
    }
    for (const [msgId, msg] of memMessages.entries()) {
      if (msg.threadId === threadId) memMessages.delete(msgId);
    }
    return { deleted: true };
  },

  bulkUpdateThreads(threadIds: string[], action: BulkThreadAction): { updatedCount: number } {
    let updatedCount = 0;
    for (const id of threadIds) {
      if (action === "MARK_READ" && this.updateThread(id, { unreadCount: 0 })) updatedCount++;
      else if (action === "MARK_UNREAD" && this.updateThread(id, { unreadCount: 1 })) updatedCount++;
      else if (action === "STAR" && this.updateThread(id, { isStarred: true })) updatedCount++;
      else if (action === "UNSTAR" && this.updateThread(id, { isStarred: false })) updatedCount++;
      else if (action === "ARCHIVE" && this.updateThread(id, { folder: "ARCHIVED" })) updatedCount++;
      else if (action === "MOVE_TO_TRASH" && this.updateThread(id, { folder: "TRASH" })) updatedCount++;
      else if (action === "RESTORE" && this.updateThread(id, { folder: "INBOX" })) updatedCount++;
      else if (action === "DELETE_FOREVER" && this.deleteThreadPermanently(id).deleted) updatedCount++;
    }
    return { updatedCount };
  },

  emptyTrash(mailboxId?: string): { deletedCount: number } {
    const { memThreads } = getMailMemoryState();
    const trashIds = [...memThreads.values()]
      .filter((t) => t.folder === "TRASH" && (!mailboxId || t.mailboxId === mailboxId))
      .map((t) => t.id);
    for (const id of trashIds) {
      this.deleteThreadPermanently(id);
    }
    return { deletedCount: trashIds.length };
  },

  deleteMailbox(mailboxId: string): {
    deleted: boolean;
    reason?: "NOT_FOUND" | "LAST_ACTIVE_MAILBOX";
  } {
    const { memMailboxes, memThreads, memDrafts } = getMailMemoryState();
    const target = memMailboxes.get(mailboxId);
    if (!target) return { deleted: false, reason: "NOT_FOUND" };

    const remainingActive = [...memMailboxes.values()].filter(
      (m) => m.id !== mailboxId && m.isActive
    ).length;
    if (target.isActive && remainingActive === 0) {
      return { deleted: false, reason: "LAST_ACTIVE_MAILBOX" };
    }

    memMailboxes.delete(mailboxId);
    for (const [tid, t] of memThreads.entries()) {
      if (t.mailboxId === mailboxId) {
        t.folder = "TRASH";
        this.deleteThreadPermanently(tid);
      }
    }
    for (const [did, d] of memDrafts.entries()) {
      if (d.mailboxId === mailboxId) memDrafts.delete(did);
    }
    return { deleted: true };
  },

  listDrafts(mailboxId?: string): MailDraftDTO[] {
    const { memDrafts } = getMailMemoryState();
    return [...memDrafts.values()]
      .filter((d) => !mailboxId || d.mailboxId === mailboxId)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .map(mapDraft);
  },

  getDraftById(id: string): MailDraftDTO | null {
    const { memDrafts } = getMailMemoryState();
    const found = memDrafts.get(id);
    return found ? mapDraft(found) : null;
  },

  saveDraft(input: SaveMailDraftInput): MailDraftDTO {
    const { memDrafts } = getMailMemoryState();
    const now = new Date();
    const existing = input.id ? memDrafts.get(input.id) : undefined;
    if (existing) {
      existing.mailboxId = input.mailboxId;
      if (input.threadId !== undefined) existing.threadId = input.threadId;
      if (input.toEmail !== undefined) existing.toEmail = input.toEmail.trim();
      if (input.toName !== undefined) existing.toName = input.toName;
      if (input.ccEmails !== undefined) existing.ccEmails = input.ccEmails.map(normalizeEmailAddress);
      if (input.bccEmails !== undefined) existing.bccEmails = input.bccEmails.map(normalizeEmailAddress);
      if (input.subject !== undefined) existing.subject = input.subject;
      if (input.textBody !== undefined) existing.textBody = input.textBody;
      if (input.includeSignature !== undefined) existing.includeSignature = input.includeSignature;
      existing.updatedAt = now;
      return mapDraft(existing);
    }

    const row: MemDraft = {
      id: `drf_${crypto.randomUUID()}`,
      mailboxId: input.mailboxId,
      threadId: input.threadId ?? null,
      toEmail: (input.toEmail || "").trim(),
      toName: input.toName ?? null,
      ccEmails: (input.ccEmails || []).map(normalizeEmailAddress),
      bccEmails: (input.bccEmails || []).map(normalizeEmailAddress),
      subject: input.subject || "",
      textBody: input.textBody || "",
      includeSignature: input.includeSignature ?? true,
      createdAt: now,
      updatedAt: now,
    };
    memDrafts.set(row.id, row);
    return mapDraft(row);
  },

  deleteDraft(id: string): boolean {
    const { memDrafts } = getMailMemoryState();
    return memDrafts.delete(id);
  },

  listLabels(): MailLabelDTO[] {
    const { memLabels } = getMailMemoryState();
    return [...memLabels.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(mapLabel);
  },

  createLabel(name: string, color: string): MailLabelDTO {
    const { memLabels } = getMailMemoryState();
    const trimmed = name.trim();
    const existing = [...memLabels.values()].find(
      (l) => l.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) return mapLabel(existing);

    const row: MemLabel = {
      id: `lbl_${crypto.randomUUID()}`,
      name: trimmed,
      color,
      createdAt: new Date(),
    };
    memLabels.set(row.id, row);
    return mapLabel(row);
  },

  deleteLabel(id: string): boolean {
    const { memLabels, memThreadLabels } = getMailMemoryState();
    const deleted = memLabels.delete(id);
    for (const set of memThreadLabels.values()) {
      set.delete(id);
    }
    return deleted;
  },

  setThreadLabels(threadId: string, labelIds: string[]): MailLabelDTO[] {
    const { memThreadLabels } = getMailMemoryState();
    memThreadLabels.set(threadId, new Set(labelIds));
    return getThreadLabelDtos(threadId);
  },

  getMailboxCounts(): MailboxCountsDTO[] {
    const { memMailboxes, memThreads, memMessages, memDrafts } = getMailMemoryState();
    return [...memMailboxes.values()].map((mbx) => {
      const threads = [...memThreads.values()].filter((t) => t.mailboxId === mbx.id);
      const inbox = threads.filter((t) => t.folder === "INBOX");
      const sentTotal = threads.filter(
        (t) =>
          t.folder !== "TRASH" &&
          t.folder !== "SPAM" &&
          [...memMessages.values()].some(
            (m) => m.threadId === t.id && m.direction === "OUTBOUND"
          )
      ).length;
      const draftsTotal = [...memDrafts.values()].filter((d) => d.mailboxId === mbx.id).length;

      return {
        mailboxId: mbx.id,
        inboxUnread: inbox.filter((t) => t.unreadCount > 0).length,
        inboxTotal: inbox.length,
        sentTotal,
        draftsTotal,
        trashTotal: threads.filter((t) => t.folder === "TRASH").length,
        starredTotal: threads.filter(
          (t) => Boolean(t.isStarred) && t.folder !== "TRASH" && t.folder !== "SPAM"
        ).length,
      };
    });
  },
};
