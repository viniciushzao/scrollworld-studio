import { createHash, randomBytes } from "node:crypto";
import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";
import type { SubjectAgeBand } from "./age-assurance";

export type ConsentEventType = "GRANTED" | "REVOKED" | "SUPERSEDED" | "EXPIRED";
export type ConsentChannel =
  | "WEB"
  | "MOBILE_RN"
  | "API"
  | "SIGNUP"
  | "SETTINGS_PAGE"
  | "EMAIL_OPTIN"
  | "COOKIE_BANNER";

export const APPROVED_POLICY_VERSIONS = new Set(["v1.0", "v1.1"]);

export interface ConsentEventRecord {
  id: string;
  seq: bigint;
  subjectId: string;
  purpose: string;
  eventType: ConsentEventType;
  occurredAt: Date;
  expiresAt: Date | null;
  rootConsentId: string | null;
  policyVersionId: string;
  evidenceHash: string;
  locale: string;
  channel: ConsentChannel;
  subjectAgeBand: SubjectAgeBand | null;
  parentalConsent: boolean | null;
}

export interface RecordConsentInput {
  subjectId: string;
  purpose: string;
  eventType: ConsentEventType;
  policyVersion?: string;
  channel: ConsentChannel;
  locale?: string;
  rootConsentId?: string | null;
  expiresAt?: Date | null;
  subjectAgeBand?: SubjectAgeBand | null;
  parentalConsent?: boolean | null;
  guardianId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

const gConsent = globalThis as unknown as {
  __orbitflowConsentEvents?: ConsentEventRecord[];
  __orbitflowPolicyVersionId?: string;
};
if (!gConsent.__orbitflowConsentEvents) {
  gConsent.__orbitflowConsentEvents = [];
}

function computeEvidenceHash(
  input: RecordConsentInput,
  policyVersionId: string,
  occurredAt: Date
): string {
  const payload = JSON.stringify({
    subjectId: input.subjectId,
    purpose: input.purpose,
    eventType: input.eventType,
    policyVersionId,
    channel: input.channel,
    locale: input.locale ?? "pt-BR",
    subjectAgeBand: input.subjectAgeBand ?? null,
    parentalConsent: input.parentalConsent ?? null,
    ipAddress: input.ipAddress ?? null,
    userAgent: input.userAgent ?? null,
    occurredAt: occurredAt.toISOString(),
  });
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

async function resolveApprovedPolicyVersionId(version: string): Promise<string> {
  if (!APPROVED_POLICY_VERSIONS.has(version)) {
    throw new Error(`Unapproved policy version: ${version}`);
  }

  if (!isDatabaseConfigured()) {
    gConsent.__orbitflowPolicyVersionId = `pol_${version}`;
    return gConsent.__orbitflowPolicyVersionId;
  }

  const existing = await prisma.policyVersion.findUnique({
    where: { version },
    select: { id: true },
  });
  if (existing) return existing.id;

  const created = await prisma.policyVersion.create({
    data: {
      version,
      effectiveAt: new Date(),
      requiresReconsent: false,
      text: "Orbit Flow Space Privacy Policy & Terms of Use",
      textHash: createHash("sha256").update(version, "utf8").digest("hex"),
      language: "pt-BR",
    },
    select: { id: true },
  });
  return created.id;
}

/**
 * Appends an immutable ConsentEvent record (GRANTED / REVOKED / SUPERSEDED / EXPIRED)
 * linking derived events to their rootConsentId per LGPD Art. 8º, §§ 2º, 5º e 6º.
 */
export async function appendConsentEvent(
  input: RecordConsentInput
): Promise<ConsentEventRecord> {
  const occurredAt = new Date();
  const policyVersionId = await resolveApprovedPolicyVersionId(
    input.policyVersion || "v1.1"
  );
  const evidenceHash = computeEvidenceHash(input, policyVersionId, occurredAt);

  let resolvedRootId = input.rootConsentId ?? null;
  if (!resolvedRootId && input.eventType !== "GRANTED") {
    const latestGrant = await getLatestConsentEvent(input.subjectId, input.purpose);
    if (latestGrant) {
      resolvedRootId = latestGrant.rootConsentId ?? latestGrant.id;
    }
  }

  if (isDatabaseConfigured()) {
    const row = await prisma.consentEvent.create({
      data: {
        subjectId: input.subjectId,
        purpose: input.purpose,
        eventType: input.eventType,
        occurredAt,
        expiresAt: input.expiresAt ?? null,
        rootConsentId: resolvedRootId,
        policyVersionId,
        evidenceHash,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        locale: input.locale ?? "pt-BR",
        channel: input.channel,
        subjectAgeBand: input.subjectAgeBand ?? null,
        parentalConsent: input.parentalConsent ?? null,
        guardianId: input.guardianId ?? null,
      },
    });
    return row;
  }

  const events = gConsent.__orbitflowConsentEvents!;
  const seq = events.length > 0 ? events[events.length - 1].seq + 1n : 1n;
  const record: ConsentEventRecord = {
    id: `cns_${randomBytes(8).toString("hex")}`,
    seq,
    subjectId: input.subjectId,
    purpose: input.purpose,
    eventType: input.eventType,
    occurredAt,
    expiresAt: input.expiresAt ?? null,
    rootConsentId: resolvedRootId,
    policyVersionId,
    evidenceHash,
    locale: input.locale ?? "pt-BR",
    channel: input.channel,
    subjectAgeBand: input.subjectAgeBand ?? null,
    parentalConsent: input.parentalConsent ?? null,
  };
  events.push(record);
  return record;
}

export async function getLatestConsentEvent(
  subjectId: string,
  purpose: string
): Promise<ConsentEventRecord | null> {
  if (isDatabaseConfigured()) {
    return prisma.consentEvent.findFirst({
      where: { subjectId, purpose },
      orderBy: [{ occurredAt: "desc" }, { seq: "desc" }],
    });
  }
  const matching = (gConsent.__orbitflowConsentEvents ?? []).filter(
    (e) => e.subjectId === subjectId && e.purpose === purpose
  );
  if (matching.length === 0) return null;
  matching.sort((a, b) => {
    const dt = b.occurredAt.getTime() - a.occurredAt.getTime();
    if (dt !== 0) return dt;
    return b.seq > a.seq ? 1 : b.seq < a.seq ? -1 : 0;
  });
  return matching[0];
}

export async function isPurposeConsentActive(
  subjectId: string,
  purpose: string,
  now: Date = new Date()
): Promise<boolean> {
  const latest = await getLatestConsentEvent(subjectId, purpose);
  if (!latest || latest.eventType !== "GRANTED") return false;
  if (latest.expiresAt && latest.expiresAt.getTime() <= now.getTime()) return false;
  return true;
}

export function clearInMemoryConsentEvents(): void {
  gConsent.__orbitflowConsentEvents = [];
}
