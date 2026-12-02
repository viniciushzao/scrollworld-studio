import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";
import { BoundedMap } from "@/lib/db/BoundedMap";
import { getAuthenticatedUser } from "@/lib/security/auth";
import {
  appendConsentEvent,
  APPROVED_POLICY_VERSIONS,
  isPurposeConsentActive,
  type ConsentChannel,
} from "@/lib/privacy/consent-ledger";
import { getLatestAgeBand } from "@/lib/privacy/age-assurance";
import {
  extractAuditClientIp,
  logPrivacyAudit,
} from "@/lib/privacy/audit-log";

const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_CONSENT_WRITES_PER_WINDOW = 20;
const consentRateLimiter = new BoundedMap<string, { count: number; resetAt: number }>(5000);

const GrantConsentSchema = z.object({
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
    .default("COOKIE_BANNER"),
  policyVersion: z.string().trim().min(1).max(32).optional(),
  locale: z.enum(["pt-BR", "en", "zh-CN"]).optional(),
});

/**
 * Returns server-authoritative ageBand and analytics consent status for the current user.
 */
export async function GET(request: NextRequest) {
  const user = getAuthenticatedUser(request.headers);
  if (!user || user.status !== "ATIVO") {
    return NextResponse.json({
      authenticated: false,
      ageBand: null,
      analyticsGranted: false,
    });
  }

  const [ageBand, analyticsGranted] = await Promise.all([
    getLatestAgeBand(user.id),
    isPurposeConsentActive(user.id, "analytics_cookies"),
  ]);

  return NextResponse.json({
    authenticated: true,
    ageBand,
    analyticsGranted: ageBand === "ADULT" && analyticsGranted,
  });
}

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
  const limitEntry = consentRateLimiter.get(user.id);
  if (!limitEntry || now > limitEntry.resetAt) {
    consentRateLimiter.set(user.id, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else if (limitEntry.count >= MAX_CONSENT_WRITES_PER_WINDOW) {
    return NextResponse.json(
      { success: false, error: "Too many consent updates", code: "RATE_LIMITED" },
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

  const parsed = GrantConsentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: "Invalid consent parameters",
        code: "VALIDATION_ERROR",
      },
      { status: 400 }
    );
  }

  const policyVersion = parsed.data.policyVersion || "v1.1";
  if (!APPROVED_POLICY_VERSIONS.has(policyVersion)) {
    return NextResponse.json(
      {
        success: false,
        error: "Unapproved policy version",
        code: "INVALID_POLICY_VERSION",
      },
      { status: 400 }
    );
  }

  const serverAgeBand = await getLatestAgeBand(user.id);
  let verifiedGuardianId: string | null = null;
  let parentalConsentVerified: boolean | null = null;

  if (serverAgeBand === "CHILD") {
    if (isDatabaseConfigured()) {
      const minorLink = await prisma.minorLink.findFirst({
        where: { minorUserId: user.id, active: true },
        include: { guardian: true },
      });
      if (!minorLink || !minorLink.guardian.verifiedAt) {
        return NextResponse.json(
          {
            success: false,
            error: "Verified parental consent is required for users under 12 (LGPD Art. 14, § 1º).",
            code: "PARENTAL_CONSENT_REQUIRED",
          },
          { status: 403 }
        );
      }
      verifiedGuardianId = minorLink.guardianId;
      parentalConsentVerified = true;
    } else {
      return NextResponse.json(
        {
          success: false,
          error: "Verified parental consent is required for users under 12 (LGPD Art. 14, § 1º).",
          code: "PARENTAL_CONSENT_REQUIRED",
        },
        { status: 403 }
      );
    }
  }

  const event = await appendConsentEvent({
    subjectId: user.id,
    purpose: parsed.data.purpose,
    eventType: "GRANTED",
    channel: parsed.data.channel as ConsentChannel,
    policyVersion,
    locale: parsed.data.locale,
    subjectAgeBand: serverAgeBand,
    parentalConsent: parentalConsentVerified,
    guardianId: verifiedGuardianId,
    ipAddress: extractAuditClientIp(request),
    userAgent: request.headers.get("user-agent"),
  });

  await logPrivacyAudit({
    actorId: user.id,
    actorType: "USER",
    action: "CONSENT_GRANTED",
    resource: `ConsentEvent:${event.id}`,
    subjectId: user.id,
    legalBasis: "ART_7_I",
    purpose: parsed.data.purpose,
    redactedMetadata: {
      eventId: event.id,
      purpose: parsed.data.purpose,
      channel: parsed.data.channel,
      evidenceHash: event.evidenceHash,
    },
    req: request,
  });

  return NextResponse.json({
    success: true,
    consentEventId: event.id,
    purpose: event.purpose,
    eventType: event.eventType,
    occurredAt: event.occurredAt.toISOString(),
  });
}
