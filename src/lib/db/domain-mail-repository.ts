/**
 * Dual-Mode Domain Mail Repository (PostgreSQL via Prisma + In-Memory Test Fallback)
 *
 * Automatically seeds real `.env` mailboxes (`commercial@`, `support_@`, `admin_@` on `orbitflow.space`).
 */

import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";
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
import {
  DomainMailMemoryStore,
  mapMailboxRow,
  mapMessageRow,
  mapSuppressionRow,
  MemMailbox,
  MemMessage,
  MemSuppression,
} from "@/lib/db/domain-mail-memory.store";

interface PrismaThreadWithRelations {
  id: string;
  mailboxId: string;
  mailbox: { address: string };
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
  messages?: Array<{ textBody: string }>;
  labels?: Array<{ label: { id: string; name: string; color: string; createdAt: Date } }>;
}

function useMemoryMode(): boolean {
  return (
    process.env.NODE_ENV === "test" ||
    process.env.MAIL_FORCE_MEMORY === "true" ||
    !isDatabaseConfigured()
  );
}

function mapPrismaThread(t: PrismaThreadWithRelations, includePreview: boolean): MailThreadDTO {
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
    isStarred: t.isStarred ?? false,
    deletedAtIso: t.deletedAt ? t.deletedAt.toISOString() : null,
    repliedAtIso: t.repliedAt ? t.repliedAt.toISOString() : null,
    lastMessageAtIso: t.lastMessageAt.toISOString(),
    labels: (t.labels ?? []).map((tl) => ({
      id: tl.label.id,
      name: tl.label.name,
      color: tl.label.color,
      createdAtIso: tl.label.createdAt.toISOString(),
    })),
    ...(includePreview ? { lastMessagePreview: t.messages?.[0]?.textBody.slice(0, 120) } : {}),
  };
}

function defaultSeedSpecs(): Array<{ localPart: string; displayName: string; isCatchAll: boolean }> {
  const outboundLocal = (process.env.OUTBOUND_FROM_EMAIL || "commercial@orbitflow.space").split("@")[0] || "commercial";
  const supportLocal = (process.env.BREVO_SENDER_EMAIL || "support_@orbitflow.space").split("@")[0] || "support_";
  const adminLocal = (process.env.ADMIN_EMAILS?.split(",")[0]?.trim() || "admin_@orbitflow.space").split("@")[0] || "admin_";

  const seen = new Set<string>();
  const candidates = [
    { localPart: outboundLocal.toLowerCase(), displayName: "OrbitFlow Commercial", isCatchAll: false },
    { localPart: supportLocal.toLowerCase(), displayName: "ScrollWorld Support", isCatchAll: false },
    { localPart: adminLocal.toLowerCase(), displayName: "OrbitFlow Admin", isCatchAll: true },
  ];
  return candidates.filter((item) => {
    if (!item.localPart || seen.has(item.localPart)) return false;
    seen.add(item.localPart);
    return true;
  });
}

