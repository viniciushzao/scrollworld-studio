/**
 * LGPD, ANPD (up to Nov/2026) & ECA Digital (Lei 15.211/2025 + Decreto 12.880/2026)
 * Engineering Controls Verification Suite
 */

import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import {
  encryptField,
  decryptField,
  computeBlindIndex,
  loadPrivacyKeyringFromEnv,
  type Keyring,
} from "../src/lib/privacy/field-encryption";
import {
  logPrivacyAudit,
  verifyAuditChain,
  computeAuditSelfHash,
  getInMemoryAuditLog,
  clearInMemoryAuditLog,
} from "../src/lib/privacy/audit-log";
import {
  appendConsentEvent,
  isPurposeConsentActive,
  getLatestConsentEvent,
  clearInMemoryConsentEvents,
} from "../src/lib/privacy/consent-ledger";
import {
  calculateDsarSla,
  planErasureDisposition,
  classifyMinorAgeRules,
} from "../src/lib/privacy/dsar-sla";
import {
  isAdTechAllowedForSession,
  recordAgeAssurance,
  getLatestAgeBand,
  clearInMemoryAgeAssurances,
} from "../src/lib/privacy/age-assurance";
import { shouldLoadAdTechScripts } from "../src/components/analytics/TrackingScripts";
import {
  POST as ecaReportPost,
  PATCH as ecaReportAppeal,
} from "../src/app/api/eca/report/route";
import { POST as consentPost } from "../src/app/api/consent/route";
import { POST as dsarTicketPost } from "../src/app/api/dsar/tickets/route";
import { AUTH_HEADERS } from "../src/lib/security/auth";

function setInMemoryEcaReportStatusForTest(reportId: string, status: string): void {
  const g = globalThis as unknown as {
    __orbitflowEcaReports?: Map<string, { status: string }>;
  };
  const record = g.__orbitflowEcaReports?.get(reportId);
  if (record) {
    record.status = status;
  }
}

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string): void {
  if (condition) {
    console.log(`  ✅ PASS: ${label}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${label}`);
    failed++;
  }
}

