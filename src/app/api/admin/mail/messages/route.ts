/**
 * GET / POST /api/admin/mail/messages
 *
 * Strictly restricted to MAIL_HUB_OWNER_EMAIL (`vihsp14@gmail.com`).
 * Lists threads with Gmail semantics (INBOX, STARRED, SENT, TRASH, ALL, search, labels)
 * or dispatches emails via Brevo with Cc/Bcc and PNG signature support.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireMailHubOwner } from "@/lib/security/require-mail-hub-owner";
import { checkRateLimitAsync, getClientIp, RateLimitPresets } from "@/lib/security/rate-limit";
import { DomainMailRepository } from "@/lib/db/domain-mail-repository";
import { DomainMailHubRepository } from "@/lib/db/domain-mail-hub.repository";
import { DomainMailService } from "@/services/mail/domain-mail.service";
import { MailHubView } from "@/types/domain-mail.types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

const ViewSchema = z.enum(["INBOX", "STARRED", "SENT", "DRAFTS", "ALL", "ARCHIVED", "SPAM", "TRASH"]);

const SendMailSchema = z.object({
  fromAddress: z.string().email().max(320),
  toEmail: z.string().email().max(320),
  toName: z.string().max(120).optional(),
  cc: z.array(z.string().email().max(320)).max(20).optional(),
  bcc: z.array(z.string().email().max(320)).max(20).optional(),
  subject: z.string().min(1).max(300),
  textBody: z.string().min(1).max(100_000),
  htmlBody: z.string().max(200_000).optional(),
  threadId: z.string().max(120).optional(),
  draftId: z.string().max(120).optional(),
  includeSignature: z.boolean().optional(),
});

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await requireMailHubOwner(request);
  if (denied) return denied;

  await DomainMailRepository.ensureDefaultMailboxes();
  const { searchParams } = new URL(request.url);
  const threadId = searchParams.get("threadId");

  if (threadId) {
    const messages = await DomainMailRepository.getThreadMessages(threadId);
    await DomainMailRepository.markThreadRead(threadId);
    return NextResponse.json({ success: true, data: { messages } }, { headers: NO_STORE_HEADERS });
  }

  const rawView = searchParams.get("view") || searchParams.get("folder");
  const parsedView = rawView ? ViewSchema.safeParse(rawView) : null;
  const mailboxId = searchParams.get("mailboxId") || undefined;
  const labelId = searchParams.get("labelId") || undefined;
  const q = searchParams.get("q") || undefined;
  const onlyUnread = searchParams.get("onlyUnread") === "true";
  const view: MailHubView = parsedView?.success ? parsedView.data : rawView ? "INBOX" : "ALL";

  const threads = await DomainMailHubRepository.listHubThreads({
    mailboxId,
    view,
    labelId,
    q,
    onlyUnread,
    limit: 80,
  });

  return NextResponse.json({ success: true, data: { threads } }, { headers: NO_STORE_HEADERS });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await requireMailHubOwner(request);
  if (denied) return denied;

  const rl = await checkRateLimitAsync(getClientIp(request), RateLimitPresets.MAIL_ADMIN_SEND);
  if (!rl.success) {
    return NextResponse.json({ success: false, error: "Rate limit exceeded" }, { status: 429 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "JSON inválido." }, { status: 400 });
  }

  const parsed = SendMailSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || "Dados inválidos." },
      { status: 400 }
    );
  }

  const result = await DomainMailService.sendEmail(parsed.data);
  if (!result.success) {
    const status =
      result.code === "MAILBOX_NOT_FOUND"
        ? 404
        : result.code === "SUPPRESSED_RECIPIENT"
          ? 409
          : result.code === "PROVIDER_ERROR"
            ? 502
            : 400;
    return NextResponse.json({ success: false, code: result.code, error: result.error }, { status });
  }

  return NextResponse.json({ success: true, data: result }, { status: 201, headers: NO_STORE_HEADERS });
}
