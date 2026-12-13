import assert from "node:assert/strict";
import type { DomainMailboxDTO, MailSuppressionDTO } from "../src/types/domain-mail.types";
import type { BrevoSendEmailPayload as BrevoPayload } from "../src/types/email-verification.types";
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
import { BrevoEmailProvider } from "../src/services/email/brevo.provider";
import { DomainMailService } from "../src/services/mail/domain-mail.service";

async function runDomainMailTests(): Promise<void> {
  process.env.MAIL_DOMAIN = "orbitflow.space";
  process.env.MAIL_INBOUND_SECRET = "test_inbound_hmac_secret_32_chars_ok";
  process.env.AGENT_SECRET_KEY = "test_agent_secret_key_32_chars_ok";
  process.env.OTP_SECRET = "test_otp_secret_key_32_chars_ok_1234";
  process.env.MAIL_FORCE_MEMORY = "true";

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
  assert.equal(validateLocalPart("support_").valid, true);
  assert.equal(validateLocalPart("admin_").valid, true);
  assert.equal(validateLocalPart("bad local@domain").valid, false);
  assert.equal(assertSafeHeaderValue("Proposta ScrollWorld"), true);
  assert.equal(assertSafeHeaderValue("Assunto\r\nBcc: evil@evil.com"), false);

  const rawBody = JSON.stringify({ to: "commercial@orbitflow.space", from: "lead@acme.com" });
  const nowSec = 1_700_000_000;
  const sig = signInboundPayload(rawBody, nowSec, process.env.MAIL_INBOUND_SECRET);
  assert.equal(verifyInboundSignature(rawBody, nowSec, sig, process.env.MAIL_INBOUND_SECRET, nowSec + 10), true);
  assert.equal(verifyInboundSignature(rawBody, nowSec, "tampered", process.env.MAIL_INBOUND_SECRET, nowSec + 10), false);
  assert.equal(verifyInboundSignature(rawBody, nowSec - 301, sig, process.env.MAIL_INBOUND_SECRET, nowSec), false);

  assert.equal(verifyAgentSyncSecret(process.env.AGENT_SECRET_KEY), true);
  assert.equal(verifyAgentSyncSecret("wrong"), false);
  assert.equal(verifyAgentSyncSecret(null), false);

  const dirtyHtml =
    '<p>Olá</p><script>alert(1)</script><img src="x" onerror="fetch(1)"><a href="javascript:alert(2)">Link</a><iframe src="https://evil.com"></iframe>';
  const cleanHtml = sanitizeEmailHtml(dirtyHtml);
  assert.equal(cleanHtml.includes("<script"), false);
  assert.equal(cleanHtml.includes("onerror"), false);
  assert.equal(cleanHtml.includes("javascript:"), false);
  assert.equal(cleanHtml.includes("<iframe"), false);
  assert.equal(cleanHtml.includes("<p>Olá</p>"), true);

  const unsubToken = createUnsubscribeToken("Lead@Empresa.com");
  assert.equal(verifyUnsubscribeToken(unsubToken)?.email, "lead@empresa.com");
  assert.equal(verifyUnsubscribeToken(`${unsubToken}tamper`), null);

  // Task 2: Repository dual mode
  DomainMailRepository.clearMemoryStores();
  const seeded = await DomainMailRepository.ensureDefaultMailboxes();
  assert.equal(seeded.some((m) => m.address === "commercial@orbitflow.space"), true);
  assert.equal(seeded.some((m) => m.address === "support_@orbitflow.space"), true);
  assert.equal(seeded.some((m) => m.address === "admin_@orbitflow.space"), true);

  const created = await DomainMailRepository.createMailbox({
    localPart: "vendas",
    displayName: "Vendas OrbitFlow",
    isCatchAll: false,
  });
  assert.equal(created.address, "vendas@orbitflow.space");

  // Task 3: DomainMailService + Brevo dynamic sender
  const capturedPayloads: BrevoPayload[] = [];
  BrevoEmailProvider.setTransportHook(async (payload) => {
    capturedPayloads.push(payload);
    return { messageId: `<brevo-test-${capturedPayloads.length}@orbitflow.space>` };
  });

  try {
    // Review Focus #3: Sender spoofing & CRLF blocked
    const spoofed = await DomainMailService.sendEmail({
      fromAddress: "ceo@google.com",
      toEmail: "prospect@brand.com",
      subject: "Teste",
      textBody: "Corpo",
    });
    assert.equal(spoofed.success, false);
    assert.equal(spoofed.code, "MAILBOX_NOT_FOUND");

    const crlf = await DomainMailService.sendEmail({
      fromAddress: "vendas@orbitflow.space",
      toEmail: "prospect@brand.com",
      subject: "Teste\r\nBcc: attacker@evil.com",
      textBody: "Corpo",
    });
    assert.equal(crlf.success, false);
    assert.equal(crlf.code, "HEADER_INJECTION");

    // Valid send via Brevo from vendas@orbitflow.space
    const sentRes = await DomainMailService.sendEmail({
      fromAddress: "vendas@orbitflow.space",
      toEmail: "founder@watchbrand.com",
      toName: "Founder",
      subject: "watchbrand product showcase",
      textBody: "Take a look at https://orbitflow.space and picture your product like that.",
    });
    assert.equal(sentRes.success, true);
    assert.ok(sentRes.threadId);
    assert.equal(capturedPayloads[0]?.sender?.email, "vendas@orbitflow.space");
    assert.equal(capturedPayloads[0]?.replyTo, "vendas@orbitflow.space");

    // Agent outbound sync record
    const agentMsg = await DomainMailService.recordAgentOutbound({
      fromAddress: "commercial@orbitflow.space",
      toEmail: "lead@luxuryboots.com",
      toName: "Luxury Boots",
      subject: "luxury boots product showcase",
      textBody: "Take a look at https://orbitflow.space and picture your product like that.",
      providerMessageId: "<agent-brevo-01@smtp-relay.mailin.fr>",
      rfcMessageId: "<agent-rfc-01@orbitflow.space>",
    });
    assert.equal(agentMsg.fromEmail, "commercial@orbitflow.space");
    assert.equal(agentMsg.direction, "OUTBOUND");

    // Inbound reply links to same thread and blocks future cold outreach (Review Focus #4)
    const inboundReply = await DomainMailService.ingestInbound({
      to: "commercial@orbitflow.space",
      from: "lead@luxuryboots.com",
      fromName: "Luxury Boots CEO",
      subject: "Re: luxury boots product showcase",
      textBody: "Interessante, pode mandar mais detalhes?",
      htmlBody: '<p>Interessante</p><script>alert("xss")</script>',
      rfcMessageId: "<reply-01@luxuryboots.com>",
      inReplyTo: "<agent-rfc-01@orbitflow.space>",
    });
    assert.equal(inboundReply.status, "INGESTED");
    assert.equal(inboundReply.threadId, agentMsg.threadId);

    const eligReplied = await DomainMailService.checkOutboundEligibility("lead@luxuryboots.com");
    assert.equal(eligReplied.allowed, false);
    assert.equal(eligReplied.reason, "ALREADY_REPLIED");

    // Suppression blocks both sendEmail and checkOutboundEligibility
    await DomainMailRepository.upsertSuppression({
      email: "optout@brand.com",
      reason: "OPTED_OUT",
      source: "unsubscribe_link",
    });
    const eligSup = await DomainMailService.checkOutboundEligibility("optout@brand.com");
    assert.equal(eligSup.allowed, false);
    assert.equal(eligSup.reason, "SUPPRESSED");

    const blockedSend = await DomainMailService.sendEmail({
      fromAddress: "commercial@orbitflow.space",
      toEmail: "optout@brand.com",
      subject: "Follow up",
      textBody: "Ola",
    });
    assert.equal(blockedSend.success, false);
    assert.equal(blockedSend.code, "SUPPRESSED_RECIPIENT");

    // Review Focus #5: Unknown recipient without catch-all returns NOT_FOUND
    const adminMbx = seeded.find((m) => m.isCatchAll);
    assert.ok(adminMbx);
    await DomainMailRepository.updateMailbox(adminMbx.id, { isCatchAll: false });
    const unknownTarget = await DomainMailService.ingestInbound({
      to: "naoexiste@orbitflow.space",
      from: "spammer@unknown.com",
      subject: "Spam",
      textBody: "Hello",
      rfcMessageId: "<spam-01@unknown.com>",
    });
    assert.equal(unknownTarget.status, "NOT_FOUND");
    await DomainMailRepository.updateMailbox(adminMbx.id, { isCatchAll: true });
  } finally {
    BrevoEmailProvider.clearTransportHook();
  }

  console.log("PASS: domain-mail Task 1, 2 & 3 checks");
}

void runDomainMailTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
