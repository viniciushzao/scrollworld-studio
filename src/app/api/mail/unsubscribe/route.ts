/**
 * GET / POST /api/mail/unsubscribe
 *
 * Public LGPD & RFC 8058 one-click opt-out endpoint.
 * Validates signed HMAC token and records email in MailSuppression (`OPTED_OUT`).
 */

import { NextRequest, NextResponse } from "next/server";
import { verifyUnsubscribeToken } from "@/services/mail/mail-security.service";
import { DomainMailRepository } from "@/lib/db/domain-mail-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function processOptOut(token: string | null): Promise<{ ok: boolean; email?: string }> {
  if (!token) return { ok: false };
  const verified = verifyUnsubscribeToken(token);
  if (!verified) return { ok: false };

  await DomainMailRepository.upsertSuppression({
    email: verified.email,
    reason: "OPTED_OUT",
    source: "unsubscribe_link",
  });
  return { ok: true, email: verified.email };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const token = request.nextUrl.searchParams.get("token");
  const result = await processOptOut(token);

  if (!result.ok) {
    return new NextResponse(
      "<!doctype html><html><body style=\"font-family:sans-serif;padding:32px\"><h2>Link de descadastro inválido ou expirado.</h2></body></html>",
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  const safeEmail = escapeHtml(result.email || "");
  return new NextResponse(
    `<!doctype html><html><body style="font-family:sans-serif;padding:32px;background:#0b0b0f;color:#f5f5f7"><h2>Descadastro confirmado</h2><p>O endereço <strong>${safeEmail}</strong> não receberá novos emails comerciais da OrbitFlow.</p></body></html>`,
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const token = request.nextUrl.searchParams.get("token");
  const result = await processOptOut(token);

  if (!result.ok) {
    return NextResponse.json(
      { success: false, error: "Token de descadastro inválido." },
      { status: 400 }
    );
  }

  return NextResponse.json({
    success: true,
    email: result.email,
    status: "OPTED_OUT",
  });
}
