import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { Prisma } from "@prisma/client";
import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";

export type AuditActorType = "USER" | "ADMIN" | "SYSTEM" | "OPERATOR";

export const AUDIT_GENESIS_HASH = "GENESIS";

export interface AuditLogRecord {
  id: string;
  seq: bigint;
  actorId: string | null;
  actorType: AuditActorType;
  action: string;
  resource: string;
  subjectId: string | null;
  legalBasis: string | null;
  purpose: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  payloadHash: string;
  prevHash: string;
  selfHash: string;
  timestamp: Date;
}

export interface LogAuditInput {
  actorId?: string | null;
  actorType: AuditActorType;
  action: string;
  resource: string;
  subjectId?: string | null;
  legalBasis?: string | null;
  purpose?: string | null;
  redactedMetadata?: Record<string, unknown>;
  req?: { headers: { get(name: string): string | null } };
  timestamp?: Date;
}

export interface AuditChainAnchor {
  seq: bigint;
  selfHash: string;
}

export interface AuditVerificationResult {
  valid: boolean;
  checkedCount: number;
  failedAtSeq?: bigint;
  reason?: string;
}

const gAudit = globalThis as unknown as {
  __orbitflowAuditChainMemory?: AuditLogRecord[];
};
if (!gAudit.__orbitflowAuditChainMemory) {
  gAudit.__orbitflowAuditChainMemory = [];
}

function canonicalJson(value: unknown): string {
  if (value instanceof Date) {
    return JSON.stringify(value.toISOString());
  }
  if (typeof value === "bigint") {
    return JSON.stringify(value.toString());
  }
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value ?? null);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

export function extractAuditClientIp(req?: {
  headers: { get(name: string): string | null };
}): string | null {
  const raw = req?.headers.get("x-forwarded-for");
  if (!raw) return null;
  const first = raw.split(",")[0]?.trim() ?? "";
  return isIP(first) !== 0 ? first : null;
}

export function computeAuditPayloadHash(
  redactedMetadata?: Record<string, unknown>
): string {
  return createHash("sha256")
    .update(canonicalJson(redactedMetadata ?? {}), "utf8")
    .digest("hex");
}

/**
 * Computes unambiguous length/JSON-delimited SHA-256 preimage for hash chaining.
 */
export function computeAuditSelfHash(fields: {
  prevHash: string;
  timestampIso: string;
  actorType: AuditActorType;
  actorId: string | null;
  action: string;
  resource: string;
  subjectId: string | null;
  payloadHash: string;
}): string {
  const preimage = JSON.stringify([
    fields.prevHash,
    fields.timestampIso,
    fields.actorType,
    fields.actorId ?? null,
    fields.action,
    fields.resource,
    fields.subjectId ?? null,
    fields.payloadHash,
  ]);
  return createHash("sha256").update(preimage, "utf8").digest("hex");
}

function hashesEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Appends a tamper-evident hash-chained audit entry with gap-free explicit seq
 * serialized under pg_advisory_xact_lock when PostgreSQL is configured.
 */
