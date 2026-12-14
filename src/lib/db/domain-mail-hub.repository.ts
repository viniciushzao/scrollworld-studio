/**
 * Dual-Mode OrbitFlow Mail Hub Repository
 *
 * Implements Gmail folder semantics (INBOX, SENT, STARRED, TRASH, ALL),
 * isolated per-mailbox Search, Bulk updates, Mailbox counts, and delegates Drafts/Labels.
 */

import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";
import {
  BulkThreadAction,
  MailboxCountsDTO,
  MailFolder,
  MailHubView,
  MailThreadDTO,
  MailThreadSource,
  UpdateMailThreadInput,
} from "@/types/domain-mail.types";
import { DomainMailHubMemoryStore } from "@/lib/db/domain-mail-hub-memory.store";
import {
  DomainMailDraftsLabelsRepository,
  mapHubLabelRow,
  PrismaLabelRow,
} from "@/lib/db/domain-mail-drafts-labels.repository";

interface PrismaHubThreadRow {
  id: string;
  mailboxId: string;
  mailbox: { address: string };
  subject: string;
  externalEmail: string;
  externalName: string | null;
  folder: MailFolder;
  source: MailThreadSource;
  unreadCount: number;
  isStarred: boolean;
  deletedAt: Date | null;
  repliedAt: Date | null;
  lastMessageAt: Date;
  messages?: Array<{ textBody: string }>;
  labels?: Array<{ label: PrismaLabelRow }>;
}

function useMemoryMode(): boolean {
  return (
    process.env.NODE_ENV === "test" ||
    process.env.MAIL_FORCE_MEMORY === "true" ||
    !isDatabaseConfigured()
  );
}

function mapHubThreadRow(t: PrismaHubThreadRow): MailThreadDTO {
  return {
    id: t.id,
    mailboxId: t.mailboxId,
    mailboxAddress: t.mailbox.address,
    subject: t.subject,
    externalEmail: t.externalEmail,
    externalName: t.externalName,
    folder: t.folder,
    source: t.source,
    unreadCount: t.unreadCount,
    isStarred: t.isStarred,
    deletedAtIso: t.deletedAt ? t.deletedAt.toISOString() : null,
    repliedAtIso: t.repliedAt ? t.repliedAt.toISOString() : null,
    lastMessageAtIso: t.lastMessageAt.toISOString(),
    labels: (t.labels || []).map((tl) => mapHubLabelRow(tl.label)),
    lastMessagePreview: t.messages?.[0]?.textBody.slice(0, 120),
  };
}

