import assert from "node:assert/strict";
import type { DomainMailboxDTO, MailSuppressionDTO } from "../src/types/domain-mail.types";
import {
  getConfiguredMailDomain,
  validateLocalPart,
  assertSafeHeaderValue,
  signInboundPayload,
  verifyInboundSignature,
  verifyAgentSyncSecret,
  createUnsubscribeToken,
  verifyUnsubscribeToken,
  sanitizeEmailHtml,
} from "../src/services/mail/mail-security.service";
import { DomainMailRepository } from "../src/lib/db/domain-mail-repository";

async function runDomainMailTests(): Promise<void> {
  process.env.MAIL_DOMAIN = "orbitflow.space";
  process.env.MAIL_INBOUND_SECRET = "test_inbound_hmac_secret_32_chars_ok";
  process.env.AGENT_SECRET_KEY = "test_agent_secret_key_32_chars_ok";
  process.env.OTP_SECRET = "test_otp_secret_key_32_chars_ok_1234";

  // Task 1 contracts
  const sampleMailbox: DomainMailboxDTO = {
    id: "mbx_commercial",
    localPart: "commercial",
    address: "commercial@orbitflow.space",
    displayName: "OrbitFlow Commercial",
    isActive: true,
    isCatchAll: false,
    createdAtIso: new Date().toISOString(),
  };
  const sampleSuppression: MailSuppressionDTO = {
    id: "sup_1",
    email: "blocked@example.com",
    reason: "OPTED_OUT",
    source: "unsubscribe_link",
    createdAtIso: new Date().toISOString(),
  };
  assert.equal(sampleMailbox.address, "commercial@orbitflow.space");
  assert.equal(sampleSuppression.reason, "OPTED_OUT");

  // Task 2: Security helpers
  assert.equal(getConfiguredMailDomain(), "orbitflow.space");

  const supportUnderscore = validateLocalPart("support_");
  assert.equal(supportUnderscore.valid, true);
  assert.equal(supportUnderscore.normalized, "support_");

  const adminUnderscore = validateLocalPart("admin_");
  assert.equal(adminUnderscore.valid, true);
  assert.equal(adminUnderscore.normalized, "admin_");

  const invalidLocal = validateLocalPart("bad local@domain");
  assert.equal(invalidLocal.valid, false);

  assert.equal(assertSafeHeaderValue("Proposta ScrollWorld"), true);
  assert.equal(assertSafeHeaderValue("Assunto\r\nBcc: evil@evil.com"), false);

  // Review Focus #1: HMAC & Anti-replay (300s)
  const rawBody = JSON.stringify({ to: "commercial@orbitflow.space", from: "lead@acme.com" });
  const nowSec = 1_700_000_000;
  const sig = signInboundPayload(rawBody, nowSec, process.env.MAIL_INBOUND_SECRET);
  assert.equal(verifyInboundSignature(rawBody, nowSec, sig, process.env.MAIL_INBOUND_SECRET, nowSec + 10), true);
  assert.equal(verifyInboundSignature(rawBody, nowSec, "tampered_sig", process.env.MAIL_INBOUND_SECRET, nowSec + 10), false);
  assert.equal(verifyInboundSignature(rawBody, nowSec - 301, sig, process.env.MAIL_INBOUND_SECRET, nowSec), false);

  // Agent secret check
  assert.equal(verifyAgentSyncSecret(process.env.AGENT_SECRET_KEY), true);
  assert.equal(verifyAgentSyncSecret("wrong"), false);
  assert.equal(verifyAgentSyncSecret(null), false);

  // Review Focus #2: HTML XSS sanitization
  const dirtyHtml =
    '<p>Olá</p><script>alert(1)</script><img src="x" onerror="fetch(1)"><a href="javascript:alert(2)">Link</a><iframe src="https://evil.com"></iframe>';
  const cleanHtml = sanitizeEmailHtml(dirtyHtml);
  assert.equal(cleanHtml.includes("<script"), false);
  assert.equal(cleanHtml.includes("onerror"), false);
  assert.equal(cleanHtml.includes("javascript:"), false);
  assert.equal(cleanHtml.includes("<iframe"), false);
  assert.equal(cleanHtml.includes("<p>Olá</p>"), true);

  // Unsubscribe HMAC token
  const unsubToken = createUnsubscribeToken("Lead@Empresa.com");
  const verifiedUnsub = verifyUnsubscribeToken(unsubToken);
  assert.equal(verifiedUnsub?.email, "lead@empresa.com");
  assert.equal(verifyUnsubscribeToken(`${unsubToken}tamper`), null);

  // Repository dual mode (memory in test without DB)
  DomainMailRepository.clearMemoryStores();
  const seeded = await DomainMailRepository.ensureDefaultMailboxes();
  assert.equal(seeded.some((m) => m.address === "commercial@orbitflow.space"), true);
  assert.equal(seeded.some((m) => m.address === "support_@orbitflow.space"), true);
  assert.equal(seeded.some((m) => m.address === "admin_@orbitflow.space"), true);

  const created = await DomainMailRepository.createMailbox({
    localPart: "vendas",
    displayName: "Vendas OrbitFlow",
    isCatchAll: true,
  });
  assert.equal(created.address, "vendas@orbitflow.space");
  assert.equal(created.isCatchAll, true);

  const catchAll = await DomainMailRepository.findCatchAllMailbox();
  assert.equal(catchAll?.address, "vendas@orbitflow.space");

  const sup = await DomainMailRepository.upsertSuppression({
    email: "Lead@Empresa.com",
    reason: "OPTED_OUT",
    source: "unsubscribe_link",
  });
  assert.equal(sup.email, "lead@empresa.com");
  assert.equal((await DomainMailRepository.findSuppressionByEmail("lead@empresa.com"))?.reason, "OPTED_OUT");

  console.log("PASS: domain-mail Task 1 & Task 2 checks");
}

void runDomainMailTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
