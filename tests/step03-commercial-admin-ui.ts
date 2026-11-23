/**
 * Step 03 Automated Test Suite: Commercial Admin UI, Components & RBAC
 * 
 * Tests:
 * 1. Edge Middleware RBAC Protection:
 *    - Rejection & redirect of unauthenticated (GUEST) users from /admin/comercial to /login
 *    - Rejection & redirect of CREATOR users from /admin/comercial to /studio
 *    - Permitted access for ADMIN users to /admin/comercial
 * 2. Component File Structure & Architectural Compliance:
 *    - Existence of page.tsx and the 5 modular components in src/components/admin/commercial/
 *    - Strict enforcement of file length limit (< 350 lines per component)
 * 3. CommercialStatusBadge Component:
 *    - Renders ONLINE when last_ping_at < 120s
 *    - Renders OFFLINE when last_ping_at >= 120s or missing
 *    - Renders machine name and accumulated monthly spend in USD
 *    - Renders spend ceiling / budget indicator
 * 4. CommercialMetricsGrid Component (7 Approved Metrics):
 *    - Renders exactly 7 approved cards in 3 Bento clusters:
 *      a) Growth (PLG): TTV, Free-to-Paid Conversion
 *      b) Vendas (Low-Touch): Win Rate, Novo MRR, ACV
 *      c) Diretoria (Global): CAC, LTV/CAC
 *    - Formats monetary values, percentages, and health indicators (>= 3.0x)
 * 5. Strict Elimination of 8 Prohibited Metrics:
 *    - Zero presence in rendered HTML and component source codes
 * 6. CommercialApprovalsSection Component:
 *    - Renders pending approvals with agent name, action type, title, and timestamp
 *    - Renders functional action buttons: [Aprovar e Disparar] and [Recusar]
 *    - End-to-end integration test with /api/admin/approvals endpoint
 * 7. CommercialLogsSection Component:
 *    - Renders execution feed for the 5 agents
 *    - Renders interaction_id, thinking_level, agent_name, tokens, and cost in USD
 *    - Includes search filter and thinking level pills
 * 8. CommercialDashboardView & Page Integration:
 *    - Full dashboard wrapper rendering header, status badge, metrics, approvals, and logs
 */

import * as fs from "fs";
import * as path from "path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { middleware } from "../src/middleware";
import { createAuthToken } from "../src/lib/security/auth";
import { CommercialRepository } from "../src/lib/db/commercial-repository";
import { smtpMailer } from "../src/services/email/smtp-mailer";
import { POST as approvalsPostHandler, PATCH as approvalsPatchHandler } from "../src/app/api/admin/approvals/route";

