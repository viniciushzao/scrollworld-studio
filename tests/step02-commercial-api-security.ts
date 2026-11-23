/**
 * Step 02 Automated Test Suite: Commercial API Routes, RBAC Security & Mailer
 * 
 * Tests:
 * 1. Nodemailer SMTP Service (src/services/email/smtp-mailer.ts):
 *    - Environment variable configuration (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM)
 *    - Sandbox mode detection and fallback
 *    - Input validation for recipient (to) and subject
 *    - In-memory sent email tracking, retrieval and clearing
 * 2. Webhook Product Events Ingestion (src/app/api/webhooks/product-events/route.ts):
 *    - Rejection of invalid JSON and empty bodies (HTTP 400)
 *    - Rejection of missing or empty eventName (HTTP 400)
 *    - Successful ingestion into ProductEventQueue (HTTP 201)
 *    - Metadata JSON parsing and persistence
 * 3. Agent Synchronization Endpoint (src/app/api/admin/agent-sync/route.ts):
 *    - Strict rejection without 'x-agent-secret' header (HTTP 401)
 *    - Strict rejection with invalid secret key (HTTP 401)
 *    - Authenticated heartbeat ping recording and last_ping_at update (HTTP 200)
 *    - Ingestion of agent logs and calculation of token costs
 *    - Ingestion of agent approvals
 *    - Marking events as processed by agent
 *    - Return of pending events (processed_by_agent: false) and admin decisions
 * 4. Admin Approvals Management (src/app/api/admin/approvals/route.ts):
 *    - Rejection of anonymous/unauthenticated users (HTTP 401)
 *    - Rejection of authenticated non-admin users (role !== 'ADMIN') (HTTP 403)
 *    - Retrieval of pending approvals by ADMIN (HTTP 200)
 *    - Input validation on approval update (HTTP 400)
 *    - Rejection for non-existent approval ID (HTTP 404)
 *    - Status update to REJECTED (no email sent)
 *    - Status update to APPROVED with actionType === 'EMAIL_DISPATCH' (triggers SmtpMailer)
 *    - Status update to APPROVED with actionType !== 'EMAIL_DISPATCH' (no email sent)
 * 5. Consolidated Commercial Dashboard API (src/app/api/admin/commercial/route.ts):
 *    - Rejection of unauthenticated users (HTTP 401)
 *    - Rejection of non-admin users (HTTP 403)
 *    - Successful retrieval by ADMIN with valid JWT / headers (HTTP 200)
 *    - Verification of the 7 approved commercial metrics in payload
 *    - Heartbeat status (online/offline indicator, last ping, monthly spend)
 *    - Pending approvals list and recent agent logs
 *    - Strict verification: ZERO presence of the 8 prohibited metrics
 * 6. Edge Middleware Guard Integration (src/middleware.ts):
 *    - Edge RBAC protection on /api/admin/commercial and /api/admin/approvals
 *    - Public exemption on /api/webhooks and /api/admin/agent-sync
 */

import { NextRequest } from "next/server";
import { SmtpMailer, smtpMailer } from "../src/services/email/smtp-mailer";
import { CommercialRepository } from "../src/lib/db/commercial-repository";
import { CommercialMetricsService, PROHIBITED_METRICS_LIST } from "../src/services/commercial/metrics-service";
import { createAuthToken } from "../src/lib/security/auth";
import { POST as webhookHandler } from "../src/app/api/webhooks/product-events/route";
import { GET as agentSyncGetHandler, POST as agentSyncPostHandler } from "../src/app/api/admin/agent-sync/route";
import { GET as approvalsGetHandler, POST as approvalsPostHandler, PATCH as approvalsPatchHandler } from "../src/app/api/admin/approvals/route";
import { GET as commercialGetHandler } from "../src/app/api/admin/commercial/route";
import { middleware } from "../src/middleware";

