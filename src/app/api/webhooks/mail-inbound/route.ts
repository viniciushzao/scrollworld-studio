/**
 * POST /api/webhooks/mail-inbound
 *
 * Receives parsed inbound emails from the Cloudflare Email Routing Worker.
 * Validates HMAC-SHA256 signature (`x-mail-signature`, `x-mail-timestamp`),
 * enforces 512 KB payload limit, and applies rate limiting.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  checkRateLimitAsync,
  createRateLimitHeaders,
  getClientIp,
  RateLimitPresets,
} from "@/lib/security/rate-limit";
import { verifyInboundSignature } from "@/services/mail/mail-security.service";
import { DomainMailService } from "@/services/mail/domain-mail.service";
import { DomainMailRepository } from "@/lib/db/domain-mail-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_INBOUND_BYTES = 512 * 1024;

const InboundMailSchema = z.object({
  to: z.string().email().max(320),
  from: z.string().email().max(320),
  fromName: z.string().max(200).nullable().optional(),
  subject: z.string().max(500).default("(Sem assunto)"),
  textBody: z.string().max(500_000).default(""),
  htmlBody: z.string().max(500_000).nullable().optional(),
  rfcMessageId: z.string().max(320).nullable().optional(),
  inReplyTo: z.string().max(320).nullable().optional(),
  references: z.array(z.string().max(320)).max(30).optional(),
  receivedAtIso: z.string().max(64).optional(),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  const ip = getClientIp(request);
  const rl = await checkRateLimitAsync(ip, RateLimitPresets.MAIL_INBOUND_WEBHOOK);
  if (!rl.success) {
    return NextResponse.json(
      { success: false, error: "Rate limit exceeded" },
      { status: 429, headers: createRateLimitHeaders(rl) }
    );
  }

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_INBOUND_BYTES) {
    return NextResponse.json(
      { success: false, code: "PAYLOAD_TOO_LARGE", error: "Payload excede 512 KB." },
      { status: 413 }
    );
  }

  const tsHeader = request.headers.get("x-mail-timestamp");
  const sigHeader = request.headers.get("x-mail-signature") || "";
  const timestampSec = tsHeader ? Number(tsHeader) : NaN;
  const secret = process.env.MAIL_INBOUND_SECRET?.trim();

  if (!verifyInboundSignature(rawBody, timestampSec, sigHeader, secret)) {
    return NextResponse.json(
      { success: false, code: "UNAUTHORIZED_WEBHOOK", error: "Assinatura HMAC inválida ou expirada." },
      { status: 401 }
    );
  }

  let jsonBody: unknown;
  try {
    jsonBody = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { success: false, code: "INVALID_JSON", error: "JSON inválido." },
      { status: 400 }
    );
  }

  const parsed = InboundMailSchema.safeParse(jsonBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, code: "VALIDATION_ERROR", error: parsed.error.issues[0]?.message || "Payload inválido." },
      { status: 400 }
    );
  }

  await DomainMailRepository.ensureDefaultMailboxes();
  const result = await DomainMailService.ingestInbound(parsed.data);

  if (result.status === "NOT_FOUND") {
    return NextResponse.json(
      { success: false, code: "MAILBOX_NOT_FOUND", error: result.reason },
      { status: 404 }
    );
  }
  if (result.status === "INVALID") {
    return NextResponse.json(
      { success: false, code: "INVALID_ADDRESS", error: result.reason },
      { status: 400 }
    );
  }

  return NextResponse.json(
    { success: true, data: result },
    { status: result.status === "INGESTED" ? 201 : 200 }
  );
}