async function runTests(): Promise<void> {
  delete process.env.DATABASE_URL;
  console.log("==================================================");
  console.log("🛡️ ORBIT FLOW SPACE — LGPD & ECA DIGITAL SUITE");
  console.log("==================================================\n");

  // 1. Field Encryption, Key Rotation, V11+ & Blind Index
  console.log("[1] Testing AES-256-GCM Field Encryption & Key Rotation...");
  const keyV1 = randomBytes(32);
  const keyV2 = randomBytes(32);
  const keyringV1: Keyring = { currentVersion: 1, keys: { 1: keyV1 } };
  const keyringV2: Keyring = { currentVersion: 2, keys: { 1: keyV1, 2: keyV2 } };
  const cipherV1 = encryptField("12345678900", keyringV1, "Guardian.cpf");
  assert(cipherV1.startsWith("enc:v1:"), "Encrypted field uses versioned prefix enc:v1:");
  assert(
    decryptField(cipherV1, keyringV2, "Guardian.cpf") === "12345678900",
    "Keyring v2 decrypts legacy v1 ciphertext without downtime"
  );
  const fakePrefixedCipher = encryptField("enc:v99:AAAA", keyringV2, "Guardian.cpf");
  assert(
    fakePrefixedCipher.startsWith("enc:v2:") &&
      decryptField(fakePrefixedCipher, keyringV2, "Guardian.cpf") === "enc:v99:AAAA",
    "encryptField never skips plaintext matching enc:v{N}: pattern"
  );

  process.env.PRIVACY_FIELD_KEY_V11 = randomBytes(32).toString("hex");
  process.env.PRIVACY_FIELD_ACTIVE_VERSION = "11";
  const envKeyring = loadPrivacyKeyringFromEnv();
  assert(envKeyring?.currentVersion === 11, "loadPrivacyKeyringFromEnv supports V11+ keys");
  delete process.env.PRIVACY_FIELD_KEY_V11;
  delete process.env.PRIVACY_FIELD_ACTIVE_VERSION;

  const blindKey = randomBytes(32);
  const idx1 = computeBlindIndex(blindKey, " 123.456.789-00 ", "cpf", 1);
  const idx2 = computeBlindIndex(blindKey, "12345678900", "cpf", 1);
  assert(
    idx1 === idx2 && idx1.startsWith("v1:cpf:"),
    "HMAC blind index normalizes CPF digits and versions prefix"
  );
  let emptyBlindThrew = false;
  try {
    computeBlindIndex(blindKey, "---", "cpf", 1);
  } catch {
    emptyBlindThrew = true;
  }
  assert(emptyBlindThrew, "computeBlindIndex rejects empty canonical CPF strings");

  // 2. Tamper-Evident Audit Hash Chain (Date/BigInt + pipe collision defense)
  console.log("\n[2] Testing Tamper-Evident Audit Hash Chain...");
  clearInMemoryAuditLog();
  const e1 = await logPrivacyAudit({
    actorId: "usr_test_1",
    actorType: "USER",
    action: "CONSENT_GRANTED",
    resource: "ConsentEvent:1",
    subjectId: "usr_test_1",
    redactedMetadata: { when: new Date("2026-12-01T00:00:00Z"), seqRef: 42n },
  });
  await logPrivacyAudit({
    actorId: "usr_test_1",
    actorType: "USER",
    action: "DSAR_EXPORT",
    resource: "User:usr_test_1",
    subjectId: "usr_test_1",
    redactedMetadata: { format: "json" },
  });
  const chain = [...getInMemoryAuditLog()];
  const okChain = verifyAuditChain(chain, { seq: e1.seq, selfHash: e1.selfHash });
  assert(okChain.valid && okChain.checkedCount === 2, "Valid hash chain with Date/BigInt passes verification");

  const tampered = chain.map((entry, idx) =>
    idx === 1 ? { ...entry, action: "TAMPERED_ACTION" } : entry
  );
  const badChain = verifyAuditChain(tampered);
  assert(!badChain.valid && badChain.failedAtSeq === 2n, "Tampered audit entry is detected at exact seq");

  const hA = computeAuditSelfHash({
    prevHash: "G",
    timestampIso: "2026-01-01T00:00:00.000Z",
    actorType: "USER",
    actorId: "a|b",
    action: "READ",
    resource: "R",
    subjectId: null,
    payloadHash: "P",
  });
  const hB = computeAuditSelfHash({
    prevHash: "G",
    timestampIso: "2026-01-01T00:00:00.000Z",
    actorType: "USER",
    actorId: "a",
    action: "b|READ",
    resource: "R",
    subjectId: null,
    payloadHash: "P",
  });
  assert(hA !== hB, "Audit selfHash prevents pipe-delimiter preimage collisions");

  // 3. Append-Only Consent Ledger & Server-Side Policy/Age Checks
  console.log("\n[3] Testing Append-Only Consent Ledger & API Guards...");
  clearInMemoryConsentEvents();
  clearInMemoryAgeAssurances();
  const grant = await appendConsentEvent({
    subjectId: "usr_c1",
    purpose: "analytics_cookies",
    eventType: "GRANTED",
    channel: "COOKIE_BANNER",
  });
  assert(
    (await isPurposeConsentActive("usr_c1", "analytics_cookies")) === true,
    "GRANTED event activates consent purpose"
  );
  const revoke = await appendConsentEvent({
    subjectId: "usr_c1",
    purpose: "analytics_cookies",
    eventType: "REVOKED",
    channel: "SETTINGS_PAGE",
  });
  assert(
    revoke.rootConsentId === grant.id &&
      (await isPurposeConsentActive("usr_c1", "analytics_cookies")) === false,
    "REVOKED links to rootConsentId and immediately deactivates purpose"
  );
  const latest = await getLatestConsentEvent("usr_c1", "analytics_cookies");
  assert(latest?.eventType === "REVOKED", "Latest consent event reflects REVOKED");

  const badPolicyReq = new NextRequest("http://localhost:3000/api/consent", {
    method: "POST",
    headers: {
      [AUTH_HEADERS.USER_ID]: "usr_c1",
      [AUTH_HEADERS.USER_ROLE]: "CREATOR",
      [AUTH_HEADERS.USER_STATUS]: "ATIVO",
    },
    body: JSON.stringify({ purpose: "analytics_cookies", policyVersion: "fake-v99" }),
  });
  const badPolicyRes = await consentPost(badPolicyReq);
  assert(badPolicyRes.status === 400, "POST /api/consent rejects unapproved policyVersion");

  await recordAgeAssurance({
    userId: "usr_child",
    ageBand: "CHILD",
    source: "OWN_MECHANISM",
    method: "onboarding",
  });
  const childConsentReq = new NextRequest("http://localhost:3000/api/consent", {
    method: "POST",
    headers: {
      [AUTH_HEADERS.USER_ID]: "usr_child",
      [AUTH_HEADERS.USER_ROLE]: "CREATOR",
      [AUTH_HEADERS.USER_STATUS]: "ATIVO",
    },
    body: JSON.stringify({ purpose: "analytics_cookies", policyVersion: "v1.1" }),
  });
  const childConsentRes = await consentPost(childConsentReq);
  assert(childConsentRes.status === 403, "POST /api/consent blocks CHILD without verified Guardian link");

  // 4. DSAR SLAs, Identity Verification & Erasure Disposition
  console.log("\n[4] Testing DSAR SLAs, Email Match & Erasure Disposition...");
  const baseDate = new Date("2026-12-01T12:00:00Z");
  const stdSimple = calculateDsarSla({
    right: "ACCESS_SIMPLIFIED",
    regime: "STANDARD",
    requestedAt: baseDate,
  });
  const atppSimple = calculateDsarSla({
    right: "ACCESS_SIMPLIFIED",
    regime: "ATPP",
    requestedAt: baseDate,
  });
  const atppComplete = calculateDsarSla({
    right: "ACCESS_COMPLETE",
    regime: "ATPP",
    requestedAt: baseDate,
  });
  assert(
    stdSimple.immediate &&
      atppSimple.maxCalendarDays === 15 &&
      atppComplete.maxCalendarDays === 30,
    "DSAR SLAs enforce immediate/15d (Standard) vs 15d/30d (ATPP)"
  );

  const mismatchDsarReq = new NextRequest("http://localhost:3000/api/dsar/tickets", {
    method: "POST",
    headers: {
      [AUTH_HEADERS.USER_ID]: "usr_1",
      [AUTH_HEADERS.USER_ROLE]: "CREATOR",
      [AUTH_HEADERS.USER_EMAIL]: "real@orbitflow.space",
      [AUTH_HEADERS.USER_STATUS]: "ATIVO",
    },
    body: JSON.stringify({
      requesterEmail: "victim@orbitflow.space",
      rightType: "ACCESS_COMPLETE",
      details: "Requesting copy of another user's email data",
    }),
  });
  const mismatchDsarRes = await dsarTicketPost(mismatchDsarReq);
  const mismatchDsarJson = (await mismatchDsarRes.json()) as { identityVerified?: boolean };
  assert(
    mismatchDsarRes.status === 201 && mismatchDsarJson.identityVerified === false,
    "DSAR ticket does not mark identityVerified when requesterEmail differs from session email"
  );

  const pendingDsarReq = new NextRequest("http://localhost:3000/api/dsar/tickets", {
    method: "POST",
    headers: {
      [AUTH_HEADERS.USER_ID]: "usr_pending",
      [AUTH_HEADERS.USER_ROLE]: "CREATOR",
      [AUTH_HEADERS.USER_EMAIL]: "target@orbitflow.space",
      [AUTH_HEADERS.USER_STATUS]: "PENDENTE",
    },
    body: JSON.stringify({
      requesterEmail: "target@orbitflow.space",
      rightType: "ACCESS_COMPLETE",
      details: "Unverified account trying to claim verified identity",
    }),
  });
  const pendingDsarRes = await dsarTicketPost(pendingDsarReq);
  const pendingDsarJson = (await pendingDsarRes.json()) as { identityVerified?: boolean };
  assert(
    pendingDsarRes.status === 201 && pendingDsarJson.identityVerified === false,
    "DSAR ticket denies identityVerified for PENDENTE accounts"
  );

  const hardDel = planErasureDisposition([], baseDate);
  const blockMin = planErasureDisposition(
    [
      {
        documentType: "Marco Civil Art. 15",
        statutoryBasis: "Lei 12.965/2014",
        retainUntil: new Date("2027-06-01T00:00:00Z"),
        requiredFields: ["reportId", "targetResource"],
      },
    ],
    baseDate
  );
  assert(
    hardDel.mode === "HARD_DELETE" && blockMin.mode === "BLOCK_AND_MINIMIZE",
    "Erasure disposition distinguishes hard delete vs statutory block & minimize"
  );

  // 5. ECA Digital Minor Rules, Ad-Tech Dual-Lock & /api/eca/report Auth/State
  console.log("\n[5] Testing ECA Digital Age Rules, Ad-Tech Dual-Lock & /api/eca/report...");
  const childRule = classifyMinorAgeRules(11, true);
  const teen16Rule = classifyMinorAgeRules(16, true);
  const adultRule = classifyMinorAgeRules(18, true);
  assert(
    childRule.requiresSpecificParentalConsentUnderArt14 &&
      teen16Rule.requiresEcaDigitalGuardianLinkIfApplicable &&
      teen16Rule.adProfilingProhibited &&
      !adultRule.adProfilingProhibited,
    "ECA Digital rules enforce Art. 14 (<12), Art. 24 (<=16 inclusive), and <18 ad ban"
  );

  await recordAgeAssurance({
    userId: "usr_minor",
    ageBand: "ADOLESCENT",
    source: "OWN_MECHANISM",
    method: "onboarding_check",
  });
  const minorBand = await getLatestAgeBand("usr_minor");
  assert(
    !isAdTechAllowedForSession({ ageBand: minorBand, hasAnalyticsConsent: true }) &&
      !shouldLoadAdTechScripts("granted", "ADOLESCENT") &&
      !shouldLoadAdTechScripts("granted", null) &&
      shouldLoadAdTechScripts("granted", "ADULT"),
    "Ad-Tech dual-lock blocks Meta Pixel / Google Tag for <18 and unverified sessions"
  );

  const validReportReq = new NextRequest("http://localhost:3000/api/eca/report", {
    method: "POST",
    body: JSON.stringify({
      reporterName: "Maria Silva",
      reporterEmail: "maria@orbitflow.space",
      targetResource: "/project/demo_1",
      category: "INAPPROPRIATE_MINOR_CONTENT",
      description: "Conteúdo impróprio acessível sem restrição etária.",
    }),
  });
  const validReportRes = await ecaReportPost(validReportReq);
  const validReportJson = (await validReportRes.json()) as { success?: boolean; reportId?: string };
  assert(
    validReportRes.status === 201 && Boolean(validReportJson.reportId),
    "Identified ECA Digital report accepted with 6-month retention"
  );

  const unauthAppealRes = await ecaReportAppeal(
    new NextRequest("http://localhost:3000/api/eca/report", {
      method: "PATCH",
      body: JSON.stringify({
        reportId: validReportJson.reportId,
        appealReason: "Tentativa anônima de recurso",
      }),
    })
  );
  assert(unauthAppealRes.status === 401, "Unauthenticated PATCH /api/eca/report rejected (401)");

  const pendingAppealRes = await ecaReportAppeal(
    new NextRequest("http://localhost:3000/api/eca/report", {
      method: "PATCH",
      headers: {
        [AUTH_HEADERS.USER_ID]: "usr_maria",
        [AUTH_HEADERS.USER_ROLE]: "CREATOR",
        [AUTH_HEADERS.USER_EMAIL]: "maria@orbitflow.space",
        [AUTH_HEADERS.USER_STATUS]: "PENDENTE",
      },
      body: JSON.stringify({
        reportId: validReportJson.reportId,
        appealReason: "Conta PENDENTE tentando recorrer.",
      }),
    })
  );
  assert(pendingAppealRes.status === 403, "PENDENTE caller rejected on PATCH /api/eca/report (403)");

  const wrongStateAppealRes = await ecaReportAppeal(
    new NextRequest("http://localhost:3000/api/eca/report", {
      method: "PATCH",
      headers: {
        [AUTH_HEADERS.USER_ID]: "usr_maria",
        [AUTH_HEADERS.USER_ROLE]: "CREATOR",
        [AUTH_HEADERS.USER_EMAIL]: "maria@orbitflow.space",
        [AUTH_HEADERS.USER_STATUS]: "ATIVO",
      },
      body: JSON.stringify({
        reportId: validReportJson.reportId,
        appealReason: "Conteúdo ainda não removido tentando recurso.",
      }),
    })
  );
  assert(wrongStateAppealRes.status === 409, "PATCH /api/eca/report rejects appeal before REMOVED state (409)");

  setInMemoryEcaReportStatusForTest(validReportJson.reportId!, "REMOVED");
  const wrongUserAppealRes = await ecaReportAppeal(
    new NextRequest("http://localhost:3000/api/eca/report", {
      method: "PATCH",
      headers: {
        [AUTH_HEADERS.USER_ID]: "usr_other",
        [AUTH_HEADERS.USER_ROLE]: "CREATOR",
        [AUTH_HEADERS.USER_EMAIL]: "other@orbitflow.space",
        [AUTH_HEADERS.USER_STATUS]: "ATIVO",
      },
      body: JSON.stringify({
        reportId: validReportJson.reportId,
        appealReason: "Terceiro não autorizado tentando recorrer.",
      }),
    })
  );
  assert(wrongUserAppealRes.status === 403, "PATCH /api/eca/report rejects unauthorized caller (403)");

  const validAppealRes = await ecaReportAppeal(
    new NextRequest("http://localhost:3000/api/eca/report", {
      method: "PATCH",
      headers: {
        [AUTH_HEADERS.USER_ID]: "usr_maria",
        [AUTH_HEADERS.USER_ROLE]: "CREATOR",
        [AUTH_HEADERS.USER_EMAIL]: "maria@orbitflow.space",
        [AUTH_HEADERS.USER_STATUS]: "ATIVO",
      },
      body: JSON.stringify({
        reportId: validReportJson.reportId,
        appealReason: "Conteúdo educacional original sem violação ao ECA Digital.",
      }),
    })
  );
  assert(validAppealRes.status === 200, "Authorized Art. 30 appeal on REMOVED report succeeds");

  console.log("\n==================================================");
  console.log(`🎯 LGPD & ECA SUITE SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================");
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error("Test suite fatal error:", err);
  process.exit(1);
});
