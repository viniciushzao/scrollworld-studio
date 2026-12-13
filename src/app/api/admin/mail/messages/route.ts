/**
 * GET / POST /api/admin/mail/messages
 *
 * Strictly restricted to ADMIN role. Lists inbox/sent threads or dispatches emails via Brevo.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminRequest } from "@/lib/security/require-admin";
import { checkRateLimitAsync, getClientIp, RateLimitPresets } from "@/lib/security/rate-limit";
import { DomainMailRepository } from "@/lib/db/domain-mail-repository";
import { DomainMailService } from "@/services/mail/domain-mail.service";
import { MailFolder, MailThreadSource } from "@/types/domain-mail.types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

const FolderSchema = z.enum(["INBOX", "SENT", "ARCHIVED", "SPAM"]);
const SourceSchema = z.enum(["MANUAL", "OUTBOUND_AGENT", "INBOUND"]);

const SendMailSchema = z.object({
  fromAddress: z.string().email().max(320),
  toEmail: z.string().email().max(320),
  toName: z.string().max(120).optional(),
  subject: z.string().min(1).max(300),
  textBody: z.string().min(1).max(100_000),
  htmlBody: z.string().max(200_000).optional(),
  threadId: z.string().max(120).optional(),
});

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await requireAdminRequest(request);
  if (denied) return denied;

  await DomainMailRepository.ensureDefaultMailboxes();
  const { searchParams } = new URL(request.url);
  const threadId = searchParams.get("threadId");

  if (threadId) {
    const messages = await DomainMailRepository.getThreadMessages(threadId);
    await DomainMailRepository.markThreadRead(threadId);
    return NextResponse.json({ success: true, data: { messages } }, { headers: NO_STORE_HEADERS });
  }

  const rawFolder = searchParams.get("folder");
  const rawSource = searchParams.get("source");
  const mailboxId = searchParams.get("mailboxId") || undefined;

  const parsedFolder = rawFolder ? FolderSchema.safeParse(rawFolder) : null;
  const parsedSource = rawSource ? SourceSchema.safeParse(rawSource) : null;

  const threads = await DomainMailRepository.listThreads({
    mailboxId,
    folder: parsedFolder?.success ? (parsedFolder.data as MailFolder) : undefined,
    source: parsedSource?.success ? (parsedSource.data as MailThreadSource) : undefined,
    limit: 60,
  });

  return NextResponse.json({ success: true, data: { threads } }, { headers: NO_STORE_HEADERS });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await requireAdminRequest(request);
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
