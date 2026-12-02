import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";
import { BoundedMap } from "@/lib/db/BoundedMap";
import { getAuthenticatedUser } from "@/lib/security/auth";
import {
  calculateDsarSla,
  getControllerRegimeFromEnv,
} from "@/lib/privacy/dsar-sla";
import { logPrivacyAudit, extractAuditClientIp } from "@/lib/privacy/audit-log";

const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_REVIEWS_PER_WINDOW = 10;
const reviewRateLimiter = new BoundedMap<string, { count: number; resetAt: number }>(5000);

const AutomatedReviewSchema = z.object({
  projectId: z.string().trim().min(2).max(120).optional(),
  reason: z.string().trim().min(5).max(1500),
});

/**
 * Automated Decision Review Endpoint (LGPD Art. 20 & § 1º).
 * Explains AI/moderation criteria while safeguarding commercial and industrial secrets.
 */
export async function POST(request: NextRequest) {
  const user = getAuthenticatedUser(request.headers);
  if (!user) {
    return NextResponse.json(
      { success: false, error: "Authentication required", code: "AUTH_REQUIRED" },
      { status: 401 }
    );
  }

  const key = user.id || extractAuditClientIp(request) || "local";
  const now = Date.now();
  const limitEntry = reviewRateLimiter.get(key);
  if (!limitEntry || now > limitEntry.resetAt) {
    reviewRateLimiter.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else if (limitEntry.count >= MAX_REVIEWS_PER_WINDOW) {
    return NextResponse.json(
      { success: false, error: "Too many review requests", code: "RATE_LIMITED" },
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

  const parsed = AutomatedReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: "Invalid review request", code: "VALIDATION_ERROR" },
      { status: 400 }
    );
  }

  const requestedAt = new Date();
  const regime = getControllerRegimeFromEnv();
  const sla = calculateDsarSla({
    right: "AUTOMATED_DECISION_REVIEW",
    regime,
    requestedAt,
  });

  const combinedDetails = parsed.data.projectId
    ? `[projectId=${parsed.data.projectId}] ${parsed.data.reason}`
    : parsed.data.reason;

  const ticketId = isDatabaseConfigured()
    ? (
        await prisma.dsarRequest.create({
          data: {
            subjectId: user.id,
            requesterEmail: user.email || "authenticated-user",
            rightType: "AUTOMATED_DECISION_REVIEW",
            regime,
            status: "IDENTITY_VERIFIED",
            details: combinedDetails,
            requestedAt,
            deadlineAt: sla.deadlineAt,
          },
          select: { id: true },
        })
      ).id
    : `rev_${randomBytes(8).toString("hex")}`;

  await logPrivacyAudit({
    actorId: user.id,
    actorType: "USER",
    action: "DSAR_AUTOMATED_REVIEW_REQUESTED",
    resource: `DsarRequest:${ticketId}`,
    subjectId: user.id,
    legalBasis: "LGPD_ART_20",
    purpose: "automated_decision_review",
    redactedMetadata: {
      ticketId,
      projectId: parsed.data.projectId ?? null,
    },
    req: request,
  });

  return NextResponse.json(
    {
      success: true,
      ticketId,
      projectId: parsed.data.projectId ?? null,
      deadlineAt: sla.deadlineAt.toISOString(),
      criteriaSummary:
        "AI generation, safety filtering, and anti-abuse checks evaluate image binary signatures, prompt safety guardrails, and verified credit balance without disclosing proprietary model weights (LGPD Art. 20, § 1º).",
    },
    { status: 201 }
  );
}
