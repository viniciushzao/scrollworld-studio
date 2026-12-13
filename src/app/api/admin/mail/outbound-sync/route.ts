/**
 * GET / POST /api/admin/mail/outbound-sync
 *
 * Authenticates local-agent-server (`outbound-sender.ts`) via `x-agent-secret`.
 * GET checks lead eligibility against MailSuppression and inbound replies.
 * POST records dispatched cold emails into the unified `/admin/mail` inbox.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyAgentSyncSecret } from "@/services/mail/mail-security.service";
import { DomainMailService } from "@/services/mail/domain-mail.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RecordOutboundSchema = z.object({
  fromAddress: z.string().email().max(320).optional(),
  toEmail: z.string().email().max(320),
  toName: z.string().max(150).optional(),
  subject: z.string().min(1).max(300),
  textBody: z.string().min(1).max(50_000),
  providerMessageId: z.string().max(320).optional(),
  rfcMessageId: z.string().max(320).optional(),
});

function unauthorizedResponse(): NextResponse {
  return NextResponse.json(
    { success: false, code: "INVALID_AGENT_SECRET", error: "Missing or invalid 'x-agent-secret'." },
    { status: 401 }
  );
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!verifyAgentSyncSecret(request.headers.get("x-agent-secret"))) {
    return unauthorizedResponse();
  }

  const email = new URL(request.url).searchParams.get("email") || "";
  const result = await DomainMailService.checkOutboundEligibility(email);
  return NextResponse.json({ success: true, data: result });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!verifyAgentSyncSecret(request.headers.get("x-agent-secret"))) {
    return unauthorizedResponse();
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = RecordOutboundSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || "Invalid payload." },
      { status: 400 }
    );
  }

  const message = await DomainMailService.recordAgentOutbound(parsed.data);
  return NextResponse.json({ success: true, data: message }, { status: 201 });
}
