import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";
import { BoundedMap } from "@/lib/db/BoundedMap";
import { getAuthenticatedUser } from "@/lib/security/auth";
import { getClientIdentifier } from "@/lib/security/rate-limit";
import { logPrivacyAudit, extractAuditClientIp } from "@/lib/privacy/audit-log";

const SIX_MONTHS_MS = 180 * 24 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_REPORTS_PER_WINDOW = 10;

const ecaRateLimiter = new BoundedMap<string, { count: number; resetAt: number }>(5000);

function checkEcaRateLimit(request: NextRequest, userId?: string): boolean {
  const key = getClientIdentifier(request, userId);
  const now = Date.now();
  const entry = ecaRateLimiter.get(key);
  if (!entry || now > entry.resetAt) {
    ecaRateLimiter.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= MAX_REPORTS_PER_WINDOW) {
    return false;
  }
  entry.count += 1;
  return true;
}

const CreateSafetyReportSchema = z.object({
  reporterName: z.string().trim().min(2).max(120),
  reporterEmail: z.string().trim().email().max(180),
  targetResource: z.string().trim().min(2).max(300),
  category: z.enum([
    "CSAM_EXPLOITATION",
    "GROOMING_ABUSE",
    "MINOR_IMAGE_MONETIZATION",
    "INAPPROPRIATE_MINOR_CONTENT",
    "OTHER_VIOLATION",
  ]),
  description: z.string().trim().min(10).max(2000),
});

const AppealSafetyReportSchema = z.object({
  reportId: z.string().trim().min(4).max(100),
  appealReason: z.string().trim().min(10).max(2000),
});

const gEcaReports = globalThis as unknown as {
  __orbitflowEcaReports?: Map<
    string,
    {
      id: string;
      status: string;
      category: string;
      targetResource: string;
      reporterEmail: string;
      retainUntil: Date;
      appealReason?: string;
    }
  >;
};
if (!gEcaReports.__orbitflowEcaReports) {
  gEcaReports.__orbitflowEcaReports = new Map();
}

/**
 * Public ECA Digital Notice & Removal Channel (Lei nº 15.211/2025, Arts. 27-29).
 * Anonymous submissions are prohibited per Art. 29, § 2º.
 */
export async function POST(request: NextRequest) {
  if (!checkEcaRateLimit(request)) {
    return NextResponse.json(
      { success: false, error: "Too many reports submitted", code: "RATE_LIMITED" },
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

  const parsed = CreateSafetyReportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error:
          "Identified reporter name, valid email, target resource, and description are required (Art. 29, § 2º Lei 15.211/2025).",
        code: "VALIDATION_ERROR",
      },
      { status: 400 }
    );
  }

  const retainUntil = new Date(Date.now() + SIX_MONTHS_MS);
  const reportId = isDatabaseConfigured()
    ? (
        await prisma.contentSafetyReport.create({
          data: {
            reporterName: parsed.data.reporterName,
            reporterEmail: parsed.data.reporterEmail,
            targetResource: parsed.data.targetResource,
            category: parsed.data.category,
            description: parsed.data.description,
            status: "SUBMITTED",
            humanReviewed: false,
            retainUntil,
          },
          select: { id: true },
        })
      ).id
    : `eca_${randomBytes(8).toString("hex")}`;

  if (!isDatabaseConfigured()) {
    gEcaReports.__orbitflowEcaReports!.set(reportId, {
      id: reportId,
      status: "SUBMITTED",
      category: parsed.data.category,
      targetResource: parsed.data.targetResource,
      reporterEmail: parsed.data.reporterEmail,
      retainUntil,
    });
  }

  await logPrivacyAudit({
    actorType: "USER",
    action: "ECA_SAFETY_REPORT_SUBMITTED",
    resource: `ContentSafetyReport:${reportId}`,
    legalBasis: "ECA_DIGITAL_ART_28_29",
    purpose: "child_safety_content_moderation",
    redactedMetadata: {
      reportId,
      category: parsed.data.category,
      retainUntil: retainUntil.toISOString(),
    },
    req: request,
  });

  return NextResponse.json(
    {
      success: true,
      reportId,
      status: "SUBMITTED",
      retainUntil: retainUntil.toISOString(),
      normativeBasis: "Lei nº 15.211/2025 (Arts. 27–29) e Marco Civil Art. 15",
    },
    { status: 201 }
  );
}