export const DomainMailHubRepository = {
  clearHubMemoryStores(): void {
    DomainMailHubMemoryStore.clear();
  },

  listDrafts: DomainMailDraftsLabelsRepository.listDrafts,
  getDraftById: DomainMailDraftsLabelsRepository.getDraftById,
  saveDraft: DomainMailDraftsLabelsRepository.saveDraft,
  deleteDraft: DomainMailDraftsLabelsRepository.deleteDraft,
  listLabels: DomainMailDraftsLabelsRepository.listLabels,
  createLabel: DomainMailDraftsLabelsRepository.createLabel,
  deleteLabel: DomainMailDraftsLabelsRepository.deleteLabel,
  setThreadLabels: DomainMailDraftsLabelsRepository.setThreadLabels,

  async listHubThreads(filters: {
    mailboxId?: string;
    view?: MailHubView;
    labelId?: string;
    q?: string;
    onlyUnread?: boolean;
    limit?: number;
  }): Promise<MailThreadDTO[]> {
    if (useMemoryMode()) return DomainMailHubMemoryStore.listHubThreads(filters);

    const view = filters.view || "INBOX";
    const query = filters.q?.trim();
    const limit = Math.min(Math.max(filters.limit ?? 50, 1), 150);

    const viewFilter: Record<string, unknown> =
      view === "INBOX"
        ? { folder: "INBOX" }
        : view === "ARCHIVED"
          ? { folder: "ARCHIVED" }
          : view === "SPAM"
            ? { folder: "SPAM" }
            : view === "TRASH"
              ? { folder: "TRASH" }
              : view === "STARRED"
                ? { isStarred: true, folder: { notIn: ["TRASH", "SPAM"] } }
                : view === "SENT"
                  ? {
                      folder: { notIn: ["TRASH", "SPAM"] },
                      messages: { some: { direction: "OUTBOUND" } },
                    }
                  : { folder: { notIn: ["TRASH", "SPAM"] } };

    const rows = (await prisma.mailThread.findMany({
      where: {
        ...(filters.mailboxId ? { mailboxId: filters.mailboxId } : {}),
        ...(filters.onlyUnread ? { unreadCount: { gt: 0 } } : {}),
        ...(filters.labelId ? { labels: { some: { labelId: filters.labelId } } } : {}),
        ...viewFilter,
        ...(query
          ? {
              OR: [
                { subject: { contains: query, mode: "insensitive" } },
                { externalEmail: { contains: query, mode: "insensitive" } },
                { externalName: { contains: query, mode: "insensitive" } },
                { messages: { some: { textBody: { contains: query, mode: "insensitive" } } } },
              ],
            }
          : {}),
      },
      include: {
        mailbox: true,
        messages: { orderBy: { createdAt: "desc" }, take: 1 },
        labels: { include: { label: true } },
      },
      orderBy: { lastMessageAt: "desc" },
      take: limit,
    })) as PrismaHubThreadRow[];

    return rows.map(mapHubThreadRow);
  },

  async updateThread(
    threadId: string,
    patch: UpdateMailThreadInput
  ): Promise<MailThreadDTO | null> {
    if (useMemoryMode()) return DomainMailHubMemoryStore.updateThread(threadId, patch);

    const existing = await prisma.mailThread.findUnique({ where: { id: threadId } });
    if (!existing) return null;

    const updated = (await prisma.$transaction(async (tx: typeof prisma) => {
      if (Array.isArray(patch.labelIds)) {
        await tx.mailThreadLabel.deleteMany({ where: { threadId } });
        if (patch.labelIds.length > 0) {
          await tx.mailThreadLabel.createMany({
            data: patch.labelIds.map((labelId) => ({ threadId, labelId })),
            skipDuplicates: true,
          });
        }
      }
      return tx.mailThread.update({
        where: { id: threadId },
        data: {
          ...(patch.folder !== undefined
            ? { folder: patch.folder, deletedAt: patch.folder === "TRASH" ? new Date() : null }
            : {}),
          ...(typeof patch.isStarred === "boolean" ? { isStarred: patch.isStarred } : {}),
          ...(typeof patch.unreadCount === "number"
            ? { unreadCount: Math.max(0, patch.unreadCount) }
            : {}),
        },
        include: {
          mailbox: true,
          messages: { orderBy: { createdAt: "desc" }, take: 1 },
          labels: { include: { label: true } },
        },
      });
    })) as PrismaHubThreadRow;

    return mapHubThreadRow(updated);
  },

  async deleteThreadPermanently(threadId: string): Promise<{
    deleted: boolean;
    reason?: "NOT_FOUND" | "NOT_IN_TRASH";
  }> {
    if (useMemoryMode()) return DomainMailHubMemoryStore.deleteThreadPermanently(threadId);

    const th = (await prisma.mailThread.findUnique({
      where: { id: threadId },
      select: { id: true, folder: true },
    })) as { id: string; folder: MailFolder } | null;

    if (!th) return { deleted: false, reason: "NOT_FOUND" };
    if (th.folder !== "TRASH") return { deleted: false, reason: "NOT_IN_TRASH" };

    await prisma.mailThread.delete({ where: { id: threadId } });
    return { deleted: true };
  },

  async bulkUpdateThreads(
    threadIds: string[],
    action: BulkThreadAction
  ): Promise<{ updatedCount: number }> {
    if (useMemoryMode()) return DomainMailHubMemoryStore.bulkUpdateThreads(threadIds, action);
    if (threadIds.length === 0) return { updatedCount: 0 };

    if (action === "DELETE_FOREVER") {
      const res = await prisma.mailThread.deleteMany({
        where: { id: { in: threadIds }, folder: "TRASH" },
      });
      return { updatedCount: res.count };
    }

    const dataByAction: Record<Exclude<BulkThreadAction, "DELETE_FOREVER">, Record<string, unknown>> = {
      MARK_READ: { unreadCount: 0 },
      MARK_UNREAD: { unreadCount: 1 },
      STAR: { isStarred: true },
      UNSTAR: { isStarred: false },
      ARCHIVE: { folder: "ARCHIVED", deletedAt: null },
      MOVE_TO_TRASH: { folder: "TRASH", deletedAt: new Date() },
      RESTORE: { folder: "INBOX", deletedAt: null },
    };

    const res = await prisma.mailThread.updateMany({
      where: { id: { in: threadIds } },
      data: dataByAction[action],
    });
    return { updatedCount: res.count };
  },

  async emptyTrash(mailboxId?: string): Promise<{ deletedCount: number }> {
    if (useMemoryMode()) return DomainMailHubMemoryStore.emptyTrash(mailboxId);
    const res = await prisma.mailThread.deleteMany({
      where: { folder: "TRASH", ...(mailboxId ? { mailboxId } : {}) },
    });
    return { deletedCount: res.count };
  },

  async deleteMailbox(mailboxId: string): Promise<{
    deleted: boolean;
    reason?: "NOT_FOUND" | "LAST_ACTIVE_MAILBOX";
  }> {
    if (useMemoryMode()) return DomainMailHubMemoryStore.deleteMailbox(mailboxId);

    const target = (await prisma.domainMailbox.findUnique({
      where: { id: mailboxId },
      select: { id: true, isActive: true },
    })) as { id: string; isActive: boolean } | null;

    if (!target) return { deleted: false, reason: "NOT_FOUND" };
    if (target.isActive) {
      const remaining = await prisma.domainMailbox.count({
        where: { isActive: true, id: { not: mailboxId } },
      });
      if (remaining === 0) return { deleted: false, reason: "LAST_ACTIVE_MAILBOX" };
    }
    await prisma.domainMailbox.delete({ where: { id: mailboxId } });
    return { deleted: true };
  },

  async getMailboxCounts(): Promise<MailboxCountsDTO[]> {
    if (useMemoryMode()) return DomainMailHubMemoryStore.getMailboxCounts();
    const mailboxes = (await prisma.domainMailbox.findMany({
      select: { id: true },
    })) as Array<{ id: string }>;

    const counts: MailboxCountsDTO[] = [];
    for (const mbx of mailboxes) {
      const [inboxUnread, inboxTotal, sentTotal, draftsTotal, trashTotal, starredTotal] =
        await Promise.all([
          prisma.mailThread.count({
            where: { mailboxId: mbx.id, folder: "INBOX", unreadCount: { gt: 0 } },
          }),
          prisma.mailThread.count({ where: { mailboxId: mbx.id, folder: "INBOX" } }),
          prisma.mailThread.count({
            where: {
              mailboxId: mbx.id,
              folder: { notIn: ["TRASH", "SPAM"] },
              messages: { some: { direction: "OUTBOUND" } },
            },
          }),
          prisma.mailDraft.count({ where: { mailboxId: mbx.id } }),
          prisma.mailThread.count({ where: { mailboxId: mbx.id, folder: "TRASH" } }),
          prisma.mailThread.count({
            where: { mailboxId: mbx.id, isStarred: true, folder: { notIn: ["TRASH", "SPAM"] } },
          }),
        ]);
      counts.push({
        mailboxId: mbx.id,
        inboxUnread,
        inboxTotal,
        sentTotal,
        draftsTotal,
        trashTotal,
        starredTotal,
      });
    }
    return counts;
  },
};
