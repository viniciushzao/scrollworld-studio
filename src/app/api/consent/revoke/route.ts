import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { BoundedMap } from "@/lib/db/BoundedMap";
import { getAuthenticatedUser } from "@/lib/security/auth";
import {
  appendConsentEvent,
  type ConsentChannel,
} from "@/lib/privacy/consent-ledger";
import {
  extractAuditClientIp,
  logPrivacyAudit,
} from "@/lib/privacy/audit-log";

const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_REVOKE_WRITES_PER_WINDOW = 20;
const revokeRateLimiter = new BoundedMap<string, { count: number; resetAt: number }>(5000);

const RevokeConsentSchema = z.object({
  purpose: z.string().trim().min(2).max(80),
  channel: z
    .enum([
      "WEB",
      "MOBILE_RN",
      "API",
      "SIGNUP",
      "SETTINGS_PAGE",
      "EMAIL_OPTIN",
      "COOKIE_BANNER",
    ])
    .default("SETTINGS_PAGE"),
  locale: z.enum(["pt-BR", "en", "zh-CN"]).optional(),
});

export async function POST(request: NextRequest) {
  const user = getAuthenticatedUser(request.headers);
  if (!user) {
    return NextResponse.json(
      { success: false, error: "Authentication required", code: "AUTH_REQUIRED" },
      { status: 401 }
    );
  }
  if (user.status !== "ATIVO") {
    return NextResponse.json(
      { success: false, error: "Verified account required", code: "EMAIL_NOT_VERIFIED" },
      { status: 403 }
    );
  }

  const now = Date.now();
  const limitEntry = revokeRateLimiter.get(user.id);
  if (!limitEntry || now > limitEntry.resetAt) {
    revokeRateLimiter.set(user.id, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else if (limitEntry.count >= MAX_REVOKE_WRITES_PER_WINDOW) {
    return NextResponse.json(
      { success: false, error: "Too many revocation requests", code: "RATE_LIMITED" },
      { status: 429 }
    );
  } else {
    limitEntry.count += 1;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid JSON payload", code: "INVALID_JSON" },
      { status: 400 }
    );
  }

  const parsed = RevokeConsentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: "Invalid revocation parameters",
        code: "VALIDATION_ERROR",
      },
      { status: 400 }
    );
  }

  const event = await appendConsentEvent({
    subjectId: user.id,
    purpose: parsed.data.purpose,
    eventType: "REVOKED",
    channel: parsed.data.channel as ConsentChannel,
    locale: parsed.data.locale,
    ipAddress: extractAuditClientIp(request),
    userAgent: request.headers.get("user-agent"),
  });

  await logPrivacyAudit({
    actorId: user.id,
    actorType: "USER",
    action: "CONSENT_REVOKED",
    resource: `ConsentEvent:${event.id}`,
    subjectId: user.id,
    legalBasis: "ART_18_IX",
    purpose: parsed.data.purpose,
    redactedMetadata: {
      eventId: event.id,
      rootConsentId: event.rootConsentId,
      purpose: parsed.data.purpose,
    },
    req: request,
  });

  return NextResponse.json({
    success: true,
    consentEventId: event.id,
    rootConsentId: event.rootConsentId,
    eventType: event.eventType,
    effectiveImmediately: true,
    occurredAt: event.occurredAt.toISOString(),
  });
}
