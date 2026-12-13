/**
 * Domain Mail Service (`orbitflow.space`)
 *
 * Unifies outbound sending via Brevo API v3, RFC 5322 thread linking,
 * inbound Cloudflare Worker ingestion, and outbound-sender suppression sync.
 */

import * as crypto from "node:crypto";
import { BrevoEmailProvider } from "@/services/email/brevo.provider";
import { DomainMailRepository } from "@/lib/db/domain-mail-repository";
import {
  assertSafeHeaderValue,
  createUnsubscribeToken,
  getConfiguredMailDomain,
  isValidEmailFormat,
  normalizeEmailAddress,
  sanitizeEmailHtml,
} from "@/services/mail/mail-security.service";
import {
  InboundIngestResult,
  InboundMailWebhookPayload,
  MailMessageDTO,
  OutboundSyncCheckResult,
  OutboundSyncRecordInput,
  SendDomainMailInput,
  SendDomainMailResult,
} from "@/types/domain-mail.types";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildHtmlFromText(text: string): string {
  const safe = escapeHtml(text).replace(/\r?\n/g, "<br/>");
  return `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 14px; line-height: 1.55; color: #1d1d1f;">${safe}</div>`;
}

export const DomainMailService = {
  async sendEmail(input: SendDomainMailInput): Promise<SendDomainMailResult> {
    if (
      !assertSafeHeaderValue(input.fromAddress) ||
      !assertSafeHeaderValue(input.toEmail) ||
      !assertSafeHeaderValue(input.subject) ||
      (input.toName && !assertSafeHeaderValue(input.toName))
    ) {
      return {
        success: false,
        code: "HEADER_INJECTION",
        error: "Quebra de linha inválida detectada nos cabeçalhos do email.",
      };
    }

    if (!isValidEmailFormat(input.toEmail)) {
      return {
        success: false,
        code: "INVALID_RECIPIENT",
        error: "Endereço de destinatário inválido.",
      };
    }

    const fromNormalized = normalizeEmailAddress(input.fromAddress);
    const toNormalized = normalizeEmailAddress(input.toEmail);
    const mailbox = await DomainMailRepository.findMailboxByAddress(fromNormalized);

    if (!mailbox) {
      return {
        success: false,
        code: "MAILBOX_NOT_FOUND",
        error: `Caixa remetente '${fromNormalized}' não encontrada no domínio.`,
      };
    }

    if (!mailbox.isActive) {
      return {
        success: false,
        code: "MAILBOX_INACTIVE",
        error: `Caixa remetente '${fromNormalized}' está desativada.`,
      };
    }

    if (!input.skipSuppressionCheck) {
      const suppression = await DomainMailRepository.findSuppressionByEmail(toNormalized);
      if (suppression) {
        return {
          success: false,
          code: "SUPPRESSED_RECIPIENT",
          error: `Destinatário '${toNormalized}' está suprimido (${suppression.reason}).`,
        };
      }
    }

    const domain = getConfiguredMailDomain();
    const rfcMessageId = `<${crypto.randomUUID()}@${domain}>`;
    let inReplyTo: string | null = null;
    let references: string[] = [];

    if (input.threadId) {
      const prevMessages = await DomainMailRepository.getThreadMessages(input.threadId);
      const rfcChain = prevMessages
        .map((m) => m.rfcMessageId)
        .filter((id): id is string => Boolean(id));
      if (rfcChain.length > 0) {
        inReplyTo = rfcChain[rfcChain.length - 1];
        references = rfcChain.slice(-10);
      }
    }

    const headers: Record<string, string> = { "Message-ID": rfcMessageId };
    if (inReplyTo) headers["In-Reply-To"] = inReplyTo;
    if (references.length > 0) headers["References"] = references.join(" ");

    const htmlContent = input.htmlBody
      ? sanitizeEmailHtml(input.htmlBody)
      : buildHtmlFromText(input.textBody);

    const providerRes = await BrevoEmailProvider.sendTransactionalEmail({
      toEmail: toNormalized,
      toName: input.toName?.trim() || toNormalized.split("@")[0],
      subject: input.subject.trim(),
      htmlContent,
      textContent: input.textBody,
      sender: { name: mailbox.displayName, email: mailbox.address },
      replyTo: mailbox.address,
      headers,
      tags: ["domain-mail", input.source === "OUTBOUND_AGENT" ? "outreach" : "manual"],
    });

    if (!providerRes.success) {
      return {
        success: false,
        code: "PROVIDER_ERROR",
        error: providerRes.error || "Falha ao enviar email pela Brevo.",
      };
    }

    const saved = await DomainMailRepository.appendMessageToThread({
      threadId: input.threadId,
      mailboxId: mailbox.id,
      subject: input.subject.trim(),
      externalEmail: toNormalized,
      externalName: input.toName?.trim() || null,
      folder: "SENT",
      source: input.source ?? "MANUAL",
      direction: "OUTBOUND",
      fromEmail: mailbox.address,
      fromName: mailbox.displayName,
      toEmail: toNormalized,
      toName: input.toName?.trim() || null,
      textBody: input.textBody,
      htmlBody: htmlContent,
      rfcMessageId,
      inReplyTo,
      references,
      providerMessageId: providerRes.messageId || null,
    });

    return {
      success: true,
      threadId: saved.threadId,
      message: saved.message,
      providerMessageId: providerRes.messageId,
    };
  },

  async ingestInbound(payload: InboundMailWebhookPayload): Promise<InboundIngestResult> {
    if (!isValidEmailFormat(payload.to) || !isValidEmailFormat(payload.from)) {
      return { status: "INVALID", reason: "Remetente ou destinatário inválido." };
    }

    const toNormalized = normalizeEmailAddress(payload.to);
    const fromNormalized = normalizeEmailAddress(payload.from);

    if (payload.rfcMessageId) {
      const existingMsg = await DomainMailRepository.findMessageByRfcId(payload.rfcMessageId);
      if (existingMsg) {
        return {
          status: "DUPLICATE",
          threadId: existingMsg.threadId,
          messageId: existingMsg.id,
        };
      }
    }

    let mailbox = await DomainMailRepository.findMailboxByAddress(toNormalized);
    if (!mailbox) {
      mailbox = await DomainMailRepository.findCatchAllMailbox();
    }

    if (!mailbox || !mailbox.isActive) {
      return {
        status: "NOT_FOUND",
        reason: `Nenhuma caixa ativa ou catch-all para '${toNormalized}'.`,
      };
    }

    const existingThread = await DomainMailRepository.findThreadForInbound({
      mailboxId: mailbox.id,
      externalEmail: fromNormalized,
      inReplyTo: payload.inReplyTo,
      references: payload.references,
    });

    const sanitizedHtml = payload.htmlBody ? sanitizeEmailHtml(payload.htmlBody) : null;
    try {
      const saved = await DomainMailRepository.appendMessageToThread({
        threadId: existingThread?.id,
        mailboxId: mailbox.id,
        subject: payload.subject.trim() || "(Sem assunto)",
        externalEmail: fromNormalized,
        externalName: payload.fromName?.trim() || null,
        folder: "INBOX",
        source: existingThread?.source ?? "INBOUND",
        direction: "INBOUND",
        fromEmail: fromNormalized,
        fromName: payload.fromName?.trim() || null,
        toEmail: toNormalized,
        toName: mailbox.displayName,
        textBody: payload.textBody,
        htmlBody: sanitizedHtml,
        rfcMessageId: payload.rfcMessageId ?? null,
        inReplyTo: payload.inReplyTo ?? null,
        references: payload.references ?? [],
      });

      return {
        status: "INGESTED",
        threadId: saved.threadId,
        messageId: saved.message.id,
        mailboxAddress: mailbox.address,
      };
    } catch (err: unknown) {
      const prismaCode =
        typeof err === "object" && err !== null && "code" in err
          ? (err as { code?: string }).code
          : undefined;
      if (prismaCode === "P2002" && payload.rfcMessageId) {
        return { status: "DUPLICATE" };
      }
      throw err;
    }
  },

  async checkOutboundEligibility(email: string): Promise<OutboundSyncCheckResult> {
    if (!isValidEmailFormat(email)) {
      return { email, allowed: false, reason: "INVALID_EMAIL" };
    }
    const normalized = normalizeEmailAddress(email);
    const suppression = await DomainMailRepository.findSuppressionByEmail(normalized);
    if (suppression) {
      return {
        email: normalized,
        allowed: false,
        reason: "SUPPRESSED",
        suppressionReason: suppression.reason,
      };
    }
    const hasReply = await DomainMailRepository.hasInboundReplyFrom(normalized);
    if (hasReply) {
      return { email: normalized, allowed: false, reason: "ALREADY_REPLIED" };
    }
    const siteUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "https://orbitflow.space").replace(/\/$/, "");
    const unsubToken = createUnsubscribeToken(normalized);
    return {
      email: normalized,
      allowed: true,
      reason: "ALLOWED",
      unsubscribeUrl: `${siteUrl}/api/mail/unsubscribe?token=${encodeURIComponent(unsubToken)}`,
    };
  },

  async recordAgentOutbound(input: OutboundSyncRecordInput): Promise<MailMessageDTO> {
    await DomainMailRepository.ensureDefaultMailboxes();
    const defaultFrom =
      process.env.OUTBOUND_FROM_EMAIL || `commercial@${getConfiguredMailDomain()}`;
    const fromNormalized = normalizeEmailAddress(input.fromAddress || defaultFrom);
    let mailbox = await DomainMailRepository.findMailboxByAddress(fromNormalized);
    if (!mailbox) {
      const localPart = fromNormalized.split("@")[0] || "commercial";
      mailbox = await DomainMailRepository.createMailbox({
        localPart,
        displayName: "OrbitFlow Commercial",
      });
    }

    const saved = await DomainMailRepository.appendMessageToThread({
      mailboxId: mailbox.id,
      subject: input.subject.trim(),
      externalEmail: normalizeEmailAddress(input.toEmail),
      externalName: input.toName?.trim() || null,
      folder: "SENT",
      source: "OUTBOUND_AGENT",
      direction: "OUTBOUND",
      fromEmail: mailbox.address,
      fromName: mailbox.displayName,
      toEmail: normalizeEmailAddress(input.toEmail),
      toName: input.toName?.trim() || null,
      textBody: input.textBody,
      htmlBody: buildHtmlFromText(input.textBody),
      rfcMessageId: input.rfcMessageId ?? null,
      providerMessageId: input.providerMessageId ?? null,
    });

    return saved.message;
  },
};
