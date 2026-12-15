import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import type {
  DomainMailboxDTO,
  MailDraftDTO,
  MailLabelDTO,
  MailSuppressionDTO,
  MailboxCountsDTO,
} from "../src/types/domain-mail.types";
import type { BrevoSendEmailPayload as BrevoPayload } from "../src/types/email-verification.types";
import { createAuthToken } from "../src/lib/security/auth";
import { middleware } from "../src/middleware";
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
import { DomainMailHubRepository } from "../src/lib/db/domain-mail-hub.repository";
import { BrevoEmailProvider } from "../src/services/email/brevo.provider";
import { DomainMailService } from "../src/services/mail/domain-mail.service";
import { POST as inboundWebhookPost } from "../src/app/api/webhooks/mail-inbound/route";
import { GET as unsubscribeGet, POST as unsubscribePost } from "../src/app/api/mail/unsubscribe/route";
import { GET as mailboxesGet, POST as mailboxesPost, DELETE as mailboxesDelete } from "../src/app/api/admin/mail/mailboxes/route";
import { GET as messagesGet, POST as messagesPost } from "../src/app/api/admin/mail/messages/route";
import { PATCH as threadPatch, DELETE as threadDelete } from "../src/app/api/admin/mail/threads/[id]/route";
import { POST as threadsBulkPost } from "../src/app/api/admin/mail/threads/bulk/route";
import { GET as draftsGet, POST as draftsPost, DELETE as draftsDelete } from "../src/app/api/admin/mail/drafts/route";
import { POST as draftSendPost } from "../src/app/api/admin/mail/drafts/[id]/send/route";
import { GET as labelsGet, POST as labelsPost, DELETE as labelsDelete } from "../src/app/api/admin/mail/labels/route";
import { GET as outboundSyncGet, POST as outboundSyncPost } from "../src/app/api/admin/mail/outbound-sync/route";
import { POST as brevoWebhookPost } from "../src/app/api/webhooks/brevo/route";
import { GET as mailSignatureGet } from "../src/app/api/mail/signature/route";
import { isMailHubOwner, requireMailHubOwner } from "../src/lib/security/require-mail-hub-owner";
import { validateColdEmailStyle } from "../local-agent-server/src/email-style-validator";
import { isEligibleForSend, type OutboundLead } from "../local-agent-server/outbound-sender";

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
    canSend: true,
    canReceive: true,
    createdAtIso: new Date().toISOString(),
  };
  const sampleLabel: MailLabelDTO = {
    id: "lbl_vip",
    name: "VIP",
    color: "#2997ff",
    createdAtIso: new Date().toISOString(),
  };
  const sampleDraft: MailDraftDTO = {
    id: "drf_1",
    mailboxId: "mbx_commercial",
    mailboxAddress: "commercial@orbitflow.space",
    threadId: null,
    toEmail: "lead@brand.com",
    toName: "Lead",
    ccEmails: ["cc@brand.com"],
    bccEmails: [],
    subject: "Proposta",
    textBody: "Texto",
    includeSignature: true,
    createdAtIso: new Date().toISOString(),
    updatedAtIso: new Date().toISOString(),
  };
  const sampleCounts: MailboxCountsDTO = {
    mailboxId: "mbx_commercial",
    inboxUnread: 1,
    inboxTotal: 2,
    sentTotal: 1,
    draftsTotal: 1,
    trashTotal: 0,
    starredTotal: 1,
  };
  const sampleSuppression: MailSuppressionDTO = {
    id: "sup_1",
    email: "blocked@example.com",
    reason: "OPTED_OUT",
    source: "unsubscribe_link",
    createdAtIso: new Date().toISOString(),
  };
  assert.equal(sampleMailbox.address, "commercial@orbitflow.space");
  assert.equal(sampleMailbox.canSend && sampleMailbox.canReceive, true);
  assert.equal(sampleLabel.color, "#2997ff");
  assert.equal(sampleDraft.includeSignature, true);
  assert.equal(sampleCounts.draftsTotal, 1);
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

    // Task 4: Middleware RBAC, API Routes, Unsubscribe & Brevo Bounce Sync
    process.env.BREVO_WEBHOOK_SECRET = "test_brevo_webhook_secret_32_chars";
    const adminToken = await createAuthToken({
      id: "usr_admin_mail_01",
      email: "admin_@orbitflow.space",
      role: "ADMIN",
    });
    const creatorToken = await createAuthToken({
      id: "usr_creator_mail_01",
      email: "creator@example.com",
      role: "CREATOR",
    });

    const anonAdminReq = new NextRequest("http://localhost:3000/api/admin/mail/mailboxes", { method: "GET" });
    const anonAdminRes = await middleware(anonAdminReq);
    assert.equal(anonAdminRes.status, 401);

    const creatorAdminReq = new NextRequest("http://localhost:3000/api/admin/mail/mailboxes", {
      method: "GET",
      headers: { Authorization: `Bearer ${creatorToken}` },
    });
    const creatorAdminRes = await middleware(creatorAdminReq);
    assert.equal(creatorAdminRes.status, 403);

    // Mail Hub Task 2: Exclusive owner guard (`vihsp14@gmail.com`) & PNG Signature
    const ownerToken = await createAuthToken({
      id: "usr_owner_mail_01",
      email: "vihsp14@gmail.com",
      role: "ADMIN",
    });

    assert.equal(isMailHubOwner({ role: "ADMIN", email: "admin_@orbitflow.space" }), false);
    assert.equal(isMailHubOwner({ role: "ADMIN", email: "vihsp14@gmail.com" }), true);

    const otherAdminMiddlewareApi = await middleware(
      new NextRequest("http://localhost:3000/api/admin/mail/mailboxes", {
        method: "GET",
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    );
    assert.equal(otherAdminMiddlewareApi.status, 403);

    const otherAdminMiddlewarePage = await middleware(
      new NextRequest("http://localhost:3000/admin/mail/hub", {
        method: "GET",
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    );
    assert.equal(otherAdminMiddlewarePage.status, 307);

    const ownerMiddlewareApi = await middleware(
      new NextRequest("http://localhost:3000/api/admin/mail/mailboxes", {
        method: "GET",
        headers: { Authorization: `Bearer ${ownerToken}` },
      })
    );
    assert.equal(ownerMiddlewareApi.status, 200);

    const ownerGuardDenied = await requireMailHubOwner(
      new NextRequest("http://localhost:3000/api/admin/mail/mailboxes", {
        method: "GET",
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    );
    assert.equal(ownerGuardDenied?.status, 403);

    const ownerGuardAllowed = await requireMailHubOwner(
      new NextRequest("http://localhost:3000/api/admin/mail/mailboxes", {
        method: "GET",
        headers: { Authorization: `Bearer ${ownerToken}` },
      })
    );
    assert.equal(ownerGuardAllowed, null);

    // Signature PNG endpoint anti-abuse + valid PNG output
    const badSigImg = await mailSignatureGet(
      new NextRequest("http://localhost:3000/api/mail/signature?email=evil@attacker.com", { method: "GET" })
    );
    assert.equal(badSigImg.status, 400);

    const validSigImg = await mailSignatureGet(
      new NextRequest("http://localhost:3000/api/mail/signature?email=commercial@orbitflow.space", { method: "GET" })
    );
    assert.equal(validSigImg.status, 200);
    assert.equal(validSigImg.headers.get("content-type")?.startsWith("image/png"), true);

    // Direct API guard rejects non-owner admin (`admin_@orbitflow.space`) with 403
    const deniedDirectMbx = await mailboxesPost(
      new NextRequest("http://localhost:3000/api/admin/mail/mailboxes", {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ localPart: "bloqueado", displayName: "Blocked" }),
      })
    );
    assert.equal(deniedDirectMbx.status, 403);

    const adminCreateMbxReq = new NextRequest("http://localhost:3000/api/admin/mail/mailboxes", {
      method: "POST",
      headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ localPart: "parcerias", displayName: "Parcerias OrbitFlow" }),
    });
    const adminCreateMbxRes = await mailboxesPost(adminCreateMbxReq);
    assert.equal(adminCreateMbxRes.status, 201);

    const listMbxRes = await mailboxesGet(
      new NextRequest("http://localhost:3000/api/admin/mail/mailboxes", {
        method: "GET",
        headers: { Authorization: `Bearer ${ownerToken}` },
      })
    );
    assert.equal(listMbxRes.status, 200);

    // Review Focus #1: Inbound webhook HMAC + size cap
    const badSigRes = await inboundWebhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/mail-inbound", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-mail-timestamp": String(Math.floor(Date.now() / 1000)), "x-mail-signature": "invalid" },
        body: JSON.stringify({ to: "parcerias@orbitflow.space", from: "a@b.com", subject: "Hi", textBody: "Test" }),
      })
    );
    assert.equal(badSigRes.status, 401);

    const nowTs = Math.floor(Date.now() / 1000);
    const validInboundBody = JSON.stringify({
      to: "parcerias@orbitflow.space",
      from: "agencia@parceira.com",
      fromName: "Agencia Parceira",
      subject: "Parceria ScrollWorld",
      textBody: "Queremos testar no Shopify.",
      rfcMessageId: "<inb-http-01@parceira.com>",
    });
    const validSig = signInboundPayload(validInboundBody, nowTs, process.env.MAIL_INBOUND_SECRET!);
    const okInboundRes = await inboundWebhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/mail-inbound", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-mail-timestamp": String(nowTs), "x-mail-signature": validSig },
        body: validInboundBody,
      })
    );
    assert.equal(okInboundRes.status, 201);

    const hugeBody = JSON.stringify({ to: "parcerias@orbitflow.space", from: "a@b.com", subject: "Big", textBody: "x".repeat(530_000) });
    const hugeSig = signInboundPayload(hugeBody, nowTs, process.env.MAIL_INBOUND_SECRET!);
    const hugeRes = await inboundWebhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/mail-inbound", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-mail-timestamp": String(nowTs), "x-mail-signature": hugeSig },
        body: hugeBody,
      })
    );
    assert.equal(hugeRes.status, 413);

    // Admin messages send + list
    const adminSendRes = await messagesPost(
      new NextRequest("http://localhost:3000/api/admin/mail/messages", {
        method: "POST",
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          fromAddress: "parcerias@orbitflow.space",
          toEmail: "agencia@parceira.com",
          subject: "Re: Parceria ScrollWorld",
          textBody: "Perfeito, vamos conversar.",
        }),
      })
    );
    assert.equal(adminSendRes.status, 201);
    const threadsRes = await messagesGet(
      new NextRequest("http://localhost:3000/api/admin/mail/messages", {
        method: "GET",
        headers: { Authorization: `Bearer ${ownerToken}` },
      })
    );
    assert.equal(threadsRes.status, 200);

    // Unsubscribe GET/POST
    const uToken = createUnsubscribeToken("cancelar@prospect.com");
    const unsubRes = await unsubscribeGet(
      new NextRequest(`http://localhost:3000/api/mail/unsubscribe?token=${encodeURIComponent(uToken)}`, { method: "GET" })
    );
    assert.equal(unsubRes.status, 200);
    const unsubPostRes = await unsubscribePost(
      new NextRequest(`http://localhost:3000/api/mail/unsubscribe?token=${encodeURIComponent(uToken)}`, { method: "POST" })
    );
    assert.equal(unsubPostRes.status, 200);
    assert.equal((await DomainMailRepository.findSuppressionByEmail("cancelar@prospect.com"))?.reason, "OPTED_OUT");

    // Brevo webhook hard_bounce -> MailSuppression
    const brevoBounceRes = await brevoWebhookPost(
      new NextRequest("http://localhost:3000/api/webhooks/brevo", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-brevo-webhook-secret": process.env.BREVO_WEBHOOK_SECRET! },
        body: JSON.stringify({ event: "hard_bounce", email: "bounced@prospect.com", "message-id": "<bounce-1@brevo>" }),
      })
    );
    assert.equal(brevoBounceRes.status, 200);
    assert.equal((await DomainMailRepository.findSuppressionByEmail("bounced@prospect.com"))?.reason, "HARD_BOUNCE");

    // Outbound sync API (x-agent-secret)
    const unauthSync = await outboundSyncGet(
      new NextRequest("http://localhost:3000/api/admin/mail/outbound-sync?email=bounced@prospect.com", { method: "GET" })
    );
    assert.equal(unauthSync.status, 401);

    const authSyncCheck = await outboundSyncGet(
      new NextRequest("http://localhost:3000/api/admin/mail/outbound-sync?email=bounced@prospect.com", {
        method: "GET",
        headers: { "x-agent-secret": process.env.AGENT_SECRET_KEY! },
      })
    );
    assert.equal(authSyncCheck.status, 200);
    const syncJson = (await authSyncCheck.json()) as { data: { allowed: boolean; reason: string } };
    assert.equal(syncJson.data.allowed, false);
    assert.equal(syncJson.data.reason, "SUPPRESSED");

    const syncRecordRes = await outboundSyncPost(
      new NextRequest("http://localhost:3000/api/admin/mail/outbound-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-agent-secret": process.env.AGENT_SECRET_KEY! },
        body: JSON.stringify({
          fromAddress: "commercial@orbitflow.space",
          toEmail: "novo@lead.com",
          toName: "Novo Lead",
          subject: "novo lead product showcase",
          textBody: "Take a look at https://orbitflow.space and picture your product like that.",
          providerMessageId: "<agent-sync-1@brevo>",
        }),
      })
    );
    assert.equal(syncRecordRes.status, 201);

    // Task 5: validateColdEmailStyle compatibility with List-Unsubscribe only in headers
    const sampleLead: OutboundLead = {
      tipo: "DTC",
      nomeEmpresa: "Nordic Watch",
      paisMercado: "US",
      nichoSegmento: "Watches",
      dominioSite: "nordicwatch.com",
      emailContato: "hello@nordicwatch.com",
      decisorResponsavel: "Alex",
      cargoDecisor: "Founder",
      scoreFit: 85,
      statusFunil: "PENDENTE_ENVIO",
      evidenciaPublica: "Static product photos on mobile",
      assuntoProposta: "nordic watch product showcase",
      corpoProposta:
        "Alex,\n\nYour product pages use static photos on mobile where shoppers cannot inspect case finishing.\n\nTake a look at https://orbitflow.space and picture your product like that.\n\nWorth trying on one launch?",
      fonteInvestigacao: "manual",
    };
    const styleCheck = validateColdEmailStyle({
      subject: sampleLead.assuntoProposta,
      body: sampleLead.corpoProposta,
      prospectNames: [sampleLead.nomeEmpresa, sampleLead.decisorResponsavel],
      maxWords: 65,
      requireOrbitFlowLink: true,
    });
    assert.equal(styleCheck.valid, true);
    assert.equal(styleCheck.linkCount, 1);
    assert.equal(isEligibleForSend(sampleLead), true);

    // Mail Hub Task 3: Gmail folder semantics, Drafts, Labels, Search & Trash
    DomainMailRepository.clearMemoryStores();
    const hubMailboxes = await DomainMailRepository.ensureDefaultMailboxes();
    const commercialMbx = hubMailboxes.find((m) => m.address === "commercial@orbitflow.space")!;
    const supportMbx = hubMailboxes.find((m) => m.address === "support_@orbitflow.space")!;

    const thrA = await DomainMailRepository.appendMessageToThread({
      mailboxId: commercialMbx.id,
      subject: "Proposta Relogios",
      externalEmail: "buyer@rolex.com",
      externalName: "Buyer",
      folder: "INBOX",
      source: "INBOUND",
      direction: "INBOUND",
      fromEmail: "buyer@rolex.com",
      toEmail: commercialMbx.address,
      textBody: "Queremos testar ScrollWorld na pagina do produto.",
    });
    await DomainMailRepository.appendMessageToThread({
      threadId: thrA.threadId,
      mailboxId: commercialMbx.id,
      subject: "Proposta Relogios",
      externalEmail: "buyer@rolex.com",
      folder: "SENT",
      source: "INBOUND",
      direction: "OUTBOUND",
      fromEmail: commercialMbx.address,
      toEmail: "buyer@rolex.com",
      ccEmails: ["diretor@rolex.com"],
      textBody: "Segue link de demonstracao.",
    });

    const thrB = await DomainMailRepository.appendMessageToThread({
      mailboxId: supportMbx.id,
      subject: "Duvida Suporte Relogios",
      externalEmail: "help@other.com",
      folder: "INBOX",
      source: "INBOUND",
      direction: "INBOUND",
      fromEmail: "help@other.com",
      toEmail: supportMbx.address,
      textBody: "Relogios no mobile.",
    });

    // Review Focus #4: Thread with INBOUND + OUTBOUND appears in BOTH INBOX and SENT
    const inboxCommercial = await DomainMailHubRepository.listHubThreads({
      mailboxId: commercialMbx.id,
      view: "INBOX",
    });
    const sentCommercial = await DomainMailHubRepository.listHubThreads({
      mailboxId: commercialMbx.id,
      view: "SENT",
    });
    assert.equal(inboxCommercial.some((t) => t.id === thrA.threadId), true);
    assert.equal(sentCommercial.some((t) => t.id === thrA.threadId), true);

    // Labels + Review Focus #6: Search & Label scoped strictly to mailboxId
    const vipLabel = await DomainMailHubRepository.createLabel("VIP", "#00f3ff");
    await DomainMailHubRepository.setThreadLabels(thrA.threadId, [vipLabel.id]);
    await DomainMailHubRepository.setThreadLabels(thrB.threadId, [vipLabel.id]);

    const searchCommercial = await DomainMailHubRepository.listHubThreads({
      mailboxId: commercialMbx.id,
      view: "ALL",
      q: "Relogios",
      labelId: vipLabel.id,
    });
    assert.equal(searchCommercial.length, 1);
    assert.equal(searchCommercial[0]?.id, thrA.threadId);
    assert.equal(searchCommercial[0]?.labels[0]?.name, "VIP");

    // Drafts CRUD + Counts
    const savedDraft = await DomainMailHubRepository.saveDraft({
      mailboxId: commercialMbx.id,
      toEmail: "prospect@brand.com",
      ccEmails: ["cc@brand.com"],
      subject: "Rascunho Comercial",
      textBody: "Corpo inicial",
    });
    const updatedDraft = await DomainMailHubRepository.saveDraft({
      id: savedDraft.id,
      mailboxId: commercialMbx.id,
      subject: "Rascunho Atualizado",
    });
    assert.equal(updatedDraft.subject, "Rascunho Atualizado");
    assert.equal((await DomainMailHubRepository.listDrafts(commercialMbx.id)).length, 1);

    const countsBeforeTrash = await DomainMailHubRepository.getMailboxCounts();
    const comCounts = countsBeforeTrash.find((c) => c.mailboxId === commercialMbx.id);
    assert.equal(comCounts?.inboxTotal, 1);
    assert.equal(comCounts?.sentTotal, 1);
    assert.equal(comCounts?.draftsTotal, 1);

    // Review Focus #4: TRASH & Permanent Delete Guard
    const badPermDelete = await DomainMailHubRepository.deleteThreadPermanently(thrA.threadId);
    assert.equal(badPermDelete.deleted, false);
    assert.equal(badPermDelete.reason, "NOT_IN_TRASH");

    await DomainMailHubRepository.updateThread(thrA.threadId, { folder: "TRASH", isStarred: true });
    assert.equal(
      (await DomainMailHubRepository.listHubThreads({ mailboxId: commercialMbx.id, view: "INBOX" })).length,
      0
    );
    assert.equal(
      (await DomainMailHubRepository.listHubThreads({ mailboxId: commercialMbx.id, view: "TRASH" })).length,
      1
    );

    const okPermDelete = await DomainMailHubRepository.deleteThreadPermanently(thrA.threadId);
    assert.equal(okPermDelete.deleted, true);

    await DomainMailHubRepository.deleteDraft(savedDraft.id);
    assert.equal((await DomainMailHubRepository.listDrafts(commercialMbx.id)).length, 0);

    // Delete mailbox guard (cannot delete last active mailbox)
    const delSupport = await DomainMailHubRepository.deleteMailbox(supportMbx.id);
    assert.equal(delSupport.deleted, true);

    // Mail Hub Task 4: canSend/canReceive flags, Cc/Bcc, PNG Signature & sendDraft
    const sendOnlyMbx = await DomainMailRepository.createMailbox({
      localPart: "no-reply",
      displayName: "No Reply",
      canSend: true,
      canReceive: false,
    });
    const recvOnlyMbx = await DomainMailRepository.createMailbox({
      localPart: "inbound-only",
      displayName: "Inbound Only",
      canSend: false,
      canReceive: true,
    });

    const sendBlockedRes = await DomainMailService.sendEmail({
      fromAddress: recvOnlyMbx.address,
      toEmail: "lead@brand.com",
      subject: "Blocked Send",
      textBody: "Should fail",
    });
    assert.equal(sendBlockedRes.success, false);
    assert.equal(sendBlockedRes.code, "MAILBOX_SEND_DISABLED");

    const recvBlockedRes = await DomainMailService.ingestInbound({
      to: sendOnlyMbx.address,
      from: "external@brand.com",
      subject: "Blocked Receive",
      textBody: "Should fail",
      rfcMessageId: "<recv-blocked-01@brand.com>",
    });
    assert.equal(recvBlockedRes.status, "NOT_FOUND");

    const hubCaptures: BrevoPayload[] = [];
    BrevoEmailProvider.setTransportHook(async (p) => {
      hubCaptures.push(p);
      return { messageId: `<hub-draft-${hubCaptures.length}@orbitflow.space>` };
    });

    const draftToDispatch = await DomainMailHubRepository.saveDraft({
      mailboxId: commercialMbx.id,
      toEmail: "vip@brand.com",
      toName: "VIP Brand",
      ccEmails: ["cc1@brand.com"],
      bccEmails: ["bcc1@brand.com"],
      subject: "Proposta VIP",
      textBody: "Ola VIP",
      includeSignature: true,
    });

    const draftSendRes = await DomainMailService.sendDraft(draftToDispatch.id);
    assert.equal(draftSendRes.success, true);
    assert.deepEqual(hubCaptures[0]?.cc, ["cc1@brand.com"]);
    assert.deepEqual(hubCaptures[0]?.bcc, ["bcc1@brand.com"]);
    assert.equal(
      hubCaptures[0]?.htmlContent.includes("/api/mail/signature?email=commercial%40orbitflow.space"),
      true
    );
    assert.equal(await DomainMailHubRepository.getDraftById(draftToDispatch.id), null);

    // Review Focus #5: second sendDraft call returns draftNotFound
    const secondDraftSend = await DomainMailService.sendDraft(draftToDispatch.id);
    assert.equal(secondDraftSend.success, false);
    assert.equal(secondDraftSend.draftNotFound, true);

    // Mail Hub Task 5: HTTP Routes for Labels, Drafts, Threads PATCH/DELETE, Bulk & Mailboxes counts
    const lblCreateRes = await labelsPost(
      new NextRequest("http://localhost:3000/api/admin/mail/labels", {
        method: "POST",
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Prioridade", color: "#ff9f0a" }),
      })
    );
    assert.equal(lblCreateRes.status, 201);
    const lblJson = (await lblCreateRes.json()) as { data: { id: string } };
    assert.equal(
      (
        await labelsGet(
          new NextRequest("http://localhost:3000/api/admin/mail/labels", {
            method: "GET",
            headers: { Authorization: `Bearer ${ownerToken}` },
          })
        )
      ).status,
      200
    );

    const httpDraftRes = await draftsPost(
      new NextRequest("http://localhost:3000/api/admin/mail/drafts", {
        method: "POST",
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          mailboxId: commercialMbx.id,
          toEmail: "cliente@loja.com",
          ccEmails: ["socio@loja.com"],
          subject: "Rascunho HTTP",
          textBody: "Mensagem HTTP",
        }),
      })
    );
    assert.equal(httpDraftRes.status, 201);
    const httpDraftJson = (await httpDraftRes.json()) as { data: { id: string } };
    assert.equal(
      (
        await draftsGet(
          new NextRequest(`http://localhost:3000/api/admin/mail/drafts?mailboxId=${commercialMbx.id}`, {
            method: "GET",
            headers: { Authorization: `Bearer ${ownerToken}` },
          })
        )
      ).status,
      200
    );

    const httpDraftSendRes = await draftSendPost(
      new NextRequest(`http://localhost:3000/api/admin/mail/drafts/${httpDraftJson.data.id}/send`, {
        method: "POST",
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
      { params: Promise.resolve({ id: httpDraftJson.data.id }) }
    );
    assert.equal(httpDraftSendRes.status, 201);
    const httpDraftSendJson = (await httpDraftSendRes.json()) as { data: { threadId: string } };

    // Double send returns 404
    const httpDraftDoubleSend = await draftSendPost(
      new NextRequest(`http://localhost:3000/api/admin/mail/drafts/${httpDraftJson.data.id}/send`, {
        method: "POST",
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
      { params: Promise.resolve({ id: httpDraftJson.data.id }) }
    );
    assert.equal(httpDraftDoubleSend.status, 404);

    // Patch thread label & Trash guard (409 before TRASH, 200 after TRASH)
    const tid = httpDraftSendJson.data.threadId;
    const patchRes = await threadPatch(
      new NextRequest(`http://localhost:3000/api/admin/mail/threads/${tid}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ isStarred: true, labelIds: [lblJson.data.id] }),
      }),
      { params: Promise.resolve({ id: tid }) }
    );
    assert.equal(patchRes.status, 200);

    const prematureDel = await threadDelete(
      new NextRequest(`http://localhost:3000/api/admin/mail/threads/${tid}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
      { params: Promise.resolve({ id: tid }) }
    );
    assert.equal(prematureDel.status, 409);

    const bulkTrash = await threadsBulkPost(
      new NextRequest("http://localhost:3000/api/admin/mail/threads/bulk", {
        method: "POST",
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "MOVE_TO_TRASH", threadIds: [tid] }),
      })
    );
    assert.equal(bulkTrash.status, 200);

    const permDel = await threadDelete(
      new NextRequest(`http://localhost:3000/api/admin/mail/threads/${tid}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
      { params: Promise.resolve({ id: tid }) }
    );
    assert.equal(permDel.status, 200);

    // Mailboxes counts + delete non-last mailbox + delete draft/label
    const mbxWithCounts = await mailboxesGet(
      new NextRequest("http://localhost:3000/api/admin/mail/mailboxes", {
        method: "GET",
        headers: { Authorization: `Bearer ${ownerToken}` },
      })
    );
    assert.equal(mbxWithCounts.status, 200);
    const mbxJson = (await mbxWithCounts.json()) as { counts?: unknown[] };
    assert.equal(Array.isArray(mbxJson.counts), true);

    assert.equal(
      (
        await mailboxesDelete(
          new NextRequest(`http://localhost:3000/api/admin/mail/mailboxes?id=${sendOnlyMbx.id}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${ownerToken}` },
          })
        )
      ).status,
      200
    );
    assert.equal(
      (
        await labelsDelete(
          new NextRequest(`http://localhost:3000/api/admin/mail/labels?id=${lblJson.data.id}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${ownerToken}` },
          })
        )
      ).status,
      200
    );

    // Regression: deleting a thread referenced by a reply draft clears draft.threadId (SetNull) so sendDraft succeeds
    const orphanTarget = await DomainMailService.sendEmail({
      fromAddress: commercialMbx.address,
      toEmail: "orphan@brand.com",
      subject: "Thread to delete",
      textBody: "Initial message",
      includeSignature: false,
    });
    assert.equal(orphanTarget.success, true);
    const orphanReplyDraft = await DomainMailHubRepository.saveDraft({
      mailboxId: commercialMbx.id,
      threadId: orphanTarget.threadId,
      toEmail: "orphan@brand.com",
      subject: "Re: Thread to delete",
      textBody: "Reply after thread deletion",
      includeSignature: false,
    });
    await DomainMailHubRepository.bulkUpdateThreads([orphanTarget.threadId!], "MOVE_TO_TRASH");
    const delOrphanRes = await DomainMailHubRepository.deleteThreadPermanently(orphanTarget.threadId!);
    assert.equal(delOrphanRes.deleted, true);
    const refreshedDraft = await DomainMailHubRepository.getDraftById(orphanReplyDraft.id);
    assert.equal(refreshedDraft?.threadId, null);
    const sendOrphanDraft = await DomainMailService.sendDraft(orphanReplyDraft.id);
    assert.equal(sendOrphanDraft.success, true);

    // Regression: LGPD suppression blocks suppressed Cc/Bcc recipients and concurrent sendDraft sends only once
    await DomainMailRepository.upsertSuppression({
      email: "optout-cc@brand.com",
      reason: "OPTED_OUT",
      source: "test",
    });
    const ccSuppressedRes = await DomainMailService.sendEmail({
      fromAddress: commercialMbx.address,
      toEmail: "clean@brand.com",
      cc: ["optout-cc@brand.com"],
      subject: "Blocked Cc",
      textBody: "Should fail",
    });
    assert.equal(ccSuppressedRes.success, false);
    assert.equal(ccSuppressedRes.code, "SUPPRESSED_RECIPIENT");

    const raceDraft = await DomainMailHubRepository.saveDraft({
      mailboxId: commercialMbx.id,
      toEmail: "race@brand.com",
      subject: "Concurrent Draft",
      textBody: "Send once",
      includeSignature: false,
    });
    const [raceA, raceB] = await Promise.all([
      DomainMailService.sendDraft(raceDraft.id),
      DomainMailService.sendDraft(raceDraft.id),
    ]);
    assert.equal([raceA.success, raceB.success].filter(Boolean).length, 1);

    const tempDraft = await DomainMailHubRepository.saveDraft({
      mailboxId: commercialMbx.id,
      subject: "Descartar",
    });
    assert.equal(
      (
        await draftsDelete(
          new NextRequest(`http://localhost:3000/api/admin/mail/drafts?id=${tempDraft.id}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${ownerToken}` },
          })
        )
      ).status,
      200
    );
  } finally {
    BrevoEmailProvider.clearTransportHook();
  }

  console.log("PASS: domain-mail Hub Task 5 checks");
}

void runDomainMailTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
