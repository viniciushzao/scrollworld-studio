import { randomBytes } from "node:crypto";
import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";

export type SubjectAgeBand = "CHILD" | "ADOLESCENT" | "ADULT";
export type AgeAssuranceSource =
  | "OS_SIGNAL"
  | "APP_STORE_SIGNAL"
  | "VERIFIABLE_CREDENTIAL"
  | "OWN_MECHANISM";

export interface AgeAssuranceRecord {
  id: string;
  userId: string;
  ageBand: SubjectAgeBand;
  source: AgeAssuranceSource;
  method: string | null;
  assessedAt: Date;
}

const gAge = globalThis as unknown as {
  __orbitflowAgeAssurances?: AgeAssuranceRecord[];
};
if (!gAge.__orbitflowAgeAssurances) {
  gAge.__orbitflowAgeAssurances = [];
}

/**
 * Records age assurance band without storing raw identity documents or biometrics
 * (Lei nº 15.211/2025 Art. 13; Decreto nº 12.880/2026 Art. 25, § 1º).
 */
export async function recordAgeAssurance(input: {
  userId: string;
  ageBand: SubjectAgeBand;
  source: AgeAssuranceSource;
  method?: string | null;
}): Promise<AgeAssuranceRecord> {
  if (isDatabaseConfigured()) {
    return prisma.ageAssurance.create({
      data: {
        userId: input.userId,
        ageBand: input.ageBand,
        source: input.source,
        method: input.method ?? null,
      },
    });
  }

  const record: AgeAssuranceRecord = {
    id: `age_${randomBytes(8).toString("hex")}`,
    userId: input.userId,
    ageBand: input.ageBand,
    source: input.source,
    method: input.method ?? null,
    assessedAt: new Date(),
  };
  gAge.__orbitflowAgeAssurances!.push(record);
  return record;
}

/**
 * Evaluates whether ad-tech / behavioral profiling SDKs (Meta Pixel, Google Ads/Tag)
 * may execute for a given age band and consent decision (ECA Digital Arts. 22 & 26).
 */
export function isAdTechAllowedForSession(input: {
  ageBand: SubjectAgeBand | null;
  hasAnalyticsConsent: boolean;
}): boolean {
  if (!input.hasAnalyticsConsent) return false;
  if (input.ageBand !== "ADULT") return false;
  return true;
}

export async function getLatestAgeBand(userId: string): Promise<SubjectAgeBand | null> {
  if (isDatabaseConfigured()) {
    const row = await prisma.ageAssurance.findFirst({
      where: { userId },
      orderBy: { assessedAt: "desc" },
      select: { ageBand: true },
    });
    return row?.ageBand ?? null;
  }

  const matches = (gAge.__orbitflowAgeAssurances ?? []).filter(
    (r) => r.userId === userId
  );
  if (matches.length === 0) return null;
  matches.sort((a, b) => b.assessedAt.getTime() - a.assessedAt.getTime());
  return matches[0].ageBand;
}

export function clearInMemoryAgeAssurances(): void {
  gAge.__orbitflowAgeAssurances = [];
}
