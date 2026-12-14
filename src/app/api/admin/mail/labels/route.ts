/**
 * GET / POST / DELETE /api/admin/mail/labels
 *
 * Restricted to MAIL_HUB_OWNER_EMAIL (`vihsp14@gmail.com`).
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireMailHubOwner } from "@/lib/security/require-mail-hub-owner";
import { DomainMailHubRepository } from "@/lib/db/domain-mail-hub.repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

const CreateLabelSchema = z.object({
  name: z.string().min(1).max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await requireMailHubOwner(request);
  if (denied) return denied;

  const labels = await DomainMailHubRepository.listLabels();
  return NextResponse.json({ success: true, data: labels }, { headers: NO_STORE_HEADERS });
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

  const parsed = CreateLabelSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || "Dados de marcador inválidos." },
      { status: 400 }
    );
  }

  const created = await DomainMailHubRepository.createLabel(
    parsed.data.name,
    parsed.data.color || "#2997ff"
  );
  return NextResponse.json({ success: true, data: created }, { status: 201, headers: NO_STORE_HEADERS });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await requireMailHubOwner(request);
  if (denied) return denied;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ success: false, error: "Parâmetro 'id' é obrigatório." }, { status: 400 });
  }

  const deleted = await DomainMailHubRepository.deleteLabel(id);
  if (!deleted) {
    return NextResponse.json({ success: false, error: "Marcador não encontrado." }, { status: 404 });
  }

  return NextResponse.json({ success: true, deleted: true }, { headers: NO_STORE_HEADERS });
}