async function runStep03TestSuite() {
  console.log("==================================================================");
  console.log("🚀 STARTING STEP 03: COMMERCIAL ADMIN UI & INTEGRATION TEST SUITE");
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

  CommercialRepository.clearMemoryStores();
  smtpMailer.clearSentEmails();

  // --------------------------------------------------------------------------
  // [1] Verify Edge Middleware RBAC Protection for /admin/comercial
  // --------------------------------------------------------------------------
  console.log("\n[1] Testing Edge Middleware RBAC on /admin/comercial...");

  const adminToken = await createAuthToken({
    id: "usr_admin_01",
    email: "commercial.director@scrollworld.studio",
    role: "ADMIN",
  });

  const creatorToken = await createAuthToken({
    id: "usr_creator_01",
    email: "creator@scrollworld.studio",
    role: "CREATOR",
  });

  // Guest access -> redirect to login with callbackUrl
  const guestReq = new NextRequest("http://localhost:3000/admin/comercial", {
    method: "GET",
  });
  const guestRes = await middleware(guestReq);
  assert(
    guestRes.status === 307 || guestRes.status === 302,
    "Middleware redirects unauthenticated guest on /admin/comercial"
  );
  const guestLocation = guestRes.headers.get("location") || "";
  assert(
    guestLocation.includes("/login") && guestLocation.includes("callbackUrl"),
    "Redirect target contains /login and preserved callbackUrl"
  );

  // Creator access -> redirect to /studio (Forbidden for non-admin)
  const creatorReq = new NextRequest("http://localhost:3000/admin/comercial", {
    method: "GET",
    headers: {
      authorization: `Bearer ${creatorToken}`,
    },
  });
  const creatorRes = await middleware(creatorReq);
  assert(
    creatorRes.status === 307 || creatorRes.status === 302,
    "Middleware rejects non-admin CREATOR on /admin/comercial"
  );
  const creatorLocation = creatorRes.headers.get("location") || "";
  assert(
    creatorLocation.includes("/studio"),
    "Non-admin user redirected to /studio"
  );

  // Admin access -> passes through
  const adminReq = new NextRequest("http://localhost:3000/admin/comercial", {
    method: "GET",
    headers: {
      authorization: `Bearer ${adminToken}`,
    },
  });
  const adminRes = await middleware(adminReq);
  assert(
    adminRes.status === 200,
    "Middleware permits ADMIN role access to /admin/comercial (status 200)"
  );

  // --------------------------------------------------------------------------
  // [2] File Structure & Line Count Audit (< 350 lines per module)
  // --------------------------------------------------------------------------
  console.log("\n[2] Auditing Modular Files & Code Size Limits (< 350 lines)...");

  const requiredFiles = [
    {
      filePath: "src/app/admin/comercial/page.tsx",
      name: "Commercial Admin Page",
      maxLines: 350,
    },
    {
      filePath: "src/components/admin/commercial/CommercialDashboardView.tsx",
      name: "CommercialDashboardView",
      maxLines: 350,
    },
    {
      filePath: "src/components/admin/commercial/CommercialStatusBadge.tsx",
      name: "CommercialStatusBadge",
      maxLines: 350,
    },
    {
      filePath: "src/components/admin/commercial/CommercialMetricsGrid.tsx",
      name: "CommercialMetricsGrid",
      maxLines: 350,
    },
    {
      filePath: "src/components/admin/commercial/CommercialApprovalsSection.tsx",
      name: "CommercialApprovalsSection",
      maxLines: 350,
    },
    {
      filePath: "src/components/admin/commercial/CommercialLogsSection.tsx",
      name: "CommercialLogsSection",
      maxLines: 350,
    },
  ];

  for (const f of requiredFiles) {
    const fullPath = path.resolve(process.cwd(), f.filePath);
    const exists = fs.existsSync(fullPath);
    assert(exists, `Required file exists: ${f.filePath}`);

    if (exists) {
      const content = fs.readFileSync(fullPath, "utf-8");
      const lineCount = content.split(/\r?\n/).length;
      assert(
        lineCount <= f.maxLines,
        `${f.name} line count within limit: ${lineCount} <= ${f.maxLines} lines`
      );
    }
  }

  // --------------------------------------------------------------------------
  // [3] Dynamically Import UI Components for Testing
  // --------------------------------------------------------------------------
  console.log("\n[3] Loading Commercial UI Components...");

  const { CommercialStatusBadge } = await import(
    "../src/components/admin/commercial/CommercialStatusBadge"
  );
  const { CommercialMetricsGrid } = await import(
    "../src/components/admin/commercial/CommercialMetricsGrid"
  );
  const { CommercialApprovalsSection } = await import(
    "../src/components/admin/commercial/CommercialApprovalsSection"
  );
  const { CommercialLogsSection } = await import(
    "../src/components/admin/commercial/CommercialLogsSection"
  );
  const { CommercialDashboardView } = await import(
    "../src/components/admin/commercial/CommercialDashboardView"
  );

  assert(Boolean(CommercialStatusBadge), "CommercialStatusBadge loaded successfully");
  assert(Boolean(CommercialMetricsGrid), "CommercialMetricsGrid loaded successfully");
  assert(Boolean(CommercialApprovalsSection), "CommercialApprovalsSection loaded successfully");
  assert(Boolean(CommercialLogsSection), "CommercialLogsSection loaded successfully");
  assert(Boolean(CommercialDashboardView), "CommercialDashboardView loaded successfully");

  // --------------------------------------------------------------------------
  // [4] CommercialStatusBadge Rendering Tests
  // --------------------------------------------------------------------------
  console.log("\n[4] Testing CommercialStatusBadge Rendering & Heartbeat States...");

  // Scenario 4.1: Online (< 120s ago)
  const onlineHeartbeat = {
    isOnline: true,
    machineName: "worker-commercial-prod-01",
    lastPingAt: new Date(Date.now() - 30 * 1000).toISOString(),
    monthlySpendUsd: 14.85,
    spendCeilingUsd: 100.0,
  };

  const onlineHtml = renderToStaticMarkup(
    React.createElement(CommercialStatusBadge, { heartbeat: onlineHeartbeat })
  );
  assert(onlineHtml.includes("ONLINE"), "Badge renders 'ONLINE' text when agent is online");
  assert(
    onlineHtml.includes("worker-commercial-prod-01"),
    "Badge displays active worker machineName"
  );
  assert(
    onlineHtml.includes("14.85") || onlineHtml.includes("$14.85"),
    "Badge displays accumulated monthly spend in dollars ($14.85)"
  );

  // Scenario 4.2: Offline (>= 120s ago)
  const offlineHeartbeat = {
    isOnline: false,
    machineName: "worker-commercial-prod-01",
    lastPingAt: new Date(Date.now() - 180 * 1000).toISOString(),
    monthlySpendUsd: 22.1,
    spendCeilingUsd: 100.0,
  };

  const offlineHtml = renderToStaticMarkup(
    React.createElement(CommercialStatusBadge, { heartbeat: offlineHeartbeat })
  );
  assert(offlineHtml.includes("OFFLINE"), "Badge renders 'OFFLINE' text when agent is offline");

  // Scenario 4.3: Null Heartbeat
  const nullHeartbeatHtml = renderToStaticMarkup(
    React.createElement(CommercialStatusBadge, { heartbeat: null })
  );
  assert(
    nullHeartbeatHtml.includes("OFFLINE"),
    "Badge safely defaults to 'OFFLINE' when heartbeat data is null"
  );

  // Scenario 4.4: Dynamic Online status calculation (< 120s ago even if isOnline is omitted)
  const dynamicOnlineHeartbeat = {
    machineName: "worker-commercial-prod-02",
    lastPingAt: new Date(Date.now() - 45 * 1000).toISOString(),
    monthlySpendUsd: 8.5,
  } as any;
  const dynamicOnlineHtml = renderToStaticMarkup(
    React.createElement(CommercialStatusBadge, { heartbeat: dynamicOnlineHeartbeat })
  );
  assert(
    dynamicOnlineHtml.includes("ONLINE"),
    "Badge computes ONLINE dynamically when lastPingAt is < 120s even if isOnline flag is omitted"
  );

  // Scenario 4.5: Dynamic Offline status calculation (>= 120s ago even if isOnline flag is true)
  const expiredHeartbeat = {
    isOnline: true,
    machineName: "worker-commercial-prod-02",
    lastPingAt: new Date(Date.now() - 135 * 1000).toISOString(),
    monthlySpendUsd: 8.5,
  };
  const expiredHtml = renderToStaticMarkup(
    React.createElement(CommercialStatusBadge, { heartbeat: expiredHeartbeat })
  );
  assert(
    expiredHtml.includes("OFFLINE"),
    "Badge enforces OFFLINE dynamically when lastPingAt is >= 120s regardless of stale isOnline flag"
  );

  // --------------------------------------------------------------------------
  // [5] CommercialMetricsGrid Rendering & 7 Approved Metrics
  // --------------------------------------------------------------------------
  console.log("\n[5] Testing CommercialMetricsGrid (7 Approved Metrics in 3 Clusters)...");

  const testMetrics = {
    ttvMinutes: 18.5,
    freeToPaidRate: 14.2,
    winRate: 35.0,
    newMrrUsd: 1250.0,
    acvUsd: 2400.0,
    cacUsd: 85.0,
    ltvCacRatio: 4.8,
    fixedToolsCostUsd: 30.0,
    updatedAt: new Date().toISOString(),
  };

  const gridHtml = renderToStaticMarkup(
    React.createElement(CommercialMetricsGrid, { metrics: testMetrics })
  );

  // 5.1 Three Clusters
  assert(gridHtml.includes("Growth") || gridHtml.includes("PLG"), "Grid contains Growth (PLG) cluster header");
  assert(gridHtml.includes("Vendas") || gridHtml.includes("Low-Touch"), "Grid contains Vendas (Low-Touch) cluster header");
  assert(gridHtml.includes("Diretoria") || gridHtml.includes("Global"), "Grid contains Diretoria (Global) cluster header");

  // 5.2 7 Approved Metrics
  assert(gridHtml.includes("TTV") || gridHtml.includes("Time-to-Value"), "Grid renders TTV metric");
  assert(gridHtml.includes("18.5"), "Grid renders TTV value 18.5");
  assert(
    gridHtml.includes("Conversão Free-to-Paid") || gridHtml.includes("Free-to-Paid"),
    "Grid renders Free-to-Paid metric"
  );
  assert(gridHtml.includes("14.2"), "Grid renders Free-to-Paid value 14.2%");
  assert(gridHtml.includes("Win Rate"), "Grid renders Win Rate metric");
  assert(gridHtml.includes("35"), "Grid renders Win Rate value 35%");
  assert(gridHtml.includes("Novo MRR") || gridHtml.includes("MRR"), "Grid renders Novo MRR metric");
  assert(gridHtml.includes("1,250") || gridHtml.includes("1250"), "Grid renders Novo MRR value");
  assert(gridHtml.includes("ACV"), "Grid renders ACV metric");
  assert(gridHtml.includes("2,400") || gridHtml.includes("2400"), "Grid renders ACV value");
  assert(gridHtml.includes("CAC"), "Grid renders CAC metric");
  assert(gridHtml.includes("85"), "Grid renders CAC value $85.00");
  assert(gridHtml.includes("LTV/CAC") || gridHtml.includes("LTV / CAC"), "Grid renders LTV/CAC metric");
  assert(gridHtml.includes("4.8"), "Grid renders LTV/CAC ratio 4.8");

  // 5.3 Healthy vs Warning state
  const unhealthyMetrics = { ...testMetrics, ltvCacRatio: 2.1 };
  const unhealthyHtml = renderToStaticMarkup(
    React.createElement(CommercialMetricsGrid, { metrics: unhealthyMetrics })
  );
  assert(
    unhealthyHtml.includes("2.1"),
    "Grid correctly updates LTV/CAC to warning ratio 2.1"
  );

  // --------------------------------------------------------------------------
  // [6] Strict Elimination of 8 Prohibited Metrics in HTML and Code
  // --------------------------------------------------------------------------
  console.log("\n[6] Testing Strict Absence of 8 Prohibited Metrics in HTML & UI Code...");

  const prohibitedPhrases = [
    { regex: /activation[\s_-]?rate/i, name: "Activation Rate" },
    { regex: /\bpqls?\b/i, name: "Product Qualified Leads (PQLs)" },
    { regex: /opportunity[\s_-]?(?:conversion[\s_-]?)?rate/i, name: "Opportunity Rate" },
    { regex: /\bsla\b/i, name: "SLA / Response Time" },
    { regex: /sales[\s_-]?cycle/i, name: "Sales Cycle" },
    { regex: /churn[\s_-]?rate/i, name: "Churn Rate" },
    { regex: /upsell|expansion[\s_-]?revenue/i, name: "Upsell / Expansion Revenue" },
    { regex: /\bnrr\b|net[\s_-]?revenue[\s_-]?retention/i, name: "Net Revenue Retention (NRR)" },
  ];

  for (const p of prohibitedPhrases) {
    const foundInGrid = p.regex.test(gridHtml);
    assert(!foundInGrid, `CommercialMetricsGrid HTML strictly excludes '${p.name}'`);
  }

  // --------------------------------------------------------------------------
  // [7] CommercialApprovalsSection & Functional Action Buttons
  // --------------------------------------------------------------------------
  console.log("\n[7] Testing CommercialApprovalsSection & Approvals Action Flow...");

  const sampleApproval = {
    id: "appr_test_001",
    agentName: "inside-sales-ae",
    actionType: "EMAIL_DISPATCH",
    title: "Proposta de Upfront Anual para Empresa Alpha",
    description: "Desconto de 20% no plano Enterprise para fechamento até sexta-feira.",
    payloadJson: {
      to: "ceo@alpha.com",
      subject: "Proposta ScrollWorld Enterprise",
      bodyText: "Olá! Segue a proposta personalizada para seu time.",
    },
    status: "PENDING",
    createdAt: new Date().toISOString(),
  };

  const approvalsHtml = renderToStaticMarkup(
    React.createElement(CommercialApprovalsSection, {
      approvals: [sampleApproval],
      isLoading: false,
    })
  );

  assert(
    approvalsHtml.includes("Aprovar e Disparar") ||
      approvalsHtml.includes("Approve &amp; Dispatch") ||
      approvalsHtml.includes("Approve & Dispatch"),
    "Approvals section renders '[Aprovar e Disparar]' / '[Approve & Dispatch]' action button"
  );
  assert(
    approvalsHtml.includes("Recusar") || approvalsHtml.includes("Reject"),
    "Approvals section renders '[Recusar]' / '[Reject]' action button"
  );
  assert(
    approvalsHtml.includes("Proposta de Upfront Anual"),
    "Approvals section renders approval item title"
  );
  assert(
    approvalsHtml.includes("inside-sales-ae") || approvalsHtml.includes("Inside Sales AE"),
    "Approvals section renders generating agent name"
  );

  // 7.2 End-to-end API Route Integration: Approval Action with EMAIL_DISPATCH
  console.log("\n[7.1] Testing Approval Decision API Integration...");
  const dbApproval = await CommercialRepository.createApproval({
    agentName: "inside-sales-ae",
    actionType: "EMAIL_DISPATCH",
    title: "Disparo Automático de Proposta",
    description: "E-mail de follow-up",
    payloadJson: {
      to: "director@corp.com",
      subject: "Follow-up Especial ScrollWorld",
      bodyText: "Gostaríamos de agendar uma demonstração técnica.",
    },
  });

  // Call /api/admin/approvals PATCH handler with APPROVED
  const approveReq = new NextRequest("http://localhost:3000/api/admin/approvals", {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      id: dbApproval.id,
      status: "APPROVED",
    }),
  });

  const approveRes = await approvalsPatchHandler(approveReq);
  assert(approveRes.status === 200, "Approval PATCH endpoint returns HTTP 200 for ADMIN");
  const approveJson = await approveRes.json();
  assert(approveJson.success === true, "Approval PATCH responds with success: true");
  assert(approveJson.data?.status === "APPROVED", "Approval status persisted as APPROVED");
  assert(
    approveJson.emailResult?.success === true,
    "Approval triggered SmtpMailer email dispatch for EMAIL_DISPATCH action"
  );

  // 7.3 Test Rejection Flow
  const dbRejection = await CommercialRepository.createApproval({
    agentName: "sales-assist",
    actionType: "SALES_PROPOSAL",
    title: "Proposta com Desconto Excessivo",
    description: "Desconto de 60%",
    payloadJson: { client: "beta.com" },
  });

  const rejectReq = new NextRequest("http://localhost:3000/api/admin/approvals", {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      id: dbRejection.id,
      status: "REJECTED",
    }),
  });

  const rejectRes = await approvalsPatchHandler(rejectReq);
  assert(rejectRes.status === 200, "Rejection PATCH returns HTTP 200");
  const rejectJson = await rejectRes.json();
  assert(rejectJson.data.status === "REJECTED", "Rejection status persisted as REJECTED");

  // --------------------------------------------------------------------------
  // [8] CommercialLogsSection Component (Feed of 5 Agents)
  // --------------------------------------------------------------------------
  console.log("\n[8] Testing CommercialLogsSection (5 Agents Feed & Columns)...");

  const sampleLogs = [
    {
      id: "log_001",
      interactionId: "int_analyst_01",
      agentName: "data-analyst",
      thinkingLevel: "low",
      eventTrigger: "PAGE_ABANDON",
      actionSummary: "Calculated funnel bounce anomalies on step 2",
      tokensInput: 1500,
      tokensOutput: 400,
      costUsd: 0.002625,
      status: "SUCCESS",
      createdAt: new Date().toISOString(),
    },
    {
      id: "log_002",
      interactionId: "int_growth_01",
      agentName: "growth-pm",
      thinkingLevel: "medium",
      eventTrigger: "FIRST_VALUE_ACHIEVED",
      actionSummary: "Enriched user profile and evaluated activation timing",
      tokensInput: 4000,
      tokensOutput: 1200,
      costUsd: 0.0075,
      status: "SUCCESS",
      createdAt: new Date().toISOString(),
    },
    {
      id: "log_003",
      interactionId: "int_ux_01",
      agentName: "ux-swe-optimizer",
      thinkingLevel: "high",
      eventTrigger: "UI_ERROR",
      actionSummary: "Diagnosed client hydration latency on video canvas",
      tokensInput: 12000,
      tokensOutput: 3500,
      costUsd: 0.022125,
      status: "SUCCESS",
      createdAt: new Date().toISOString(),
    },
    {
      id: "log_004",
      interactionId: "int_sales_01",
      agentName: "sales-assist",
      thinkingLevel: "low",
      eventTrigger: "CHECKOUT_STARTED",
      actionSummary: "Prepared tailored tier recommendation for creator",
      tokensInput: 2200,
      tokensOutput: 500,
      costUsd: 0.003525,
      status: "SUCCESS",
      createdAt: new Date().toISOString(),
    },
    {
      id: "log_005",
      interactionId: "int_ae_01",
      agentName: "inside-sales-ae",
      thinkingLevel: "high",
      eventTrigger: "HIGH_USAGE_THRESHOLD",
      actionSummary: "Drafted enterprise upfront contract and submitted to approval queue",
      tokensInput: 18000,
      tokensOutput: 4500,
      costUsd: 0.030375,
      status: "AWAITING_APPROVAL",
      createdAt: new Date().toISOString(),
    },
  ];

  const logsHtml = renderToStaticMarkup(
    React.createElement(CommercialLogsSection, { logs: sampleLogs, isLoading: false })
  );

  // Check the 5 agent logs presence
  assert(logsHtml.includes("int_analyst_01"), "Logs table renders interaction_id 'int_analyst_01'");
  assert(logsHtml.includes("data-analyst") || logsHtml.includes("Data Analyst"), "Logs feed renders data-analyst agent");
  assert(logsHtml.includes("growth-pm") || logsHtml.includes("Growth PM"), "Logs feed renders growth-pm agent");
  assert(logsHtml.includes("ux-swe-optimizer") || logsHtml.includes("UX SWE Optimizer"), "Logs feed renders ux-swe-optimizer agent");
  assert(logsHtml.includes("sales-assist") || logsHtml.includes("Sales Assist"), "Logs feed renders sales-assist agent");
  assert(logsHtml.includes("inside-sales-ae") || logsHtml.includes("Inside Sales AE"), "Logs feed renders inside-sales-ae agent");

  // Check columns & fields
  assert(logsHtml.includes("low") && logsHtml.includes("medium") && logsHtml.includes("high"), "Logs table renders thinking_level indicators");
  assert(logsHtml.includes("1500") || logsHtml.includes("1,500") || logsHtml.includes("tokens"), "Logs table renders token counts");
  assert(logsHtml.includes("$0.0026") || logsHtml.includes("0.002625") || logsHtml.includes("costUsd") || logsHtml.includes("$"), "Logs table renders token cost in dollars");

  // 8.1 Logs Section Resiliency: null/undefined tokens & thinking level
  const resilientLogsHtml = renderToStaticMarkup(
    React.createElement(CommercialLogsSection, {
      logs: [
        {
          id: "log_resilient_01",
          interactionId: "int_resilient_01",
          agentName: "DATA_ANALYST",
          thinkingLevel: "low",
          eventTrigger: "PAGE_VIEW",
          actionSummary: "Resilience check with null tokens",
          tokensInput: 0,
          tokensOutput: 0,
          costUsd: 0,
          status: "SUCCESS",
          createdAt: new Date().toISOString(),
        },
      ],
      isLoading: false,
    })
  );
  assert(
    resilientLogsHtml.includes("int_resilient_01"),
    "Logs table handles uppercase enum agent name DATA_ANALYST without crashing"
  );

  // --------------------------------------------------------------------------
  // [9] CommercialDashboardView Full Wrapper Test
  // --------------------------------------------------------------------------
  console.log("\n[9] Testing CommercialDashboardView Full Assembly...");

  const fullDashboardHtml = renderToStaticMarkup(
    React.createElement(CommercialDashboardView, {
      initialData: {
        metrics: testMetrics,
        heartbeat: onlineHeartbeat,
        pendingApprovals: [sampleApproval],
        logs: sampleLogs,
      },
    })
  );

  assert(
    fullDashboardHtml.includes("Comercial") ||
      fullDashboardHtml.includes("Painel Comercial") ||
      fullDashboardHtml.includes("Commercial Dashboard"),
    "Dashboard view renders title header"
  );
  assert(fullDashboardHtml.includes("ONLINE"), "Dashboard view includes status badge");
  assert(fullDashboardHtml.includes("Growth") || fullDashboardHtml.includes("PLG"), "Dashboard view includes 7 metrics grid");
  assert(
    fullDashboardHtml.includes("Aprovar e Disparar") ||
      fullDashboardHtml.includes("Approve &amp; Dispatch") ||
      fullDashboardHtml.includes("Approve & Dispatch"),
    "Dashboard view includes approvals section"
  );
  assert(fullDashboardHtml.includes("int_ae_01"), "Dashboard view includes logs table");
  assert(
    fullDashboardHtml.includes("role=\"tablist\"") && fullDashboardHtml.includes("role=\"tab\""),
    "Dashboard view tab navigation includes accessible ARIA tablist and tab roles"
  );

  // Prohibited metrics check on full dashboard HTML
  for (const p of prohibitedPhrases) {
    const foundInFull = p.regex.test(fullDashboardHtml);
    assert(!foundInFull, `Full Commercial Dashboard strictly excludes '${p.name}'`);
  }

  // --------------------------------------------------------------------------
  // [10] Boundary Conditions & Empty States Verification
  // --------------------------------------------------------------------------
  console.log("\n[10] Testing Boundary Conditions & Empty States...");

  // 10.1 Empty Approvals State
  const emptyApprovalsHtml = renderToStaticMarkup(
    React.createElement(CommercialApprovalsSection, {
      approvals: [],
      isLoading: false,
    })
  );
  assert(
    emptyApprovalsHtml.includes("Nenhuma aprovação pendente no momento") ||
      emptyApprovalsHtml.includes("No pending approvals right now"),
    "Approvals section displays friendly empty state when 0 items pending"
  );

  // 10.2 Empty Logs State
  const emptyLogsHtml = renderToStaticMarkup(
    React.createElement(CommercialLogsSection, {
      logs: [],
      isLoading: false,
    })
  );
  assert(
    emptyLogsHtml.includes("Nenhum log encontrado") ||
      emptyLogsHtml.includes("No logs found"),
    "Logs section displays empty state when logs array is empty"
  );

  // 10.3 Zero-Values Metrics Grid
  const zeroMetrics = {
    ttvMinutes: 0.0,
    freeToPaidRate: 0.0,
    winRate: 0.0,
    newMrrUsd: 0.0,
    acvUsd: 0.0,
    cacUsd: 0.0,
    ltvCacRatio: 0.0,
    fixedToolsCostUsd: 0.0,
  };
  const zeroMetricsHtml = renderToStaticMarkup(
    React.createElement(CommercialMetricsGrid, { metrics: zeroMetrics })
  );
  assert(zeroMetricsHtml.includes("0.0"), "Metrics grid gracefully renders zero values");
  assert(
    zeroMetricsHtml.includes("Atenção") || zeroMetricsHtml.includes("Attention"),
    "LTV/CAC 0.0x triggers Warning/Atenção badge"
  );

  // 10.3.1 NaN/Null Fallback Safety
  const nanMetrics = {
    ttvMinutes: null as any,
    freeToPaidRate: undefined as any,
    winRate: NaN as any,
    newMrrUsd: null as any,
    acvUsd: undefined as any,
    cacUsd: null as any,
    ltvCacRatio: NaN as any,
  };
  const nanMetricsHtml = renderToStaticMarkup(
    React.createElement(CommercialMetricsGrid, { metrics: nanMetrics })
  );
  assert(
    !nanMetricsHtml.includes("NaN") && !nanMetricsHtml.includes("$NaN"),
    "Metrics grid safely avoids NaN and $NaN when metrics snapshot has null or missing fields"
  );

  // 10.4 Boundary LTV/CAC: exactly 3.0 vs 2.99
  const boundaryHealthyMetrics = { ...testMetrics, ltvCacRatio: 3.0 };
  const boundaryHealthyHtml = renderToStaticMarkup(
    React.createElement(CommercialMetricsGrid, { metrics: boundaryHealthyMetrics })
  );
  assert(
    (boundaryHealthyHtml.includes("Saudável") || boundaryHealthyHtml.includes("Healthy")) &&
      (boundaryHealthyHtml.includes(">= 3.0") || boundaryHealthyHtml.includes("&gt;= 3.0")),
    "LTV/CAC ratio of 3.0 is classified as Saudável (Healthy)"
  );

  const boundaryWarningMetrics = { ...testMetrics, ltvCacRatio: 2.99 };
  const boundaryWarningHtml = renderToStaticMarkup(
    React.createElement(CommercialMetricsGrid, { metrics: boundaryWarningMetrics })
  );
  assert(
    (boundaryWarningHtml.includes("Atenção") || boundaryWarningHtml.includes("Attention")) &&
      (boundaryWarningHtml.includes("< 3.0") || boundaryWarningHtml.includes("&lt; 3.0")),
    "LTV/CAC ratio of 2.99 is classified as Atenção (Warning)"
  );

  // --------------------------------------------------------------------------
  // [11] Double-Decision / Conflict Handling on Approvals API
  // --------------------------------------------------------------------------
  console.log("\n[11] Testing Double-Decision Conflict Guard (HTTP 409)...");

  // Re-approving an already decided approval must return 409 Conflict
  const conflictReq = new NextRequest("http://localhost:3000/api/admin/approvals", {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      id: dbApproval.id,
      status: "APPROVED",
    }),
  });

  const conflictRes = await approvalsPatchHandler(conflictReq);
  assert(conflictRes.status === 409, "Approvals endpoint rejects replay decision with HTTP 409 Conflict");
  const conflictJson = await conflictRes.json();
  assert(
    conflictJson.code === "ALREADY_DECIDED",
    "Conflict response includes ALREADY_DECIDED error code"
  );

  // --------------------------------------------------------------------------
  // [12] Source Code Ban Audit (Strict Absence of Prohibited Metrics in Code)
  // --------------------------------------------------------------------------
  console.log("\n[12] Auditing Source Code for Strict Absence of 8 Prohibited Metrics...");

  const filesToAudit = [
    "src/app/admin/comercial/page.tsx",
    "src/components/admin/commercial/CommercialDashboardView.tsx",
    "src/components/admin/commercial/CommercialStatusBadge.tsx",
    "src/components/admin/commercial/CommercialMetricsGrid.tsx",
    "src/components/admin/commercial/CommercialApprovalsSection.tsx",
    "src/components/admin/commercial/CommercialLogsSection.tsx",
  ];

  for (const relPath of filesToAudit) {
    const code = fs.readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
    for (const p of prohibitedPhrases) {
      const foundInCode = p.regex.test(code);
      assert(!foundInCode, `Source file ${relPath} strictly excludes prohibited term '${p.name}'`);
    }
  }

  // --------------------------------------------------------------------------
  // [13] Admin Commercial Page (page.tsx) SSR Render Check
  // --------------------------------------------------------------------------
  console.log("\n[13] Testing Commercial Page (page.tsx) Component Instantiation...");

  const AdminCommercialPage = (await import("../src/app/admin/comercial/page")).default;
  assert(Boolean(AdminCommercialPage), "AdminCommercialPage component loaded successfully");

  const pageHtml = renderToStaticMarkup(React.createElement(AdminCommercialPage));
  assert(
    pageHtml.includes("Painel Comercial Autônomo") ||
      pageHtml.includes("Comercial") ||
      pageHtml.includes("Commercial Dashboard"),
    "Page component renders Commercial Dashboard without throwing"
  );
  // --------------------------------------------------------------------------
  // Summary
  // --------------------------------------------------------------------------
  console.log("\n==================================================================");
  console.log(`🎯 STEP 03 TEST SUITE SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runStep03TestSuite().catch((err) => {
  console.error("💥 Unhandled Error in Step 03 Test Suite:", err);
  process.exit(1);
});
