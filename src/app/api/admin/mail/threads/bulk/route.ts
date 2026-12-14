/**
 * POST /api/admin/mail/threads/bulk
 *
 * Restricted to MAIL_HUB_OWNER_EMAIL (`vihsp14@gmail.com`).
 * Executes bulk Gmail thread operations or empties Trash.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireMailHubOwner } from "@/lib/security/require-mail-hub-owner";
import { DomainMailHubRepository } from "@/lib/db/domain-mail-hub.repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

const EmptyTrashSchema = z.object({
  action: z.literal("EMPTY_TRASH"),
  mailboxId: z.string().max(120).optional(),
});

const BulkActionSchema = z.object({
  action: z.enum([
    "MARK_READ",
    "MARK_UNREAD",
    "STAR",
    "UNSTAR",
    "ARCHIVE",
    "MOVE_TO_TRASH",
    "RESTORE",
    "DELETE_FOREVER",
  ]),
  threadIds: z.array(z.string().min(1).max(120)).min(1).max(200),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await requireMailHubOwner(request);
  if (denied) return denied;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "JSON inválido." }, { status: 400 });
  }

  const emptyParsed = EmptyTrashSchema.safeParse(rawBody);
  if (emptyParsed.success) {
    const res = await DomainMailHubRepository.emptyTrash(emptyParsed.data.mailboxId);
    return NextResponse.json({ success: true, data: res }, { headers: NO_STORE_HEADERS });
  }

  const bulkParsed = BulkActionSchema.safeParse(rawBody);
  if (!bulkParsed.success) {
    return NextResponse.json(
      { success: false, error: bulkParsed.error.issues[0]?.message || "Ação em massa inválida." },
      { status: 400 }
    );
  }

  const res = await DomainMailHubRepository.bulkUpdateThreads(
    bulkParsed.data.threadIds,
    bulkParsed.data.action
  );
  return NextResponse.json({ success: true, data: res }, { headers: NO_STORE_HEADERS });
}
