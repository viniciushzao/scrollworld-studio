/**
 * Dual-Mode Repository for OrbitFlow Mail Hub Drafts and Labels
 */

import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";
import { MailDraftDTO, MailLabelDTO, SaveMailDraftInput } from "@/types/domain-mail.types";
import { normalizeEmailAddress } from "@/services/mail/mail-security.service";
import { DomainMailHubMemoryStore } from "@/lib/db/domain-mail-hub-memory.store";

export interface PrismaLabelRow {
  id: string;
  name: string;
  color: string;
  createdAt: Date;
}

interface PrismaDraftRow {
  id: string;
  mailboxId: string;
  mailbox: { address: string };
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

function useMemoryMode(): boolean {
  return (
    process.env.NODE_ENV === "test" ||
    process.env.MAIL_FORCE_MEMORY === "true" ||
    !isDatabaseConfigured()
  );
}

export function mapHubLabelRow(row: PrismaLabelRow): MailLabelDTO {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    createdAtIso: row.createdAt.toISOString(),
  };
}

function mapDraftRow(row: PrismaDraftRow): MailDraftDTO {
  return {
    id: row.id,
    mailboxId: row.mailboxId,
    mailboxAddress: row.mailbox.address,
    threadId: row.threadId,
    toEmail: row.toEmail,
    toName: row.toName,
    ccEmails: row.ccEmails ?? [],
    bccEmails: row.bccEmails ?? [],
    subject: row.subject,
    textBody: row.textBody,
    includeSignature: row.includeSignature,
    createdAtIso: row.createdAt.toISOString(),
    updatedAtIso: row.updatedAt.toISOString(),
  };
}

export const DomainMailDraftsLabelsRepository = {
  async listDrafts(mailboxId?: string): Promise<MailDraftDTO[]> {
    if (useMemoryMode()) return DomainMailHubMemoryStore.listDrafts(mailboxId);
    const rows = (await prisma.mailDraft.findMany({
      where: mailboxId ? { mailboxId } : undefined,
      include: { mailbox: true },
      orderBy: { updatedAt: "desc" },
    })) as PrismaDraftRow[];
    return rows.map(mapDraftRow);
  },

  async getDraftById(id: string): Promise<MailDraftDTO | null> {
    if (useMemoryMode()) return DomainMailHubMemoryStore.getDraftById(id);
    const row = (await prisma.mailDraft.findUnique({
      where: { id },
      include: { mailbox: true },
    })) as PrismaDraftRow | null;
    return row ? mapDraftRow(row) : null;
  },

  async saveDraft(input: SaveMailDraftInput): Promise<MailDraftDTO> {
    if (useMemoryMode()) return DomainMailHubMemoryStore.saveDraft(input);

    if (input.id) {
      const existing = await prisma.mailDraft.findUnique({ where: { id: input.id } });
      if (existing) {
        const updated = (await prisma.mailDraft.update({
          where: { id: input.id },
          data: {
            mailboxId: input.mailboxId,
            ...(input.threadId !== undefined ? { threadId: input.threadId } : {}),
            ...(input.toEmail !== undefined ? { toEmail: input.toEmail.trim() } : {}),
            ...(input.toName !== undefined ? { toName: input.toName } : {}),
            ...(input.ccEmails !== undefined ? { ccEmails: input.ccEmails.map(normalizeEmailAddress) } : {}),
            ...(input.bccEmails !== undefined ? { bccEmails: input.bccEmails.map(normalizeEmailAddress) } : {}),
            ...(input.subject !== undefined ? { subject: input.subject } : {}),
            ...(input.textBody !== undefined ? { textBody: input.textBody } : {}),
            ...(input.includeSignature !== undefined ? { includeSignature: input.includeSignature } : {}),
          },
          include: { mailbox: true },
        })) as PrismaDraftRow;
        return mapDraftRow(updated);
      }
    }

    const created = (await prisma.mailDraft.create({
      data: {
        mailboxId: input.mailboxId,
        threadId: input.threadId ?? null,
        toEmail: (input.toEmail || "").trim(),
        toName: input.toName ?? null,
        ccEmails: (input.ccEmails || []).map(normalizeEmailAddress),
        bccEmails: (input.bccEmails || []).map(normalizeEmailAddress),
        subject: input.subject || "",
        textBody: input.textBody || "",
        includeSignature: input.includeSignature ?? true,
      },
      include: { mailbox: true },
    })) as PrismaDraftRow;
    return mapDraftRow(created);
  },

  async deleteDraft(id: string): Promise<boolean> {
    if (useMemoryMode()) return DomainMailHubMemoryStore.deleteDraft(id);
    const res = await prisma.mailDraft.deleteMany({ where: { id } });
    return res.count > 0;
  },

  async listLabels(): Promise<MailLabelDTO[]> {
    if (useMemoryMode()) return DomainMailHubMemoryStore.listLabels();
    const rows = (await prisma.mailLabel.findMany({ orderBy: { name: "asc" } })) as PrismaLabelRow[];
    return rows.map(mapHubLabelRow);
  },

  async createLabel(name: string, color: string = "#2997ff"): Promise<MailLabelDTO> {
    if (useMemoryMode()) return DomainMailHubMemoryStore.createLabel(name, color);
    const row = (await prisma.mailLabel.upsert({
      where: { name: name.trim() },
      update: {},
      create: { name: name.trim(), color },
    })) as PrismaLabelRow;
    return mapHubLabelRow(row);
  },

  async deleteLabel(id: string): Promise<boolean> {
    if (useMemoryMode()) return DomainMailHubMemoryStore.deleteLabel(id);
    const res = await prisma.mailLabel.deleteMany({ where: { id } });
    return res.count > 0;
  },

  async setThreadLabels(threadId: string, labelIds: string[]): Promise<MailLabelDTO[]> {
    if (useMemoryMode()) return DomainMailHubMemoryStore.setThreadLabels(threadId, labelIds);
    await prisma.$transaction(async (tx: typeof prisma) => {
      await tx.mailThreadLabel.deleteMany({ where: { threadId } });
      if (labelIds.length > 0) {
        await tx.mailThreadLabel.createMany({
          data: labelIds.map((labelId) => ({ threadId, labelId })),
          skipDuplicates: true,
        });
      }
    });
    const rows = (await prisma.mailThreadLabel.findMany({
      where: { threadId },
      include: { label: true },
    })) as Array<{ label: PrismaLabelRow }>;
    return rows.map((r) => mapHubLabelRow(r.label));
  },
};
