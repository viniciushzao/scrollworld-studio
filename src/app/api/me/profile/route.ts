import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/security/auth";
import { UserRepository } from "@/lib/db/user-repository";
import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";
import { logPrivacyAudit } from "@/lib/privacy/audit-log";

const PatchProfileSchema = z.object({
  name: z.string().trim().min(2).max(120),
});

/**
 * Data Correction Endpoint (LGPD Art. 18, III & Art. 18, § 6º).
 * Updates profile name and enqueues operator propagation outbox entries.
 */
export async function PATCH(request: NextRequest) {
  const user = getAuthenticatedUser(request.headers);
  if (!user) {
    return NextResponse.json(
      { success: false, error: "Authentication required", code: "AUTH_REQUIRED" },
      { status: 401 }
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

  const parsed = PatchProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: "Invalid profile name", code: "VALIDATION_ERROR" },
      { status: 400 }
    );
  }

  const existing = await UserRepository.findById(user.id);
  if (!existing) {
    return NextResponse.json(
      { success: false, error: "User not found", code: "NOT_FOUND" },
      { status: 404 }
    );
  }

  await UserRepository.upsertUser({
    id: existing.id,
    email: existing.email,
    name: parsed.data.name,
    image: existing.image,
    role: existing.role,
    status: existing.status,
    emailVerifiedAt: existing.emailVerifiedAt,
  });

  if (isDatabaseConfigured()) {
    const payloadHash = createHash("sha256")
      .update(`CORRECTION:${user.id}`, "utf8")
      .digest("hex");
    await prisma.operatorPropagationOutbox.createMany({
      data: [
        {
          subjectId: user.id,
          operatorName: "stripe",
          actionType: "PROFILE_CORRECTION",
          payloadHash,
        },
        {
          subjectId: user.id,
          operatorName: "brevo",
          actionType: "PROFILE_CORRECTION",
          payloadHash,
        },
      ],
    });
  }

  await logPrivacyAudit({
    actorId: user.id,
    actorType: "USER",
    action: "DSAR_PROFILE_CORRECTED",
    resource: `User:${user.id}`,
    subjectId: user.id,
    legalBasis: "ART_18_III",
    purpose: "data_correction_and_operator_propagation",
    redactedMetadata: { fieldsUpdated: ["name"] },
    req: request,
  });

  return NextResponse.json({
    success: true,
    updatedFields: ["name"],
    propagatedOperators: ["stripe", "brevo"],
  });
}
