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

    const res = (await prisma.mailThread.deleteMany({
      where: { id: threadId, folder: "TRASH" },
    })) as { count: number };
    if (res.count > 0) return { deleted: true };

    const exists = (await prisma.mailThread.findUnique({
      where: { id: threadId },
      select: { id: true },
    })) as { id: string } | null;
    return { deleted: false, reason: exists ? "NOT_IN_TRASH" : "NOT_FOUND" };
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

    return prisma.$transaction(async (tx: typeof prisma) => {
      const target = (await tx.domainMailbox.findUnique({
        where: { id: mailboxId },
        select: { id: true, isActive: true },
      })) as { id: string; isActive: boolean } | null;

      if (!target) return { deleted: false, reason: "NOT_FOUND" };
      if (target.isActive) {
        const remaining = await tx.domainMailbox.count({
          where: { isActive: true, id: { not: mailboxId } },
        });
        if (remaining === 0) return { deleted: false, reason: "LAST_ACTIVE_MAILBOX" };
      }
      await tx.domainMailbox.delete({ where: { id: mailboxId } });
      return { deleted: true };
    });
  },

  async getMailboxCounts(): Promise<MailboxCountsDTO[]> {
    if (useMemoryMode()) return DomainMailHubMemoryStore.getMailboxCounts();
    type GroupCountRow = { mailboxId: string; _count: { _all: number } };
    const toMap = (rows: GroupCountRow[]): Map<string, number> =>
      new Map(rows.map((r) => [r.mailboxId, r._count._all]));

    const [mailboxes, inboxUnread, inboxTotal, sentTotal, draftsTotal, trashTotal, starredTotal] =
      (await Promise.all([
        prisma.domainMailbox.findMany({ select: { id: true } }),
        prisma.mailThread.groupBy({
          by: ["mailboxId"],
          where: { folder: "INBOX", unreadCount: { gt: 0 } },
          _count: { _all: true },
        }),
        prisma.mailThread.groupBy({
          by: ["mailboxId"],
          where: { folder: "INBOX" },
          _count: { _all: true },
        }),
        prisma.mailThread.groupBy({
          by: ["mailboxId"],
          where: {
            folder: { notIn: ["TRASH", "SPAM"] },
            messages: { some: { direction: "OUTBOUND" } },
          },
          _count: { _all: true },
        }),
        prisma.mailDraft.groupBy({ by: ["mailboxId"], _count: { _all: true } }),
        prisma.mailThread.groupBy({
          by: ["mailboxId"],
          where: { folder: "TRASH" },
          _count: { _all: true },
        }),
        prisma.mailThread.groupBy({
          by: ["mailboxId"],
          where: { isStarred: true, folder: { notIn: ["TRASH", "SPAM"] } },
          _count: { _all: true },
        }),
      ])) as [
        Array<{ id: string }>,
        GroupCountRow[],
        GroupCountRow[],
        GroupCountRow[],
        GroupCountRow[],
        GroupCountRow[],
        GroupCountRow[],
      ];

    const unreadMap = toMap(inboxUnread);
    const inboxMap = toMap(inboxTotal);
    const sentMap = toMap(sentTotal);
    const draftsMap = toMap(draftsTotal);
    const trashMap = toMap(trashTotal);
    const starredMap = toMap(starredTotal);

    return mailboxes.map((mbx) => ({
      mailboxId: mbx.id,
      inboxUnread: unreadMap.get(mbx.id) ?? 0,
      inboxTotal: inboxMap.get(mbx.id) ?? 0,
      sentTotal: sentMap.get(mbx.id) ?? 0,
      draftsTotal: draftsMap.get(mbx.id) ?? 0,
      trashTotal: trashMap.get(mbx.id) ?? 0,
      starredTotal: starredMap.get(mbx.id) ?? 0,
    }));
  },
};
