/**
 * PATCH / DELETE /api/admin/mail/threads/[id]
 *
 * Restricted to MAIL_HUB_OWNER_EMAIL (`vihsp14@gmail.com`).
 * PATCH updates folder (INBOX/ARCHIVED/SPAM/TRASH), isStarred, unreadCount, or labelIds.
 * DELETE permanently deletes a thread ONLY if it is already in TRASH.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireMailHubOwner } from "@/lib/security/require-mail-hub-owner";
import { DomainMailHubRepository } from "@/lib/db/domain-mail-hub.repository";
import { MailFolder } from "@/types/domain-mail.types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

const UpdateThreadSchema = z.object({
  folder: z.enum(["INBOX", "SENT", "ARCHIVED", "SPAM", "TRASH"]).optional(),
  isStarred: z.boolean().optional(),
  unreadCount: z.number().int().min(0).max(999).optional(),
  labelIds: z.array(z.string().min(1).max(120)).max(30).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const denied = await requireMailHubOwner(request);
  if (denied) return denied;

  const { id } = await context.params;
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "JSON inválido." }, { status: 400 });
  }

  const parsed = UpdateThreadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || "Dados inválidos." },
      { status: 400 }
    );
  }

  const updated = await DomainMailHubRepository.updateThread(id, {
    ...parsed.data,
    folder: parsed.data.folder as MailFolder | undefined,
  });

  if (!updated) {
    return NextResponse.json({ success: false, error: "Conversa não encontrada." }, { status: 404 });
  }

  return NextResponse.json({ success: true, data: updated }, { headers: NO_STORE_HEADERS });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const denied = await requireMailHubOwner(request);
  if (denied) return denied;

  const { id } = await context.params;
  const result = await DomainMailHubRepository.deleteThreadPermanently(id);

  if (!result.deleted) {
    if (result.reason === "NOT_IN_TRASH") {
      return NextResponse.json(
        {
          success: false,
          code: "NOT_IN_TRASH",
          error: "Mova a conversa para Excluídos antes de apagar definitivamente.",
        },
        { status: 409 }
      );
    }
    return NextResponse.json({ success: false, error: "Conversa não encontrada." }, { status: 404 });
  }

  return NextResponse.json({ success: true, deleted: true }, { headers: NO_STORE_HEADERS });
}
