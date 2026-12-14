/**
 * POST /api/admin/mail/drafts/[id]/send
 *
 * Restricted to MAIL_HUB_OWNER_EMAIL (`vihsp14@gmail.com`).
 * Dispatches a saved draft via Brevo and deletes it atomically.
 */

import { NextRequest, NextResponse } from "next/server";
import { requireMailHubOwner } from "@/lib/security/require-mail-hub-owner";
import { checkRateLimitAsync, getClientIp, RateLimitPresets } from "@/lib/security/rate-limit";
import { DomainMailService } from "@/services/mail/domain-mail.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const denied = await requireMailHubOwner(request);
  if (denied) return denied;

  const rl = await checkRateLimitAsync(getClientIp(request), RateLimitPresets.MAIL_ADMIN_SEND);
  if (!rl.success) {
    return NextResponse.json({ success: false, error: "Rate limit exceeded" }, { status: 429 });
  }

  const { id } = await context.params;
  const result = await DomainMailService.sendDraft(id);

  if (!result.success) {
    if (result.draftNotFound) {
      return NextResponse.json({ success: false, error: result.error }, { status: 404 });
    }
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
