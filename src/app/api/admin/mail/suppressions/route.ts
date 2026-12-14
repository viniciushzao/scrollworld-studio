/**
 * GET / POST / DELETE /api/admin/mail/suppressions
 *
 * Strictly restricted to ADMIN role. Manages LGPD opt-out and bounce suppressions.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireMailHubOwner } from "@/lib/security/require-mail-hub-owner";
import { DomainMailRepository } from "@/lib/db/domain-mail-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

const AddSuppressionSchema = z.object({
  email: z.string().email().max(320),
  reason: z.enum(["OPTED_OUT", "HARD_BOUNCE", "INVALID_EMAIL", "SPAM_COMPLAINT"]).default("OPTED_OUT"),
});

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await requireMailHubOwner(request);
  if (denied) return denied;

  const suppressions = await DomainMailRepository.listSuppressions(150);
  return NextResponse.json({ success: true, data: suppressions }, { headers: NO_STORE_HEADERS });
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

  const parsed = AddSuppressionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "Email inválido." }, { status: 400 });
  }

  const saved = await DomainMailRepository.upsertSuppression({
    email: parsed.data.email,
    reason: parsed.data.reason,
    source: "admin_manual",
  });
  return NextResponse.json({ success: true, data: saved }, { status: 201, headers: NO_STORE_HEADERS });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await requireMailHubOwner(request);
  if (denied) return denied;

  const email = new URL(request.url).searchParams.get("email");
  if (!email) {
    return NextResponse.json({ success: false, error: "Parâmetro 'email' é obrigatório." }, { status: 400 });
  }

  const removed = await DomainMailRepository.removeSuppression(email);
  return NextResponse.json({ success: true, removed }, { headers: NO_STORE_HEADERS });
}
