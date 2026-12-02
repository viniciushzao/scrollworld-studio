export type ControllerRegime = "STANDARD" | "ATPP";

export type DsarRightType =
  | "CONFIRMATION_SIMPLIFIED"
  | "ACCESS_SIMPLIFIED"
  | "ACCESS_COMPLETE"
  | "CORRECTION"
  | "ANONYMIZATION_BLOCKING_EXCESSIVE"
  | "PORTABILITY"
  | "ERASURE_CONSENT"
  | "SHARING_INFO"
  | "NON_CONSENT_INFO"
  | "CONSENT_REVOCATION"
  | "AUTOMATED_DECISION_REVIEW";

export interface DsarSlaResult {
  immediate: boolean;
  maxCalendarDays: number;
  deadlineAt: Date;
  normativeBasis: string;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function getControllerRegimeFromEnv(): ControllerRegime {
  return process.env.LGPD_CONTROLLER_REGIME?.toUpperCase() === "ATPP"
    ? "ATPP"
    : "STANDARD";
}

/**
 * Computes DSAR SLA deadlines per LGPD Art. 19 vs. Res. CD/ANPD nº 2/2022 Art. 14 (ATPP).
 */
export function calculateDsarSla(input: {
  right: DsarRightType;
  regime: ControllerRegime;
  requestedAt: Date;
}): DsarSlaResult {
  const { right, regime, requestedAt } = input;

  if (right === "CONFIRMATION_SIMPLIFIED" || right === "ACCESS_SIMPLIFIED") {
    if (regime === "ATPP") {
      return {
        immediate: false,
        maxCalendarDays: 15,
        deadlineAt: new Date(requestedAt.getTime() + 15 * MS_PER_DAY),
        normativeBasis: "LGPD Art. 19, I c/c Res. CD/ANPD nº 2/2022, Art. 14, I",
      };
    }
    return {
      immediate: true,
      maxCalendarDays: 0,
      deadlineAt: new Date(requestedAt.getTime()),
      normativeBasis: "LGPD Art. 19, I",
    };
  }

  if (right === "NON_CONSENT_INFO" || right === "CONSENT_REVOCATION") {
    return {
      immediate: true,
      maxCalendarDays: 0,
      deadlineAt: new Date(requestedAt.getTime()),
      normativeBasis:
        right === "CONSENT_REVOCATION"
          ? "LGPD Art. 8º, § 5º e Art. 18, IX"
          : "LGPD Art. 18, VIII",
    };
  }

  const maxCalendarDays = regime === "ATPP" ? 30 : 15;
  return {
    immediate: false,
    maxCalendarDays,
    deadlineAt: new Date(requestedAt.getTime() + maxCalendarDays * MS_PER_DAY),
    normativeBasis:
      regime === "ATPP"
        ? "LGPD Art. 19, II c/c Res. CD/ANPD nº 2/2022, Art. 14, caput"
        : "LGPD Art. 19, II",
  };
}

export interface LegalRetentionObligation {
  documentType: string;
  statutoryBasis: string;
  retainUntil: Date;
  requiredFields: string[];
}

export type ErasureDisposition =
  | {
      mode: "HARD_DELETE";
      retainedFields: [];
      retainUntil: null;
      recordSuppressionTombstone: true;
    }
  | {
      mode: "BLOCK_AND_MINIMIZE";
      retainedFields: string[];
      retainUntil: Date;
      statutoryBases: string[];
      recordSuppressionTombstone: true;
    };

/**
 * Determines whether erasure must hard-delete or selectively block/minimize
 * records covered by active statutory retention obligations (LGPD Art. 16, I).
 */
export function planErasureDisposition(
  activeObligations: ReadonlyArray<LegalRetentionObligation>,
  now: Date = new Date()
): ErasureDisposition {
  const unexpired = activeObligations.filter(
    (o) => o.retainUntil.getTime() > now.getTime()
  );

  if (unexpired.length === 0) {
    return {
      mode: "HARD_DELETE",
      retainedFields: [],
      retainUntil: null,
      recordSuppressionTombstone: true,
    };
  }

  const fieldSet = new Set<string>();
  const basisSet = new Set<string>();
  let maxDate = unexpired[0].retainUntil;

  for (const ob of unexpired) {
    basisSet.add(`${ob.documentType} (${ob.statutoryBasis})`);
    for (const f of ob.requiredFields) {
      fieldSet.add(f);
    }
    if (ob.retainUntil.getTime() > maxDate.getTime()) {
      maxDate = ob.retainUntil;
    }
  }

  return {
    mode: "BLOCK_AND_MINIMIZE",
    retainedFields: [...fieldSet].sort(),
    retainUntil: maxDate,
    statutoryBases: [...basisSet],
    recordSuppressionTombstone: true,
  };
}

export type MinorAgeClassification =
  | "CHILD_UNDER_12"
  | "ADOLESCENT_12_TO_16"
  | "ADOLESCENT_17"
  | "ADULT_18_PLUS";

/**
 * Classifies minor age protections under LGPD Art. 14, Enunciado CD/ANPD 1/2023,
 * and ECA Digital (Lei nº 15.211/2025, Art. 24: guardian link up to 16 inclusive).
 */
export function classifyMinorAgeRules(
  ageYears: number,
  legalBasisIsConsent: boolean
): {
  band: MinorAgeClassification;
  requiresBestInterestAssessment: boolean;
  requiresSpecificParentalConsentUnderArt14: boolean;
  requiresEcaDigitalGuardianLinkIfApplicable: boolean;
  adProfilingProhibited: boolean;
} {
  if (!Number.isFinite(ageYears) || ageYears < 0) {
    throw new Error("Age must be a non-negative finite number.");
  }

  if (ageYears < 12) {
    return {
      band: "CHILD_UNDER_12",
      requiresBestInterestAssessment: true,
      requiresSpecificParentalConsentUnderArt14: legalBasisIsConsent,
      requiresEcaDigitalGuardianLinkIfApplicable: true,
      adProfilingProhibited: true,
    };
  }

  if (ageYears <= 16) {
    return {
      band: "ADOLESCENT_12_TO_16",
      requiresBestInterestAssessment: true,
      requiresSpecificParentalConsentUnderArt14: false,
      requiresEcaDigitalGuardianLinkIfApplicable: true,
      adProfilingProhibited: true,
    };
  }

  if (ageYears < 18) {
    return {
      band: "ADOLESCENT_17",
      requiresBestInterestAssessment: true,
      requiresSpecificParentalConsentUnderArt14: false,
      requiresEcaDigitalGuardianLinkIfApplicable: false,
      adProfilingProhibited: true,
    };
  }

  return {
    band: "ADULT_18_PLUS",
    requiresBestInterestAssessment: false,
    requiresSpecificParentalConsentUnderArt14: false,
    requiresEcaDigitalGuardianLinkIfApplicable: false,
    adProfilingProhibited: false,
  };
}
