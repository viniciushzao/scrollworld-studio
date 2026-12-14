/**
 * GET / POST / DELETE /api/admin/mail/drafts
 *
 * Restricted to MAIL_HUB_OWNER_EMAIL (`vihsp14@gmail.com`).
 * Manages email drafts per `@orbitflow.space` mailbox.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireMailHubOwner } from "@/lib/security/require-mail-hub-owner";
import { DomainMailHubRepository } from "@/lib/db/domain-mail-hub.repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

const SaveDraftSchema = z.object({
  id: z.string().min(1).max(120).optional(),
  mailboxId: z.string().min(1).max(120),
  threadId: z.string().max(120).nullable().optional(),
  toEmail: z.string().max(320).optional(),
  toName: z.string().max(120).nullable().optional(),
  ccEmails: z.array(z.string().max(320)).max(20).optional(),
  bccEmails: z.array(z.string().max(320)).max(20).optional(),
  subject: z.string().max(300).optional(),
  textBody: z.string().max(100_000).optional(),
  includeSignature: z.boolean().optional(),
});

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await requireMailHubOwner(request);
  if (denied) return denied;

  const mailboxId = new URL(request.url).searchParams.get("mailboxId") || undefined;
  const drafts = await DomainMailHubRepository.listDrafts(mailboxId);
  return NextResponse.json({ success: true, data: drafts }, { headers: NO_STORE_HEADERS });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await requireMailHubOwner(request);
  if (denied) return denied;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "JSON inválido." }, { status: 400 });
  }

  const parsed = SaveDraftSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || "Dados de rascunho inválidos." },
      { status: 400 }
    );
  }

  const isUpdate = Boolean(parsed.data.id && (await DomainMailHubRepository.getDraftById(parsed.data.id)));
  const saved = await DomainMailHubRepository.saveDraft(parsed.data);

  return NextResponse.json(
    { success: true, data: saved },
    { status: isUpdate ? 200 : 201, headers: NO_STORE_HEADERS }
  );
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await requireMailHubOwner(request);
  if (denied) return denied;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ success: false, error: "Parâmetro 'id' é obrigatório." }, { status: 400 });
  }

  const deleted = await DomainMailHubRepository.deleteDraft(id);
  if (!deleted) {
    return NextResponse.json({ success: false, error: "Rascunho não encontrado." }, { status: 404 });
  }

  return NextResponse.json({ success: true, deleted: true }, { headers: NO_STORE_HEADERS });
}