async function runStep02TestSuite() {
  console.log("==================================================================");
  console.log("🚀 STARTING STEP 02: COMMERCIAL API, SECURITY & MAILER TEST SUITE");
  console.log("==================================================================");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, details?: any) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`, details ?? "");
      failed++;
    }
  }

  // Clear in-memory stores before tests
  CommercialRepository.clearMemoryStores();
  smtpMailer.clearSentEmails();

  const TEST_AGENT_SECRET = "test_agent_secret_key_sprint2";
  process.env.AGENT_SECRET_KEY = TEST_AGENT_SECRET;

  // Generate real JWT tokens for authentication testing
  const adminToken = await createAuthToken({
    id: "usr_admin_commercial_01",
    email: "commercial.admin@scrollworld.studio",
    role: "ADMIN",
  });

  const creatorToken = await createAuthToken({
    id: "usr_creator_normal_01",
    email: "creator@example.com",
    role: "CREATOR",
  });

  // --------------------------------------------------------------------------
  // [1] SmtpMailer Service & Sandbox Validation
  // --------------------------------------------------------------------------
  console.log("\n[1] Testing SmtpMailer Service & Sandbox Mode...");

  assert(smtpMailer.isSandboxMode(), "SmtpMailer defaults to sandbox mode in test environment");

  const invalidEmailRes = await smtpMailer.sendMail({
    to: "invalid-email-no-at",
    subject: "Test Subject",
    text: "Body",
  });
  assert(!invalidEmailRes.success && Boolean(invalidEmailRes.error?.includes("invalid")), "Rejects invalid recipient email address");

  const emptySubjectRes = await smtpMailer.sendMail({
    to: "client@example.com",
    subject: "   ",
    text: "Body",
  });
  assert(!emptySubjectRes.success && Boolean(emptySubjectRes.error?.includes("subject")), "Rejects empty email subject");

  const validSendRes = await smtpMailer.sendMail({
    to: "vip.customer@enterprise.com",
    subject: "ScrollWorld Studio - Special Enterprise Offer",
    html: "<h1>Welcome</h1><p>Here is your proposal.</p>",
    text: "Welcome. Here is your proposal.",
  });
  assert(validSendRes.success && validSendRes.sandbox === true, "Dispatches email in sandbox mode successfully");
  assert(typeof validSendRes.messageId === "string" && validSendRes.messageId.length > 0, "Returns valid messageId");

  const sentList = smtpMailer.getSentEmails();
  assert(sentList.length === 1, `Recorded 1 email in sandbox buffer (got ${sentList.length})`);
  assert(sentList[0].to === "vip.customer@enterprise.com", "Recorded correct recipient");
  assert(sentList[0].subject.includes("Enterprise Offer"), "Recorded correct subject");

  const crlfSubjectRes = await smtpMailer.sendMail({
    to: "client@example.com",
    subject: "Subject\r\nBcc: attacker@evil.com",
    text: "Body",
  });
  assert(!crlfSubjectRes.success && Boolean(crlfSubjectRes.error?.includes("CRLF")), "Rejects CRLF injection in email subject");

  const crlfRecipientRes = await smtpMailer.sendMail({
    to: "client@example.com\r\nBcc: evil@phish.com",
    subject: "Subject",
    text: "Body",
  });
  assert(!crlfRecipientRes.success && Boolean(crlfRecipientRes.error?.includes("CRLF")), "Rejects CRLF injection in recipient email");

  const verifyConn = await smtpMailer.verifyConnection();
  assert(verifyConn === true, "verifyConnection succeeds in test sandbox mode");

  smtpMailer.clearSentEmails();
  assert(smtpMailer.getSentEmails().length === 0, "clearSentEmails empties sandbox buffer");

  // --------------------------------------------------------------------------
  // [2] Webhook Product Events Ingestion Route (/api/webhooks/product-events)
  // --------------------------------------------------------------------------
  console.log("\n[2] Testing Product Events Webhook (/api/webhooks/product-events)...");

  // Invalid body
  const emptyReq = new NextRequest("http://localhost:3000/api/webhooks/product-events", {
    method: "POST",
    body: "not-json",
  });
  const emptyRes = await webhookHandler(emptyReq);
  assert(emptyRes.status === 400, `Rejects non-JSON body with HTTP 400 (got ${emptyRes.status})`);

  // Missing eventName
  const missingNameReq = new NextRequest("http://localhost:3000/api/webhooks/product-events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userId: "u123" }),
  });
  const missingNameRes = await webhookHandler(missingNameReq);
  assert(missingNameRes.status === 400, `Rejects missing eventName with HTTP 400 (got ${missingNameRes.status})`);

  // Valid event ingestion
  const validEventPayload = {
    eventName: "wizard_completed",
    userId: "usr_lead_77",
    userEmail: "founder@startup.io",
    companyDomain: "startup.io",
    metadataJson: { totalSeconds: 45, templatesUsed: ["cyberpunk", "cinematic"] },
  };
  const validWebhookReq = new NextRequest("http://localhost:3000/api/webhooks/product-events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(validEventPayload),
  });
  const validWebhookRes = await webhookHandler(validWebhookReq);
  const webhookJson = await validWebhookRes.json();

  assert(validWebhookRes.status === 201, `Ingests valid event with HTTP 201 (got ${validWebhookRes.status})`);
  assert(webhookJson.success === true, "Response has success: true");
  assert(webhookJson.data.eventName === "wizard_completed", "Recorded event has correct eventName");
  assert(webhookJson.data.processedByAgent === false, "Recorded event is unprocessed by agent (processedByAgent: false)");

  // Verify event is in CommercialRepository queue
  const pendingEvents = await CommercialRepository.getUnprocessedEvents();
  assert(pendingEvents.some((e) => e.id === webhookJson.data.id), "Event is immediately queryable in unprocessed queue");

  // Verify companyDomain auto-derivation from corporate email
  const autoDomainReq = new NextRequest("http://localhost:3000/api/webhooks/product-events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      eventName: "SIGNUP",
      userId: "usr_corp_99",
      userEmail: "cto@acme-corporation.com",
    }),
  });
  const autoDomainRes = await webhookHandler(autoDomainReq);
  const autoDomainJson = await autoDomainRes.json();
  assert(autoDomainRes.status === 201, "Ingests event without explicit companyDomain");
  assert(autoDomainJson.data.companyDomain === "acme-corporation.com", "Auto-derives companyDomain from corporate email");

  // --------------------------------------------------------------------------
  // [3] Agent Sync Endpoint (/api/admin/agent-sync)
  // --------------------------------------------------------------------------
  console.log("\n[3] Testing Agent Sync Route (/api/admin/agent-sync)...");

  // 3.1 Authentication Rejections
  const noSecretReq = new NextRequest("http://localhost:3000/api/admin/agent-sync", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ machineName: "local-worker-1" }),
  });
  const noSecretRes = await agentSyncPostHandler(noSecretReq);
  assert(noSecretRes.status === 401, `Rejects request without x-agent-secret header with HTTP 401 (got ${noSecretRes.status})`);

  const wrongSecretReq = new NextRequest("http://localhost:3000/api/admin/agent-sync", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-agent-secret": "wrong_invalid_secret_key",
    },
    body: JSON.stringify({ machineName: "local-worker-1" }),
  });
  const wrongSecretRes = await agentSyncPostHandler(wrongSecretReq);
  assert(wrongSecretRes.status === 401, `Rejects request with invalid x-agent-secret with HTTP 401 (got ${wrongSecretRes.status})`);

  // 3.2 Authenticated GET Ping
  const getSyncReq = new NextRequest("http://localhost:3000/api/admin/agent-sync?machineName=worker-alpha", {
    method: "GET",
    headers: {
      "x-agent-secret": TEST_AGENT_SECRET,
    },
  });
  const getSyncRes = await agentSyncGetHandler(getSyncReq);
  const getSyncJson = await getSyncRes.json();
  assert(getSyncRes.status === 200, `Accepts authenticated GET sync with HTTP 200 (got ${getSyncRes.status})`);
  assert(getSyncJson.data.heartbeat.machineName === "worker-alpha", "Records heartbeat machine name on GET sync");
  assert(Array.isArray(getSyncJson.data.pendingEvents), "Returns pending events array on GET sync");
  assert(Array.isArray(getSyncJson.data.decisions), "Returns decisions array on GET sync");
  assert(Array.isArray(getSyncJson.data.adminDecisions), "Returns adminDecisions alias array on GET sync");

  // 3.3 Authenticated POST Sync (Heartbeat, Logs, Approvals, Mark Processed)
  const syncPayload = {
    machineName: "worker-prod-01",
    ipHash: "hash_node_01",
    monthlySpendUsd: 12.5,
    processedEventIds: [webhookJson.data.id],
    logs: [
      {
        interactionId: "act_001",
        agentName: "B2B Outreach Agent",
        thinkingLevel: "medium",
        eventTrigger: "wizard_completed",
        actionSummary: "Evaluated lead founder@startup.io and generated custom offer",
        tokensInput: 1500,
        tokensOutput: 400,
        status: "SUCCESS",
      },
    ],
    approvals: [
      {
        agentName: "B2B Outreach Agent",
        actionType: "EMAIL_DISPATCH",
        title: "Cold outreach email to Startup.io founder",
        description: "Personalized cold pitch based on cyberpunk style preference",
        payloadJson: {
          to: "founder@startup.io",
          subject: "Exclusive 3D Scroll Experience for startup.io",
          html: "<p>Hi Founder, we noticed you created a cyberpunk scroll experience.</p>",
          text: "Hi Founder, we noticed you created a cyberpunk scroll experience.",
        },
      },
    ],
  };

  const syncReq = new NextRequest("http://localhost:3000/api/admin/agent-sync", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-agent-secret": TEST_AGENT_SECRET,
    },
    body: JSON.stringify(syncPayload),
  });
  const syncRes = await agentSyncPostHandler(syncReq);
  const syncJson = await syncRes.json();

  assert(syncRes.status === 200, `Accepts authenticated full POST sync with HTTP 200 (got ${syncRes.status})`);
  assert(syncJson.data.heartbeat.machineName === "worker-prod-01", "Updates heartbeat machine name to worker-prod-01");
  assert(syncJson.data.processedCount === 1, "Marks 1 processed event successfully");
  assert(syncJson.data.recordedLogsCount === 1, "Records 1 agent log");
  assert(syncJson.data.recordedApprovalsCount === 1, "Records 1 agent approval");
  assert(Array.isArray(syncJson.data.decisions), "Returns administrator decisions array on POST sync");

  // Verify the event is no longer in pending events
  const remainingUnprocessed = await CommercialRepository.getUnprocessedEvents();
  assert(!remainingUnprocessed.some((e) => e.id === webhookJson.data.id), "Processed event is excluded from pending list");

  // Verify the created approval is in pending approvals
  const pendingApprovalsList = await CommercialRepository.getPendingApprovals();
  const createdApproval = pendingApprovalsList.find((a) => a.title.includes("Cold outreach"));
  assert(createdApproval !== undefined, "Agent approval successfully registered in pending status");
  assert(createdApproval?.actionType === "EMAIL_DISPATCH", "Agent approval has actionType EMAIL_DISPATCH");

  // 3.4 Local Decision Execution Sync
  const localApproval = await CommercialRepository.createApproval({
    agentName: "Local Execution Agent",
    actionType: "GITHUB_PR",
    title: "Open PR for automated release",
    description: "Automated PR",
    payloadJson: { branch: "release/v2" },
  });
  await CommercialRepository.updateApprovalStatus(localApproval.id, "APPROVED");

  const syncLocalReq = new NextRequest("http://localhost:3000/api/admin/agent-sync", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-agent-secret": TEST_AGENT_SECRET,
    },
    body: JSON.stringify({
      machineName: "worker-prod-01",
      executedApprovalIds: [localApproval.id],
    }),
  });
  const syncLocalRes = await agentSyncPostHandler(syncLocalReq);
  const syncLocalJson = await syncLocalRes.json();
  assert(syncLocalJson.data.executedCount === 1, "Agent successfully marks local executed approval");
  const verifiedApproval = await CommercialRepository.getApprovalById(localApproval.id);
  assert(verifiedApproval?.executedByLocalPc === true, "Approval record has executedByLocalPc set to true");

  // --------------------------------------------------------------------------
  // [4] Admin Approvals Route (/api/admin/approvals) & Mailer Trigger
  // --------------------------------------------------------------------------
  console.log("\n[4] Testing Admin Approvals Management (/api/admin/approvals)...");

  // 4.1 RBAC Rejections on GET
  const unauthApprovalsReq = new NextRequest("http://localhost:3000/api/admin/approvals", {
    method: "GET",
  });
  const unauthApprovalsRes = await approvalsGetHandler(unauthApprovalsReq);
  assert(unauthApprovalsRes.status === 401, `Anonymous request to approvals GET is rejected with HTTP 401 (got ${unauthApprovalsRes.status})`);

  const creatorApprovalsReq = new NextRequest("http://localhost:3000/api/admin/approvals", {
    method: "GET",
    headers: {
      authorization: `Bearer ${creatorToken}`,
    },
  });
  const creatorApprovalsRes = await approvalsGetHandler(creatorApprovalsReq);
  assert(creatorApprovalsRes.status === 403, `CREATOR request to approvals GET is rejected with HTTP 403 (got ${creatorApprovalsRes.status})`);

  // 4.2 Authenticated GET by ADMIN
  const adminApprovalsReq = new NextRequest("http://localhost:3000/api/admin/approvals", {
    method: "GET",
    headers: {
      authorization: `Bearer ${adminToken}`,
    },
  });
  const adminApprovalsRes = await approvalsGetHandler(adminApprovalsReq);
  const adminApprovalsJson = await adminApprovalsRes.json();
  assert(adminApprovalsRes.status === 200, `ADMIN request to approvals GET succeeds with HTTP 200 (got ${adminApprovalsRes.status})`);
  assert(Array.isArray(adminApprovalsJson.data) && adminApprovalsJson.data.length >= 1, "Returns pending approvals array to ADMIN");

  // 4.3 Validation Rejections on POST/PATCH
  const invalidStatusReq = new NextRequest("http://localhost:3000/api/admin/approvals", {
    method: "POST",
    headers: {
      authorization: `Bearer ${adminToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ id: createdApproval!.id, status: "MAYBE" }),
  });
  const invalidStatusRes = await approvalsPostHandler(invalidStatusReq);
  assert(invalidStatusRes.status === 400, `Rejects invalid approval status with HTTP 400 (got ${invalidStatusRes.status})`);

  const notFoundReq = new NextRequest("http://localhost:3000/api/admin/approvals", {
    method: "POST",
    headers: {
      authorization: `Bearer ${adminToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ id: "non_existent_approval_id_999", status: "APPROVED" }),
  });
  const notFoundRes = await approvalsPostHandler(notFoundReq);
  assert(notFoundRes.status === 404, `Returns HTTP 404 for non-existent approval ID (got ${notFoundRes.status})`);

  // 4.4 Status Update to REJECTED (No Email Triggered)
  const dummyApproval = await CommercialRepository.createApproval({
    agentName: "Test Agent",
    actionType: "EMAIL_DISPATCH",
    title: "Test Rejectable Action",
    description: "Will be rejected",
    payloadJson: { to: "reject@test.com", subject: "Reject me" },
  });

  const rejectReq = new NextRequest("http://localhost:3000/api/admin/approvals", {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${adminToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ id: dummyApproval.id, status: "REJECTED" }),
  });
  const rejectRes = await approvalsPatchHandler(rejectReq);
  const rejectJson = await rejectRes.json();
  assert(rejectRes.status === 200, `Rejection update succeeds with HTTP 200 (got ${rejectRes.status})`);
  assert(rejectJson.data.status === "REJECTED", "Approval status updated to REJECTED in database");
  assert(rejectJson.emailDispatched === false, "Email dispatch is NOT triggered on REJECTED status");

  // 4.5 Status Update to APPROVED with actionType === 'EMAIL_DISPATCH' (Triggers SmtpMailer!)
  smtpMailer.clearSentEmails();

  const approveReq = new NextRequest("http://localhost:3000/api/admin/approvals", {
    method: "POST",
    headers: {
      authorization: `Bearer ${adminToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ id: createdApproval!.id, status: "APPROVED" }),
  });
  const approveRes = await approvalsPostHandler(approveReq);
  const approveJson = await approveRes.json();

  assert(approveRes.status === 200, `Approval update succeeds with HTTP 200 (got ${approveRes.status})`);
  assert(approveJson.data.status === "APPROVED", "Approval status updated to APPROVED");
  assert(approveJson.emailDispatched === true, "Email dispatch flag set to true for EMAIL_DISPATCH");
  assert(approveJson.emailResult?.success === true, "Nodemailer dispatch returned success");

  // Verify the email was actually captured in the sandbox buffer
  const sentAfterApproval = smtpMailer.getLastSentEmail();
  assert(sentAfterApproval !== null, "SmtpMailer recorded sent email upon admin approval");
  assert(sentAfterApproval?.to === "founder@startup.io", "Email sent to correct recipient (founder@startup.io)");
  assert(Boolean(sentAfterApproval?.subject.includes("Exclusive 3D Scroll Experience")), "Email sent with correct subject");

  // 4.5.1 Double-approval prevention (ALREADY_DECIDED HTTP 409 Conflict)
  const doubleApproveReq = new NextRequest("http://localhost:3000/api/admin/approvals", {
    method: "POST",
    headers: {
      authorization: `Bearer ${adminToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ id: createdApproval!.id, status: "APPROVED" }),
  });
  const doubleApproveRes = await approvalsPostHandler(doubleApproveReq);
  const doubleApproveJson = await doubleApproveRes.json();
  assert(doubleApproveRes.status === 409, `Rejects double-approval with HTTP 409 Conflict (got ${doubleApproveRes.status})`);
  assert(doubleApproveJson.code === "ALREADY_DECIDED", "Double-approval returns ALREADY_DECIDED error code");

  // 4.5.2 Verify safe handling of stringified payloadJson in approvals
  const stringifiedApproval = await CommercialRepository.createApproval({
    agentName: "Sales Closer",
    actionType: "EMAIL_DISPATCH",
    title: "Serialized Payload Deal Offer",
    description: "Sending offer with stringified payload",
    payloadJson: JSON.stringify({
      to: "serialized.lead@corp.com",
      subject: "Special Offer via Serialized Payload",
      text: "Offer body text",
    }),
  });
  smtpMailer.clearSentEmails();

  const approveSerializedReq = new NextRequest("http://localhost:3000/api/admin/approvals", {
    method: "POST",
    headers: {
      authorization: `Bearer ${adminToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ id: stringifiedApproval.id, status: "APPROVED" }),
  });
  const approveSerializedRes = await approvalsPostHandler(approveSerializedReq);
  const approveSerializedJson = await approveSerializedRes.json();
  assert(approveSerializedRes.status === 200, "Approves record with stringified payloadJson");
  assert(approveSerializedJson.emailDispatched === true, "Email dispatch triggered for stringified payload");
  const sentSerializedEmail = smtpMailer.getLastSentEmail();
  assert(sentSerializedEmail?.to === "serialized.lead@corp.com", "Email sent to recipient parsed from stringified JSON");

  // 4.6 Non-EMAIL_DISPATCH action approved (e.g. SALES_PROPOSAL) -> No email sent
  const proposalApproval = await CommercialRepository.createApproval({
    agentName: "Sales Closer",
    actionType: "SALES_PROPOSAL",
    title: "Send custom quotation",
    description: "Quote for 10 custom scenes",
    payloadJson: { dealValue: 5000 },
  });
  smtpMailer.clearSentEmails();

  const approveProposalReq = new NextRequest("http://localhost:3000/api/admin/approvals", {
    method: "POST",
    headers: {
      authorization: `Bearer ${adminToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ id: proposalApproval.id, status: "APPROVED" }),
  });
  const approveProposalRes = await approvalsPostHandler(approveProposalReq);
  const approveProposalJson = await approveProposalRes.json();

  assert(approveProposalJson.data.status === "APPROVED", "Proposal approval updated to APPROVED");
  assert(approveProposalJson.emailDispatched === false, "Email dispatch NOT triggered for SALES_PROPOSAL");
  assert(smtpMailer.getSentEmails().length === 0, "No emails dispatched for non-email actions");

  // --------------------------------------------------------------------------
  // [5] Consolidated Commercial Dashboard Endpoint (/api/admin/commercial)
  // --------------------------------------------------------------------------
  console.log("\n[5] Testing Consolidated Commercial Dashboard API (/api/admin/commercial)...");

  // 5.1 RBAC Rejections
  const unauthCommercialReq = new NextRequest("http://localhost:3000/api/admin/commercial", {
    method: "GET",
  });
  const unauthCommercialRes = await commercialGetHandler(unauthCommercialReq);
  assert(unauthCommercialRes.status === 401, `Anonymous request to commercial API rejected with HTTP 401 (got ${unauthCommercialRes.status})`);

  const creatorCommercialReq = new NextRequest("http://localhost:3000/api/admin/commercial", {
    method: "GET",
    headers: {
      authorization: `Bearer ${creatorToken}`,
    },
  });
  const creatorCommercialRes = await commercialGetHandler(creatorCommercialReq);
  assert(creatorCommercialRes.status === 403, `CREATOR request to commercial API rejected with HTTP 403 (got ${creatorCommercialRes.status})`);

  // 5.2 Authenticated GET by ADMIN (via JWT Authorization header)
  // First seed a snapshot with known metrics
  await CommercialRepository.saveSnapshot({
    ttvMinutes: 18.5,
    freeToPaidRate: 14.2,
    winRate: 35.0,
    newMrrUsd: 1250.0,
    acvUsd: 2400.0,
    cacUsd: 85.0,
    ltvCacRatio: 4.8,
    fixedToolsCostUsd: 150.0,
  });

  const adminCommercialReq = new NextRequest("http://localhost:3000/api/admin/commercial", {
    method: "GET",
    headers: {
      authorization: `Bearer ${adminToken}`,
    },
  });
  const adminCommercialRes = await commercialGetHandler(adminCommercialReq);
  const commercialJson = await adminCommercialRes.json();

  assert(adminCommercialRes.status === 200, `ADMIN request to commercial API succeeds with HTTP 200 (got ${adminCommercialRes.status})`);
  assert(commercialJson.success === true, "Response has success: true");

  const metrics = commercialJson.data.metrics;
  assert(typeof metrics === "object" && metrics !== null, "Response contains metrics object");
  assert(metrics.ttvMinutes === 18.5, `Metrics contains ttvMinutes: 18.5 (got ${metrics.ttvMinutes})`);
  assert(metrics.freeToPaidRate === 14.2, `Metrics contains freeToPaidRate: 14.2 (got ${metrics.freeToPaidRate})`);
  assert(metrics.winRate === 35.0, `Metrics contains winRate: 35.0 (got ${metrics.winRate})`);
  assert(metrics.newMrrUsd === 1250.0, `Metrics contains newMrrUsd: $1250.00 (got ${metrics.newMrrUsd})`);
  assert(metrics.acvUsd === 2400.0, `Metrics contains acvUsd: $2400.00 (got ${metrics.acvUsd})`);
  assert(metrics.cacUsd === 85.0, `Metrics contains cacUsd: $85.00 (got ${metrics.cacUsd})`);
  assert(metrics.ltvCacRatio === 4.8, `Metrics contains ltvCacRatio: 4.8 (got ${metrics.ltvCacRatio})`);

  const heartbeat = commercialJson.data.heartbeat;
  assert(typeof heartbeat === "object" && heartbeat !== null, "Response contains heartbeat object");
  assert(heartbeat.isOnline === true, "Heartbeat isOnline is true (synced recently)");
  assert(heartbeat.machineName === "worker-prod-01", "Heartbeat reflects active machineName");

  const logs = commercialJson.data.logs;
  assert(Array.isArray(logs) && logs.length >= 1, "Response contains recent agent logs");
  assert(logs.some((l: any) => l.agentName === "B2B Outreach Agent"), "Logs contain B2B Outreach Agent activity");

  // 5.3 Strict Check: ZERO presence of the 8 prohibited metrics
  console.log("\n[5.3] Checking Strict Elimination of 8 Prohibited Metrics in Commercial API Payload...");
  const metricsKeys = Object.keys(metrics);
  for (const prohibited of PROHIBITED_METRICS_LIST) {
    const hasProhibited = metricsKeys.some((k) => k.toLowerCase() === prohibited.toLowerCase());
    assert(!hasProhibited, `Commercial dashboard payload strictly DOES NOT contain prohibited metric key '${prohibited}'`);
  }

  // --------------------------------------------------------------------------
  // [6] Edge Middleware Route Guard Enforcement (src/middleware.ts)
  // --------------------------------------------------------------------------
  console.log("\n[6] Testing Edge Middleware Route Guards...");

  // 6.1 /api/admin/commercial
  const mwAnonCommercial = new NextRequest("http://localhost:3000/api/admin/commercial", {
    method: "GET",
  });
  const mwRes1 = await middleware(mwAnonCommercial);
  assert(mwRes1.status === 401, `Middleware rejects unauthenticated access to /api/admin/commercial with HTTP 401 (got ${mwRes1.status})`);

  const mwCreatorCommercial = new NextRequest("http://localhost:3000/api/admin/commercial", {
    method: "GET",
    headers: {
      authorization: `Bearer ${creatorToken}`,
    },
  });
  const mwRes2 = await middleware(mwCreatorCommercial);
  assert(mwRes2.status === 403, `Middleware rejects CREATOR access to /api/admin/commercial with HTTP 403 (got ${mwRes2.status})`);

  const mwAdminCommercial = new NextRequest("http://localhost:3000/api/admin/commercial", {
    method: "GET",
    headers: {
      authorization: `Bearer ${adminToken}`,
    },
  });
  const mwRes3 = await middleware(mwAdminCommercial);
  assert(mwRes3.status === 200, `Middleware permits ADMIN access to /api/admin/commercial (status ${mwRes3.status})`);

  // 6.2 /api/admin/approvals
  const mwAnonApprovals = new NextRequest("http://localhost:3000/api/admin/approvals", {
    method: "GET",
  });
  const mwRes4 = await middleware(mwAnonApprovals);
  assert(mwRes4.status === 401, `Middleware rejects unauthenticated access to /api/admin/approvals with HTTP 401 (got ${mwRes4.status})`);

  // 6.3 Public API Exemptions (/api/webhooks and /api/admin/agent-sync)
  const mwWebhookReq = new NextRequest("http://localhost:3000/api/webhooks/product-events", {
    method: "POST",
  });
  const mwRes5 = await middleware(mwWebhookReq);
  assert(mwRes5.status === 200, "Middleware allows /api/webhooks without user session (public exemption)");

  const mwAgentSyncReq = new NextRequest("http://localhost:3000/api/admin/agent-sync", {
    method: "POST",
  });
  const mwRes6 = await middleware(mwAgentSyncReq);
  assert(mwRes6.status === 200, "Middleware allows /api/admin/agent-sync to pass to route for x-agent-secret validation");

  // 6.4 Embed CORS Preflight Support
  const mwEmbedOptionsReq = new NextRequest("http://localhost:3000/embed/scroll-world.js", {
    method: "OPTIONS",
  });
  const mwRes7 = await middleware(mwEmbedOptionsReq);
  assert(mwRes7.status === 204, `Middleware responds to embed OPTIONS with HTTP 204 (got ${mwRes7.status})`);
  assert(mwRes7.headers.get("Access-Control-Allow-Origin") === "*", "Middleware sets CORS Access-Control-Allow-Origin: *");

  // --------------------------------------------------------------------------
  // Summary
  // --------------------------------------------------------------------------
  console.log("\n==================================================================");
  console.log(`🎯 STEP 02 TEST SUITE SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runStep02TestSuite().catch((err) => {
  console.error("Fatal test execution error:", err);
  process.exit(1);
});