export async function logPrivacyAudit(input: LogAuditInput): Promise<AuditLogRecord> {
  const payloadHash = computeAuditPayloadHash(input.redactedMetadata);
  const ipAddress = extractAuditClientIp(input.req);
  const userAgent = input.req?.headers.get("user-agent") ?? null;
  const actorId = input.actorId ?? null;
  const subjectId = input.subjectId ?? null;
  const legalBasis = input.legalBasis ?? null;
  const purpose = input.purpose ?? null;

  if (isDatabaseConfigured()) {
    return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.$executeRawUnsafe(
        "SELECT pg_advisory_xact_lock(hashtext('lgpd_audit_log_chain'))"
      );
      const last = await tx.auditLogEntry.findFirst({
        orderBy: { seq: "desc" },
        select: { seq: true, selfHash: true },
      });
      const nextSeq = last ? last.seq + 1n : 1n;
      const prevHash = last?.selfHash ?? AUDIT_GENESIS_HASH;
      const timestamp = input.timestamp ?? new Date();
      const selfHash = computeAuditSelfHash({
        prevHash,
        timestampIso: timestamp.toISOString(),
        actorType: input.actorType,
        actorId,
        action: input.action,
        resource: input.resource,
        subjectId,
        payloadHash,
      });

      const record = await tx.auditLogEntry.create({
        data: {
          seq: nextSeq,
          actorId,
          actorType: input.actorType,
          action: input.action,
          resource: input.resource,
          subjectId,
          legalBasis,
          purpose,
          ipAddress,
          userAgent,
          payloadHash,
          prevHash,
          selfHash,
          timestamp,
        },
      });
      await tx.$executeRaw`SELECT setval(pg_get_serial_sequence('"audit_log_entries"', 'seq'), ${nextSeq}, true)`;
      return record;
    });
  }

  const chain = gAudit.__orbitflowAuditChainMemory!;
  const last = chain.length > 0 ? chain[chain.length - 1] : null;
  const seq = last ? last.seq + 1n : 1n;
  const prevHash = last?.selfHash ?? AUDIT_GENESIS_HASH;
  const timestamp = input.timestamp ?? new Date();
  const selfHash = computeAuditSelfHash({
    prevHash,
    timestampIso: timestamp.toISOString(),
    actorType: input.actorType,
    actorId,
    action: input.action,
    resource: input.resource,
    subjectId,
    payloadHash,
  });

  const record: AuditLogRecord = {
    id: `aud_${randomBytes(8).toString("hex")}`,
    seq,
    actorId,
    actorType: input.actorType,
    action: input.action,
    resource: input.resource,
    subjectId,
    legalBasis,
    purpose,
    ipAddress,
    userAgent,
    payloadHash,
    prevHash,
    selfHash,
    timestamp,
  };
  chain.push(record);
  return record;
}

export function getInMemoryAuditLog(): ReadonlyArray<AuditLogRecord> {
  return gAudit.__orbitflowAuditChainMemory ?? [];
}

export function clearInMemoryAuditLog(): void {
  gAudit.__orbitflowAuditChainMemory = [];
}

export function verifyAuditChain(
  entries: ReadonlyArray<AuditLogRecord>,
  expectedAnchor?: AuditChainAnchor
): AuditVerificationResult {
  const sorted = [...entries].sort((a, b) =>
    a.seq < b.seq ? -1 : a.seq > b.seq ? 1 : 0
  );

  let expectedPrevHash = AUDIT_GENESIS_HASH;
  let expectedSeq = 1n;

  for (const entry of sorted) {
    if (entry.seq !== expectedSeq) {
      return {
        valid: false,
        checkedCount: Number(expectedSeq - 1n),
        failedAtSeq: entry.seq,
        reason: `Sequence gap detected: expected seq=${expectedSeq.toString()}, got seq=${entry.seq.toString()}`,
      };
    }

    if (!hashesEqual(entry.prevHash, expectedPrevHash)) {
      return {
        valid: false,
        checkedCount: Number(expectedSeq - 1n),
        failedAtSeq: entry.seq,
        reason: `Broken prevHash link at seq=${entry.seq.toString()}`,
      };
    }

    const recomputed = computeAuditSelfHash({
      prevHash: entry.prevHash,
      timestampIso: entry.timestamp.toISOString(),
      actorType: entry.actorType,
      actorId: entry.actorId,
      action: entry.action,
      resource: entry.resource,
      subjectId: entry.subjectId,
      payloadHash: entry.payloadHash,
    });

    if (!hashesEqual(entry.selfHash, recomputed)) {
      return {
        valid: false,
        checkedCount: Number(expectedSeq - 1n),
        failedAtSeq: entry.seq,
        reason: `Tampered payload or metadata at seq=${entry.seq.toString()}`,
      };
    }

    expectedPrevHash = entry.selfHash;
    expectedSeq += 1n;
  }

  if (expectedAnchor) {
    const anchoredEntry = sorted.find((e) => e.seq === expectedAnchor.seq);
    if (!anchoredEntry || !hashesEqual(anchoredEntry.selfHash, expectedAnchor.selfHash)) {
      return {
        valid: false,
        checkedCount: sorted.length,
        failedAtSeq: expectedAnchor.seq,
        reason: `External WORM/SIEM anchor mismatch at seq=${expectedAnchor.seq.toString()}`,
      };
    }
  }

  return { valid: true, checkedCount: sorted.length };
}
