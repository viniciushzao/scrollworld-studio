/**
 * GET / POST / PATCH / DELETE /api/admin/mail/mailboxes
 *
 * Strictly restricted to MAIL_HUB_OWNER_EMAIL (`vihsp14@gmail.com`).
 * Manages `@orbitflow.space` mailboxes and individual send/receive controls.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireMailHubOwner } from "@/lib/security/require-mail-hub-owner";
import { DomainMailRepository } from "@/lib/db/domain-mail-repository";
import { DomainMailHubRepository } from "@/lib/db/domain-mail-hub.repository";
import { getConfiguredMailDomain, validateLocalPart } from "@/services/mail/mail-security.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

const CreateMailboxSchema = z.object({
  localPart: z.string().min(1).max(64),
  displayName: z.string().min(1).max(120),
  isCatchAll: z.boolean().optional(),
  canSend: z.boolean().optional(),
  canReceive: z.boolean().optional(),
});

const PatchMailboxSchema = z.object({
  id: z.string().min(1).max(120),
  isActive: z.boolean().optional(),
  isCatchAll: z.boolean().optional(),
  canSend: z.boolean().optional(),
  canReceive: z.boolean().optional(),
  displayName: z.string().min(1).max(120).optional(),
});

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await requireMailHubOwner(request);
  if (denied) return denied;

  const mailboxes = await DomainMailRepository.ensureDefaultMailboxes();
  const counts = await DomainMailHubRepository.getMailboxCounts();
  return NextResponse.json(
    { success: true, domain: getConfiguredMailDomain(), data: mailboxes, counts },
    { headers: NO_STORE_HEADERS }
  );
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

  const parsed = CreateMailboxSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || "Dados inválidos." },
      { status: 400 }
    );
  }

  const localCheck = validateLocalPart(parsed.data.localPart);
  if (!localCheck.valid) {
    return NextResponse.json(
      { success: false, error: localCheck.error || "Identificador inválido." },
      { status: 400 }
    );
  }

  const domain = getConfiguredMailDomain();
  const existing = await DomainMailRepository.findMailboxByAddress(`${localCheck.normalized}@${domain}`);
  if (existing) {
    return NextResponse.json(
      { success: false, error: `A caixa ${existing.address} já existe.` },
      { status: 409 }
    );
  }

  const created = await DomainMailRepository.createMailbox({
    localPart: localCheck.normalized,
    displayName: parsed.data.displayName,
    isCatchAll: parsed.data.isCatchAll,
    canSend: parsed.data.canSend,
    canReceive: parsed.data.canReceive,
  });

  return NextResponse.json(
    { success: true, data: created },
    { status: 201, headers: NO_STORE_HEADERS }
  );
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await requireMailHubOwner(request);
  if (denied) return denied;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "JSON inválido." }, { status: 400 });
  }

  const parsed = PatchMailboxSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "Dados inválidos." }, { status: 400 });
  }

  const updated = await DomainMailRepository.updateMailbox(parsed.data.id, {
    isActive: parsed.data.isActive,
    isCatchAll: parsed.data.isCatchAll,
    canSend: parsed.data.canSend,
    canReceive: parsed.data.canReceive,
    displayName: parsed.data.displayName,
  });
  if (!updated) {
    return NextResponse.json({ success: false, error: "Caixa não encontrada." }, { status: 404 });
  }

  return NextResponse.json({ success: true, data: updated }, { headers: NO_STORE_HEADERS });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await requireMailHubOwner(request);
  if (denied) return denied;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ success: false, error: "Parâmetro 'id' é obrigatório." }, { status: 400 });
  }

  const res = await DomainMailHubRepository.deleteMailbox(id);
  if (!res.deleted) {
    if (res.reason === "LAST_ACTIVE_MAILBOX") {
      return NextResponse.json(
        { success: false, code: "LAST_ACTIVE_MAILBOX", error: "Mantenha pelo menos uma caixa ativa." },
        { status: 409 }
      );
    }
    return NextResponse.json({ success: false, error: "Caixa não encontrada." }, { status: 404 });
  }

  return NextResponse.json({ success: true, deleted: true }, { headers: NO_STORE_HEADERS });
}