/**
 * Authenticated appeal endpoint for REMOVED content (Lei nº 15.211/2025, Art. 30).
 * Requires authenticated caller (ADMIN or verified reporter/content owner) and REMOVED state.
 */
export async function PATCH(request: NextRequest) {
  const user = getAuthenticatedUser(request.headers);
  if (!user) {
    return NextResponse.json(
      { success: false, error: "Authentication required", code: "AUTH_REQUIRED" },
      { status: 401 }
    );
  }
  if (user.status !== "ATIVO") {
    return NextResponse.json(
      { success: false, error: "Verified email required", code: "EMAIL_NOT_VERIFIED" },
      { status: 403 }
    );
  }

  if (!checkEcaRateLimit(request, user.id)) {
    return NextResponse.json(
      { success: false, error: "Too many appeal requests", code: "RATE_LIMITED" },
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

  const parsed = AppealSafetyReportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: "Invalid appeal payload", code: "VALIDATION_ERROR" },
      { status: 400 }
    );
  }

  if (isDatabaseConfigured()) {
    const existing = await prisma.contentSafetyReport.findUnique({
      where: { id: parsed.data.reportId },
      select: { id: true, status: true, reporterEmail: true },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Report not found", code: "NOT_FOUND" },
        { status: 404 }
      );
    }
    const isAuthorized =
      user.role === "ADMIN" ||
      (user.email && user.email.toLowerCase() === existing.reporterEmail.toLowerCase());
    if (!isAuthorized) {
      return NextResponse.json(
        { success: false, error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 }
      );
    }
    const updated = await prisma.contentSafetyReport.updateMany({
      where: { id: parsed.data.reportId, status: "REMOVED" },
      data: {
        status: "APPEALED",
        appealReason: parsed.data.appealReason,
      },
    });
    if (updated.count === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Only REMOVED content reports can be appealed",
          code: "INVALID_STATE_TRANSITION",
        },
        { status: 409 }
      );
    }
  } else {
    const record = gEcaReports.__orbitflowEcaReports!.get(parsed.data.reportId);
    if (!record) {
      return NextResponse.json(
        { success: false, error: "Report not found", code: "NOT_FOUND" },
        { status: 404 }
      );
    }
    const isAuthorized =
      user.role === "ADMIN" ||
      (user.email && user.email.toLowerCase() === record.reporterEmail.toLowerCase());
    if (!isAuthorized) {
      return NextResponse.json(
        { success: false, error: "Forbidden", code: "FORBIDDEN" },
        { status: 403 }
      );
    }
    if (record.status !== "REMOVED") {
      return NextResponse.json(
        {
          success: false,
          error: "Only REMOVED content reports can be appealed",
          code: "INVALID_STATE_TRANSITION",
        },
        { status: 409 }
      );
    }
    record.status = "APPEALED";
    record.appealReason = parsed.data.appealReason;
  }

  await logPrivacyAudit({
    actorId: user.id,
    actorType: "USER",
    action: "ECA_SAFETY_APPEAL_SUBMITTED",
    resource: `ContentSafetyReport:${parsed.data.reportId}`,
    subjectId: user.id,
    legalBasis: "ECA_DIGITAL_ART_30",
    purpose: "content_removal_contestation",
    redactedMetadata: { reportId: parsed.data.reportId },
    req: request,
  });

  return NextResponse.json({
    success: true,
    reportId: parsed.data.reportId,
    status: "APPEALED",
  });
}