export const DomainMailRepository = {
  clearMemoryStores(): void {
    DomainMailMemoryStore.clear();
  },

  async ensureDefaultMailboxes(): Promise<DomainMailboxDTO[]> {
    const domain = getConfiguredMailDomain();
    for (const seed of defaultSeedSpecs()) {
      const address = `${seed.localPart}@${domain}`;
      const existing = await this.findMailboxByAddress(address);
      if (!existing) {
        const catchAllExists = seed.isCatchAll ? await this.findCatchAllMailbox() : null;
        await this.createMailbox({
          localPart: seed.localPart,
          displayName: seed.displayName,
          isCatchAll: seed.isCatchAll && !catchAllExists,
        });
      }
    }
    return this.listMailboxes();
  },

  async createMailbox(input: {
    localPart: string;
    displayName: string;
    isCatchAll?: boolean;
    canSend?: boolean;
    canReceive?: boolean;
  }): Promise<DomainMailboxDTO> {
    if (useMemoryMode()) return DomainMailMemoryStore.createMailbox(input);

    const domain = getConfiguredMailDomain();
    const localPart = input.localPart.trim().toLowerCase();
    const address = `${localPart}@${domain}`;
    const isCatchAll = Boolean(input.isCatchAll);
    const canSend = input.canSend ?? true;
    const canReceive = input.canReceive ?? true;

    const row: MemMailbox = await prisma.$transaction(async (tx: typeof prisma) => {
      if (isCatchAll) {
        await tx.domainMailbox.updateMany({ where: { isCatchAll: true }, data: { isCatchAll: false } });
      }
      return tx.domainMailbox.create({
        data: {
          localPart,
          address,
          displayName: input.displayName.trim(),
          isActive: true,
          isCatchAll,
          canSend,
          canReceive,
        },
      });
    });
    return mapMailboxRow(row);
  },

  async listMailboxes(): Promise<DomainMailboxDTO[]> {
    if (useMemoryMode()) return DomainMailMemoryStore.listMailboxes();
    const rows: MemMailbox[] = await prisma.domainMailbox.findMany({ orderBy: { createdAt: "asc" } });
    return rows.map(mapMailboxRow);
  },

  async findMailboxByAddress(address: string): Promise<DomainMailboxDTO | null> {
    if (useMemoryMode()) return DomainMailMemoryStore.findMailboxByAddress(address);
    const row: MemMailbox | null = await prisma.domainMailbox.findUnique({
      where: { address: normalizeEmailAddress(address) },
    });
    return row ? mapMailboxRow(row) : null;
  },

  async findCatchAllMailbox(): Promise<DomainMailboxDTO | null> {
    if (useMemoryMode()) return DomainMailMemoryStore.findCatchAllMailbox();
    const row: MemMailbox | null = await prisma.domainMailbox.findFirst({
      where: { isActive: true, isCatchAll: true },
    });
    return row ? mapMailboxRow(row) : null;
  },

  async updateMailbox(
    id: string,
    patch: {
      isActive?: boolean;
      isCatchAll?: boolean;
      displayName?: string;
      canSend?: boolean;
      canReceive?: boolean;
    }
  ): Promise<DomainMailboxDTO | null> {
    if (useMemoryMode()) return DomainMailMemoryStore.updateMailbox(id, patch);
    const updated: MemMailbox | null = await prisma.$transaction(async (tx: typeof prisma) => {
      const existing = await tx.domainMailbox.findUnique({ where: { id } });
      if (!existing) return null;
      if (patch.isCatchAll) {
        await tx.domainMailbox.updateMany({
          where: { isCatchAll: true, id: { not: id } },
          data: { isCatchAll: false },
        });
      }
      return tx.domainMailbox.update({
        where: { id },
        data: {
          ...(typeof patch.isActive === "boolean" ? { isActive: patch.isActive } : {}),
          ...(typeof patch.isCatchAll === "boolean" ? { isCatchAll: patch.isCatchAll } : {}),
          ...(typeof patch.canSend === "boolean" ? { canSend: patch.canSend } : {}),
          ...(typeof patch.canReceive === "boolean" ? { canReceive: patch.canReceive } : {}),
          ...(typeof patch.displayName === "string" ? { displayName: patch.displayName.trim() } : {}),
        },
      });
    });
    return updated ? mapMailboxRow(updated) : null;
  },

  async findMessageByRfcId(rfcMessageId: string): Promise<MailMessageDTO | null> {
    if (useMemoryMode()) return DomainMailMemoryStore.findMessageByRfcId(rfcMessageId);
    const row: MemMessage | null = await prisma.mailMessage.findUnique({ where: { rfcMessageId } });
    return row ? mapMessageRow(row) : null;
  },

  async findThreadForInbound(input: {
    mailboxId: string;
    externalEmail: string;
    inReplyTo?: string | null;
    references?: string[];
  }): Promise<MailThreadDTO | null> {
    const refIds = [input.inReplyTo, ...(input.references || [])].filter(
      (v): v is string => Boolean(v && v.trim())
    );
    if (useMemoryMode()) {
      return DomainMailMemoryStore.findThreadForInbound({
        mailboxId: input.mailboxId,
        externalEmail: input.externalEmail,
        refIds,
      });
    }

    if (refIds.length > 0) {
      const refMsg = (await prisma.mailMessage.findFirst({
        where: { rfcMessageId: { in: refIds } },
        include: { thread: { include: { mailbox: true, labels: { include: { label: true } } } } },
      })) as { thread: PrismaThreadWithRelations | null } | null;
      if (refMsg?.thread) return mapPrismaThread(refMsg.thread, false);
    }

    const fallback = (await prisma.mailThread.findFirst({
      where: { mailboxId: input.mailboxId, externalEmail: normalizeEmailAddress(input.externalEmail) },
      orderBy: { lastMessageAt: "desc" },
      include: { mailbox: true, labels: { include: { label: true } } },
    })) as PrismaThreadWithRelations | null;
    return fallback ? mapPrismaThread(fallback, false) : null;
  },

  async appendMessageToThread(input: {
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
  }): Promise<{ threadId: string; message: MailMessageDTO }> {
    if (useMemoryMode()) return DomainMailMemoryStore.appendMessage(input);

    const now = new Date();
    let threadId: string;
    if (!input.threadId) {
      const created = (await prisma.mailThread.create({
        data: {
          mailboxId: input.mailboxId,
          subject: input.subject,
          externalEmail: normalizeEmailAddress(input.externalEmail),
          externalName: input.externalName ?? null,
          folder: input.folder,
          source: input.source,
          unreadCount: input.direction === "INBOUND" ? 1 : 0,
          lastMessageAt: now,
        },
      })) as { id: string };
      threadId = created.id;
    } else {
      threadId = input.threadId;
      await prisma.mailThread.update({
        where: { id: threadId },
        data: {
          lastMessageAt: now,
          ...(input.direction === "INBOUND"
            ? { unreadCount: { increment: 1 }, folder: "INBOX", repliedAt: now }
            : {}),
        },
      });
    }

    const msg: MemMessage = await prisma.mailMessage.create({
      data: {
        threadId,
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
      },
    });
    return { threadId, message: mapMessageRow(msg) };
  },

  async listThreads(filters?: {
    mailboxId?: string;
    folder?: MailFolder;
    source?: MailThreadSource;
    limit?: number;
  }): Promise<MailThreadDTO[]> {
    if (useMemoryMode()) return DomainMailMemoryStore.listThreads(filters);
    const limit = Math.min(Math.max(filters?.limit ?? 50, 1), 100);
    const rows = (await prisma.mailThread.findMany({
      where: {
        ...(filters?.mailboxId ? { mailboxId: filters.mailboxId } : {}),
        ...(filters?.folder ? { folder: filters.folder } : {}),
        ...(filters?.source ? { source: filters.source } : {}),
      },
      include: {
        mailbox: true,
        messages: { orderBy: { createdAt: "desc" }, take: 1 },
        labels: { include: { label: true } },
      },
      orderBy: { lastMessageAt: "desc" },
      take: limit,
    })) as PrismaThreadWithRelations[];
    return rows.map((t) => mapPrismaThread(t, true));
  },

  async getThreadMessages(threadId: string): Promise<MailMessageDTO[]> {
    if (useMemoryMode()) return DomainMailMemoryStore.getThreadMessages(threadId);
    const rows: MemMessage[] = await prisma.mailMessage.findMany({
      where: { threadId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map(mapMessageRow);
  },

  async markThreadRead(threadId: string): Promise<void> {
    if (useMemoryMode()) {
      DomainMailMemoryStore.markThreadRead(threadId);
      return;
    }
    await prisma.mailThread.updateMany({ where: { id: threadId }, data: { unreadCount: 0 } });
  },

  async hasInboundReplyFrom(email: string): Promise<boolean> {
    if (useMemoryMode()) return DomainMailMemoryStore.hasInboundReplyFrom(email);
    const count = await prisma.mailMessage.count({
      where: { direction: "INBOUND", fromEmail: normalizeEmailAddress(email) },
    });
    return count > 0;
  },

  async upsertSuppression(input: {
    email: string;
    reason: MailSuppressionReason;
    source: string;
  }): Promise<MailSuppressionDTO> {
    if (useMemoryMode()) return DomainMailMemoryStore.upsertSuppression(input);
    const email = normalizeEmailAddress(input.email);
    const row: MemSuppression = await prisma.mailSuppression.upsert({
      where: { email },
      update: { reason: input.reason, source: input.source },
      create: { email, reason: input.reason, source: input.source },
    });
    return mapSuppressionRow(row);
  },

  async findSuppressionByEmail(email: string): Promise<MailSuppressionDTO | null> {
    if (useMemoryMode()) return DomainMailMemoryStore.findSuppressionByEmail(email);
    const row: MemSuppression | null = await prisma.mailSuppression.findUnique({
      where: { email: normalizeEmailAddress(email) },
    });
    return row ? mapSuppressionRow(row) : null;
  },

  async listSuppressions(limit: number = 100): Promise<MailSuppressionDTO[]> {
    const safeLimit = Math.min(Math.max(limit, 1), 200);
    if (useMemoryMode()) return DomainMailMemoryStore.listSuppressions(safeLimit);
    const rows: MemSuppression[] = await prisma.mailSuppression.findMany({
      orderBy: { createdAt: "desc" },
      take: safeLimit,
    });
    return rows.map(mapSuppressionRow);
  },

  async removeSuppression(email: string): Promise<boolean> {
    if (useMemoryMode()) return DomainMailMemoryStore.removeSuppression(email);
    const res = await prisma.mailSuppression.deleteMany({
      where: { email: normalizeEmailAddress(email) },
    });
    return res.count > 0;
  },
};
