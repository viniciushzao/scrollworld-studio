import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";
import { BoundedMap } from "@/lib/db/BoundedMap";
import { getAuthenticatedUser } from "@/lib/security/auth";
import { getClientIdentifier } from "@/lib/security/rate-limit";
import {
  calculateDsarSla,
  getControllerRegimeFromEnv,
  type DsarRightType,
} from "@/lib/privacy/dsar-sla";
import { logPrivacyAudit, extractAuditClientIp } from "@/lib/privacy/audit-log";

const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_TICKETS_PER_WINDOW = 10;
const dsarRateLimiter = new BoundedMap<string, { count: number; resetAt: number }>(5000);

function checkDsarRateLimit(request: NextRequest, userId?: string): boolean {
  const key = getClientIdentifier(request, userId);
  const now = Date.now();
  const entry = dsarRateLimiter.get(key);
  if (!entry || now > entry.resetAt) {
    dsarRateLimiter.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= MAX_TICKETS_PER_WINDOW) {
    return false;
  }
  entry.count += 1;
  return true;
}

const DsarTicketSchema = z.object({
  requesterEmail: z.string().trim().email().max(180),
  rightType: z.enum([
    "CONFIRMATION_SIMPLIFIED",
    "ACCESS_SIMPLIFIED",
    "ACCESS_COMPLETE",
    "CORRECTION",
    "ANONYMIZATION_BLOCKING_EXCESSIVE",
    "PORTABILITY",
    "ERASURE_CONSENT",
    "SHARING_INFO",
    "NON_CONSENT_INFO",
    "CONSENT_REVOCATION",
    "AUTOMATED_DECISION_REVIEW",
  ]),
  details: z.string().trim().min(5).max(2000),
});

/**
 * DSAR Request Intake Endpoint (LGPD Arts. 18 & 19; Res. CD/ANPD nº 2/2022 Art. 14).
 */
export async function POST(request: NextRequest) {
  const authUser = getAuthenticatedUser(request.headers);
  if (!checkDsarRateLimit(request, authUser?.id)) {
    return NextResponse.json(
      { success: false, error: "Too many DSAR requests", code: "RATE_LIMITED" },
      { status: 429 }
    );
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

  const parsed = DsarTicketSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: "Invalid DSAR request payload", code: "VALIDATION_ERROR" },
      { status: 400 }
    );
  }

  const emailMatchesSession = Boolean(
    authUser?.status === "ATIVO" &&
      authUser?.email &&
      authUser.email.toLowerCase() === parsed.data.requesterEmail.toLowerCase()
  );
  const requestedAt = new Date();
  const regime = getControllerRegimeFromEnv();
  const sla = calculateDsarSla({
    right: parsed.data.rightType as DsarRightType,
    regime,
    requestedAt,
  });

  const ticketId = isDatabaseConfigured()
    ? (
        await prisma.dsarRequest.create({
          data: {
            subjectId: emailMatchesSession ? authUser!.id : null,
            requesterEmail: parsed.data.requesterEmail,
            rightType: parsed.data.rightType,
            regime,
            status: emailMatchesSession ? "IDENTITY_VERIFIED" : "RECEIVED",
            details: parsed.data.details,
            requestedAt,
            deadlineAt: sla.deadlineAt,
          },
          select: { id: true },
        })
      ).id
    : `dsar_${randomBytes(8).toString("hex")}`;

  await logPrivacyAudit({
    actorId: authUser?.id ?? null,
    actorType: authUser ? "USER" : "SYSTEM",
    action: "DSAR_RECEIVED",
    resource: `DsarRequest:${ticketId}`,
    subjectId: emailMatchesSession ? authUser!.id : null,
    legalBasis: sla.normativeBasis,
    purpose: parsed.data.rightType,
    redactedMetadata: {
      ticketId,
      rightType: parsed.data.rightType,
      regime,
      identityVerified: emailMatchesSession,
      deadlineAt: sla.deadlineAt.toISOString(),
    },
    req: request,
  });

  return NextResponse.json(
    {
      success: true,
      ticketId,
      regime,
      identityVerified: emailMatchesSession,
      immediate: sla.immediate,
      maxCalendarDays: sla.maxCalendarDays,
      deadlineAt: sla.deadlineAt.toISOString(),
      normativeBasis: sla.normativeBasis,
    },
    { status: 201 }
  );
}
