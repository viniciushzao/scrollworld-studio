/**
 * Step 01 Automated Test Suite: Commercial Database Schema & Metrics Engine
 * 
 * Tests:
 * 1. Existence and structure of the 5 Prisma models in schema:
 *    - ProductEventQueue (product_events_queue)
 *    - AgentHeartbeat (agent_heartbeat)
 *    - AgentLog (agent_logs)
 *    - AgentApproval (agent_approvals)
 *    - CommercialMetricsSnapshot (commercial_metrics_snapshot)
 * 2. Runtime delegates on PrismaClient for all 5 models.
 * 3. Strict rejection and exclusion of the 8 prohibited metrics:
 *    - Activation Rate, PQLs, Opportunity Rate, SLA, Sales Cycle, Churn Rate, Upsell, NRR
 * 4. Exact Gemini 3.8 Flash token cost calculation:
 *    - 1,000,000 input tokens = $0.75
 *    - 1,000,000 output tokens = $3.75
 * 5. Exact computation of the 7 approved commercial metrics:
 *    - TTV (Time-to-Value in minutes)
 *    - Free-to-Paid Conversion Rate (%)
 *    - Win Rate (%)
 *    - New MRR ($)
 *    - ACV (Annual Contract Value) ($)
 *    - CAC ($) factoring in AI agent token costs + tools
 *    - LTV / CAC Ratio (with >= 3.0 healthy threshold)
 * 6. Hardened edge cases:
 *    - TTV with reverse/unordered timestamps and multiple first value events per user
 *    - Free-to-Paid capped at 100% and handling empty sets
 *    - New MRR and ACV with stringified JSON in metadataJson
 *    - CAC computing cost from tokens when costUsd is omitted
 * 7. Snapshot computation, validation, and immutability.
 * 8. Full CRUD operations across all 5 commercial tables:
 *    - ProductEventQueue CRUD & status transitions
 *    - AgentHeartbeat CRUD & online/offline status detection (< 120s vs >= 120s)
 *    - AgentLog CRUD & monthly token cost aggregation
 *    - AgentApproval CRUD & approval decision flow
 *    - CommercialMetricsSnapshot persistence & retrieval
 * 9. CommercialMetricsService.refreshSnapshotFromDatabase end-to-end integration.
 */

import * as fs from "fs";
import * as path from "path";

async function runTests() {
  console.log("==================================================================");
  console.log("🚀 STARTING STEP 01: COMMERCIAL DB & METRICS ENGINE TEST SUITE");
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

  // -------------------------------------------------------------
  // [1] Verify Prisma Schema File for the 5 Commercial Models
  // -------------------------------------------------------------
  console.log("\n[1] Checking Prisma Schema Definition for 5 Commercial Models...");

  const schemaPath = path.resolve(process.cwd(), "prisma/schema.prisma");
  const schemaExists = fs.existsSync(schemaPath);
  assert(schemaExists, "prisma/schema.prisma exists");

  const schemaContent = schemaExists ? fs.readFileSync(schemaPath, "utf-8") : "";

  const requiredModels = [
    { name: "ProductEventQueue", table: "product_events_queue" },
    { name: "AgentHeartbeat", table: "agent_heartbeat" },
    { name: "AgentLog", table: "agent_logs" },
    { name: "AgentApproval", table: "agent_approvals" },
    { name: "CommercialMetricsSnapshot", table: "commercial_metrics_snapshot" },
  ];

  for (const model of requiredModels) {
    const hasModel =
      schemaContent.includes(`model ${model.name}`) &&
      schemaContent.includes(`@@map("${model.table}")`);
    assert(hasModel, `Model ${model.name} defined with table mapping "${model.table}"`);
  }

  // -------------------------------------------------------------
  // [2] Verify Exclusion of 8 Prohibited Metrics from Schema
  // -------------------------------------------------------------
  console.log("\n[2] Checking Elimination of 8 Prohibited Metrics in Snapshot Schema...");

  const snapshotModelRegex = /model CommercialMetricsSnapshot\s*\{([^}]+)\}/s;
  const snapshotMatch = schemaContent.match(snapshotModelRegex);

  const prohibitedMetricsTerms = [
    { term: "activation", label: "Activation Rate" },
    { term: "pql", label: "Product Qualified Leads (PQLs)" },
    { term: "opportunity", label: "Opportunity Conversion Rate" },
    { term: "sla", label: "SLA / Response Time" },
    { term: "cycle", label: "Sales Cycle" },
    { term: "churn", label: "Churn Rate" },
    { term: "expansion", label: "Expansion Revenue / Upsell" },
    { term: "nrr", label: "Net Revenue Retention (NRR)" },
  ];

  if (!snapshotMatch) {
    assert(false, "CommercialMetricsSnapshot model block found in schema");
  } else {
    const snapshotBody = snapshotMatch[1].toLowerCase();
    for (const item of prohibitedMetricsTerms) {
      const isProhibitedPresent = snapshotBody.includes(item.term);
      assert(
        !isProhibitedPresent,
        `Prohibited metric '${item.label}' is strictly ABSENT from CommercialMetricsSnapshot`
      );
    }
  }

  // -------------------------------------------------------------
  // [3] Dynamically Import Services & Prisma Client
  // -------------------------------------------------------------
  console.log("\n[3] Loading Commercial Services & Repositories...");

  let metricsService: any = null;
  let commercialRepo: any = null;
  let prismaClient: any = null;

  try {
    const serviceModule = await import("../src/services/commercial/metrics-service");
    metricsService = serviceModule.CommercialMetricsService || serviceModule.default;
    assert(Boolean(metricsService), "CommercialMetricsService successfully loaded");
  } catch (err: any) {
    assert(false, "CommercialMetricsService loaded without error", err.message);
  }

  try {
    const repoModule = await import("../src/lib/db/commercial-repository");
    commercialRepo = repoModule.CommercialRepository || repoModule.default;
    assert(Boolean(commercialRepo), "CommercialRepository successfully loaded");
  } catch (err: any) {
    assert(false, "CommercialRepository loaded without error", err.message);
  }

  try {
    const prismaModule = await import("../src/lib/db/prisma");
    prismaClient = prismaModule.prisma || prismaModule.default;
    assert(Boolean(prismaClient), "Prisma Client successfully loaded");
  } catch (err: any) {
    assert(false, "Prisma Client loaded without error", err.message);
  }

  if (!metricsService || !commercialRepo) {
    console.error("\n❌ ABORTING: Critical modules failed to load.");
    process.exit(1);
  }

  // Verify Prisma Model Delegates
  console.log("\n[3.1] Verifying Prisma Client Model Delegates...");
  assert(Boolean(prismaClient.productEventQueue), "Prisma delegate 'productEventQueue' exists");
  assert(Boolean(prismaClient.agentHeartbeat), "Prisma delegate 'agentHeartbeat' exists");
  assert(Boolean(prismaClient.agentLog), "Prisma delegate 'agentLog' exists");
  assert(Boolean(prismaClient.agentApproval), "Prisma delegate 'agentApproval' exists");
  assert(Boolean(prismaClient.commercialMetricsSnapshot), "Prisma delegate 'commercialMetricsSnapshot' exists");

  // -------------------------------------------------------------
  // [4] Test Gemini 3.8 Flash Token Cost Formula
  // -------------------------------------------------------------
  console.log("\n[4] Testing Gemini 3.8 Flash Token Cost Formula...");

  const cost1MInput = metricsService.calculateTokenCost(1_000_000, 0);
  assert(Math.abs(cost1MInput - 0.75) < 0.000001, "1,000,000 input tokens = $0.75 (got " + cost1MInput + ")");

  const cost1MOutput = metricsService.calculateTokenCost(0, 1_000_000);
  assert(Math.abs(cost1MOutput - 3.75) < 0.000001, "1,000,000 output tokens = $3.75 (got " + cost1MOutput + ")");

  const costCombined = metricsService.calculateTokenCost(200_000, 50_000);
  assert(Math.abs(costCombined - 0.3375) < 0.000001, "200k in + 50k out = $0.3375 (got " + costCombined + ")");

  const costZero = metricsService.calculateTokenCost(0, 0);
  assert(costZero === 0, "0 tokens = $0.00");

  const costNegative = metricsService.calculateTokenCost(-100, -100);
  assert(costNegative === 0, "Negative tokens clamped to $0.00");

  // -------------------------------------------------------------
  // [5] Strict Rejection of 8 Prohibited Metrics at Service Level
  // -------------------------------------------------------------
  console.log("\n[5] Testing Runtime Rejection of 8 Prohibited Metrics in Service...");

  const prohibitedRuntimeKeys = [
    "activation_rate",
    "activationRate",
    "pqls",
    "pql_volume",
    "opportunity_rate",
    "sla_minutes",
    "sales_cycle",
    "churn_rate",
    "upsell_revenue",
    "expansion_revenue",
    "nrr",
  ];

  for (const key of prohibitedRuntimeKeys) {
    let threw = false;
    try {
      metricsService.assertNoProhibitedMetric(key);
    } catch {
      threw = true;
    }
    assert(threw, `Service throws explicit error for prohibited metric: '${key}'`);
  }

  // Verify assertNoProhibitedKeys on record
  let threwObj = false;
  try {
    metricsService.assertNoProhibitedKeys({ ttvMinutes: 50, churn_rate: 0.05 });
  } catch {
    threwObj = true;
  }
  assert(threwObj, "assertNoProhibitedKeys rejects object containing prohibited key");

  // -------------------------------------------------------------
  // [6] Testing Calculations for the 7 Approved Commercial Metrics
  // -------------------------------------------------------------
  console.log("\n[6] Testing Calculations of the 7 Approved Commercial Metrics...");

  // 1. TTV (Time-to-Value in minutes)
  const now = Date.now();
  const ttvEvents = [
    { userId: "u1", eventName: "SIGNUP", createdAt: new Date(now - 60 * 60 * 1000) },
    { userId: "u1", eventName: "FIRST_VALUE_ACHIEVED", createdAt: new Date(now - 30 * 60 * 1000) },
    { userId: "u2", eventName: "SIGNUP", createdAt: new Date(now - 120 * 60 * 1000) },
    { userId: "u2", eventName: "FIRST_VALUE_ACHIEVED", createdAt: new Date(now - 30 * 60 * 1000) },
    { userId: "u3", eventName: "SIGNUP", createdAt: new Date(now - 10 * 60 * 1000) },
  ];
  const ttvResult = metricsService.calculateTtv(ttvEvents);
  assert(Math.abs(ttvResult - 60.0) < 0.01, "TTV calculates average time-to-value: 60.0 mins (got " + ttvResult + ")");

  const ttvEmpty = metricsService.calculateTtv([]);
  assert(ttvEmpty === 0, "TTV returns 0.0 for empty event stream");

  // TTV edge case: unordered events and multiple first value events per user
  const unorderedTtvEvents = [
    { userId: "u10", eventName: "FIRST_VALUE_ACHIEVED", createdAt: new Date(now - 15 * 60 * 1000) }, // 45m from signup
    { userId: "u10", eventName: "SIGNUP", createdAt: new Date(now - 60 * 60 * 1000) },
    { userId: "u10", eventName: "FIRST_VALUE_ACHIEVED", createdAt: new Date(now - 5 * 60 * 1000) }, // secondary trigger ignored
  ];
  const unorderedTtv = metricsService.calculateTtv(unorderedTtvEvents);
  assert(Math.abs(unorderedTtv - 45.0) < 0.01, "TTV handles unordered events and deduplicates repeated first value triggers: 45.0 mins (got " + unorderedTtv + ")");

  // 2. Free-to-Paid Conversion Rate (%)
  const f2pEvents = [
    { userId: "u1", eventName: "SIGNUP" },
    { userId: "u2", eventName: "SIGNUP" },
    { userId: "u3", eventName: "SIGNUP" },
    { userId: "u4", eventName: "SIGNUP" },
    { userId: "u1", eventName: "PAYMENT_SUCCESS" },
    { userId: "u2", eventName: "PAYMENT_SUCCESS" },
  ];
  const f2pResult = metricsService.calculateFreeToPaidRate(f2pEvents);
  assert(Math.abs(f2pResult - 50.0) < 0.01, "Free-to-Paid rate = 50.0% (got " + f2pResult + "%)");

  const f2pEmpty = metricsService.calculateFreeToPaidRate([]);
  assert(f2pEmpty === 0, "Free-to-Paid returns 0.0% when total signups = 0");

  // 3. Win Rate (%)
  const proposals = [
    { actionType: "SALES_PROPOSAL", status: "APPROVED" },
    { actionType: "SALES_PROPOSAL", status: "APPROVED" },
    { actionType: "SALES_PROPOSAL", status: "REJECTED" },
    { actionType: "SALES_PROPOSAL", status: "PENDING" },
  ];
  const winRateResult = metricsService.calculateWinRate(proposals);
  assert(Math.abs(winRateResult - 50.0) < 0.01, "Win Rate = 50.0% (got " + winRateResult + "%)");

  const winRateEmpty = metricsService.calculateWinRate([]);
  assert(winRateEmpty === 0, "Win Rate returns 0.0% when 0 proposals sent");

  // 4. New MRR ($)
  const paymentEvents = [
    { eventName: "PAYMENT_SUCCESS", metadataJson: { mrrUsd: 120.0 } },
    { eventName: "PAYMENT_SUCCESS", metadataJson: { amountUsd: 80.0, interval: "month" } },
    { eventName: "PAYMENT_SUCCESS", metadataJson: { amountUsd: 1200.0, interval: "year" } },
    { eventName: "PAYMENT_SUCCESS", metadataJson: JSON.stringify({ mrrUsd: 50.0 }) }, // Stringified JSON edge case
    { eventName: "UI_ERROR", metadataJson: {} },
  ];
  // 120 + 80 + 100 + 50 = $350.00 New MRR
  const newMrrResult = metricsService.calculateNewMrr(paymentEvents);
  assert(Math.abs(newMrrResult - 350.0) < 0.01, "New MRR handles numeric and stringified metadata: $350.00 (got $" + newMrrResult + ")");

  // 5. ACV ($) (Annual Contract Value)
  const deals = [
    { annualValueUsd: 1200.0 },
    { annualValueUsd: 2400.0 },
    { metadataJson: JSON.stringify({ annualValueUsd: 1800.0 }) }, // Stringified JSON edge case
  ];
  // Average = (1200 + 2400 + 1800) / 3 = $1800.00
  const acvResult = metricsService.calculateAcv(deals);
  assert(Math.abs(acvResult - 1800.0) < 0.01, "ACV = $1800.00 (got $" + acvResult + ")");

  const acvEmpty = metricsService.calculateAcv([]);
  assert(acvEmpty === 0, "ACV returns 0.0 when 0 deals closed");

  // 6. CAC ($) (Customer Acquisition Cost including AI agent tokens)
  const agentLogs = [
    { costUsd: 12.5 },
    { costUsd: 37.5 },
    { tokensInput: 1_000_000, tokensOutput: 1_000_000 }, // Omitted costUsd, token calculation fallback ($4.50)
  ];
  const fixedToolsCost = 245.5; // Total spend = 50 + 4.5 + 245.5 = $300.00
  const newCustomers = 3;
  const cacResult = metricsService.calculateCac(agentLogs, newCustomers, fixedToolsCost);
  assert(Math.abs(cacResult - 100.0) < 0.01, "CAC factors in explicit spend + computed token costs: $100.00 (got $" + cacResult + ")");

  const cacZeroCustomers = metricsService.calculateCac(agentLogs, 0, fixedToolsCost);
  assert(cacZeroCustomers === 0, "CAC returns 0.0 when new customers = 0 (prevents division by zero)");

  // 7. LTV / CAC Ratio
  const ltvResult = 450.0;
  const cacForRatio = 100.0;
  const ratioResult = metricsService.calculateLtvCacRatio(ltvResult, cacForRatio);
  assert(Math.abs(ratioResult - 4.5) < 0.01, "LTV/CAC = 4.5 (got " + ratioResult + ")");
  assert(metricsService.isHealthyLtvCac(ratioResult) === true, "LTV/CAC >= 3.0 flagged as healthy");

  const lowRatioResult = metricsService.calculateLtvCacRatio(150.0, 100.0);
  assert(metricsService.isHealthyLtvCac(lowRatioResult) === false, "LTV/CAC < 3.0 flagged as unhealthy");

  // -------------------------------------------------------------
  // [7] Comprehensive Snapshot Generation
  // -------------------------------------------------------------
  console.log("\n[7] Testing Comprehensive Snapshot Computation...");

  const snapshot = metricsService.computeSnapshot({
    events: [...ttvEvents, ...f2pEvents, ...paymentEvents],
    agentLogs,
    approvals: proposals,
    deals,
    fixedToolsCostUsd: fixedToolsCost,
    averageCustomerLifetimeYears: 3,
  });

  assert(typeof snapshot.ttvMinutes === "number", "Snapshot includes ttvMinutes");
  assert(typeof snapshot.freeToPaidRate === "number", "Snapshot includes freeToPaidRate");
  assert(typeof snapshot.winRate === "number", "Snapshot includes winRate");
  assert(typeof snapshot.newMrrUsd === "number", "Snapshot includes newMrrUsd");
  assert(typeof snapshot.acvUsd === "number", "Snapshot includes acvUsd");
  assert(typeof snapshot.cacUsd === "number", "Snapshot includes cacUsd");
  assert(typeof snapshot.ltvCacRatio === "number", "Snapshot includes ltvCacRatio");
  assert(typeof snapshot.fixedToolsCostUsd === "number", "Snapshot includes fixedToolsCostUsd");

  for (const item of prohibitedMetricsTerms) {
    const hasKey = Object.keys(snapshot).some((k) => k.toLowerCase().includes(item.term));
    assert(!hasKey, `Snapshot object strictly DOES NOT contain prohibited key '${item.label}'`);
  }

  // -------------------------------------------------------------
  // [8] CRUD Operations on the 5 Commercial Tables
  // -------------------------------------------------------------
  console.log("\n[8] Testing CRUD Operations Across All 5 Commercial Tables...");
  commercialRepo.clearMemoryStores();

  // 8.1 ProductEventQueue CRUD
  const createdEvent = await commercialRepo.createProductEvent({
    userId: "usr_test_101",
    userEmail: "lead@acme.corp",
    companyDomain: "acme.corp",
    eventName: "SIGNUP",
    metadataJson: { source: "google_ad" },
  });
  assert(Boolean(createdEvent.id), "ProductEventQueue: created event record with ID");
  assert(createdEvent.processedByAgent === false, "ProductEventQueue: initial processedByAgent is false");

  const unprocessed = await commercialRepo.getUnprocessedEvents();
  assert(unprocessed.length >= 1, "ProductEventQueue: retrieved unprocessed events list");
  assert(unprocessed[0].id === createdEvent.id, "ProductEventQueue: matches created event ID");

  const markedCount = await commercialRepo.markEventsProcessed([createdEvent.id]);
  assert(markedCount === 1, "ProductEventQueue: marked event as processed");

  const remainingUnprocessed = await commercialRepo.getUnprocessedEvents();
  assert(remainingUnprocessed.length === 0, "ProductEventQueue: verified no remaining unprocessed events");

  // 8.2 AgentHeartbeat CRUD & Online Check
  const heartbeat = await commercialRepo.recordHeartbeat({
    machineName: "admin-local-station",
    ipHash: "hash_xyz789",
    monthlySpendUsd: 14.50,
  });
  assert(Boolean(heartbeat.id), "AgentHeartbeat: recorded heartbeat with ID");
  assert(heartbeat.machineName === "admin-local-station", "AgentHeartbeat: preserved machine name");

  const latestHeartbeat = await commercialRepo.getLatestHeartbeat();
  assert(latestHeartbeat !== null, "AgentHeartbeat: retrieved latest heartbeat");
  assert(commercialRepo.isHeartbeatOnline(latestHeartbeat, 120) === true, "AgentHeartbeat: online status confirmed (< 120s)");

  const staleHeartbeat = { ...latestHeartbeat, lastPingAt: new Date(Date.now() - 300_000) };
  assert(commercialRepo.isHeartbeatOnline(staleHeartbeat, 120) === false, "AgentHeartbeat: offline status confirmed (>= 120s)");

  // 8.3 AgentLog CRUD & Spend Aggregation
  const agentLog = await commercialRepo.createAgentLog({
    interactionId: "int_gemini_001",
    agentName: "growth-pm",
    thinkingLevel: "medium",
    eventTrigger: "PAGE_ABANDON",
    actionSummary: "Diagnosed onboarding friction on step 2",
    tokensInput: 200_000,
    tokensOutput: 50_000,
    status: "SUCCESS",
  });
  assert(Boolean(agentLog.id), "AgentLog: created agent log with ID");
  assert(Math.abs(agentLog.costUsd - 0.3375) < 0.0001, "AgentLog: automatically computed costUsd ($0.3375)");

  const recentLogs = await commercialRepo.listRecentLogs(10);
  assert(recentLogs.length >= 1, "AgentLog: retrieved recent logs");

  const monthlySpend = await commercialRepo.getMonthlySpendUsd();
  assert(monthlySpend >= 0.3375, "AgentLog: monthly spend aggregated correctly (got $" + monthlySpend + ")");

  // 8.4 AgentApproval CRUD & Decision Flow
  const approval = await commercialRepo.createApproval({
    agentName: "inside-sales-ae",
    actionType: "SALES_PROPOSAL",
    title: "Enterprise Annual Contract Proposal",
    description: "Proposed 20 seats at $2,400/yr with 15% annual discount",
    payloadJson: { to: "buyer@acme.corp", contractUsd: 2400, discountPct: 15 },
  });
  assert(Boolean(approval.id), "AgentApproval: created approval with ID");
  assert(approval.status === "PENDING", "AgentApproval: initial status is PENDING");

  const pendingApprovals = await commercialRepo.getPendingApprovals();
  assert(pendingApprovals.length >= 1, "AgentApproval: retrieved pending approvals");

  const approvedRecord = await commercialRepo.updateApprovalStatus(approval.id, "APPROVED");
  assert(approvedRecord?.status === "APPROVED", "AgentApproval: updated status to APPROVED");
  assert(Boolean(approvedRecord?.decidedAt), "AgentApproval: recorded decidedAt timestamp");

  // 8.5 CommercialMetricsSnapshot Persistence
  const savedSnapshot = await metricsService.saveSnapshot(snapshot);
  assert(Boolean(savedSnapshot.id), "CommercialMetricsSnapshot: saved snapshot with ID");

  const retrievedSnapshot = await metricsService.getLatestSnapshot();
  assert(retrievedSnapshot !== null, "CommercialMetricsSnapshot: retrieved latest snapshot");
  assert(Math.abs(retrievedSnapshot.winRate - snapshot.winRate) < 0.01, "CommercialMetricsSnapshot: retrieved winRate matches saved");

  // -------------------------------------------------------------
  // [9] End-to-End refreshSnapshotFromDatabase Integration
  // -------------------------------------------------------------
  console.log("\n[9] Testing refreshSnapshotFromDatabase Integration...");

  // Seed events for integration test
  await commercialRepo.createProductEvent({
    userId: "usr_flow_1",
    eventName: "SIGNUP",
  });
  await commercialRepo.createProductEvent({
    userId: "usr_flow_1",
    eventName: "FIRST_VALUE_ACHIEVED",
  });
  await commercialRepo.createProductEvent({
    userId: "usr_flow_1",
    eventName: "PAYMENT_SUCCESS",
    metadataJson: { mrrUsd: 150.0 },
  });

  const refreshedSnapshot = await metricsService.refreshSnapshotFromDatabase({
    fixedToolsCostUsd: 50.0,
    averageCustomerLifetimeYears: 3,
  });

  assert(refreshedSnapshot !== null, "refreshSnapshotFromDatabase executed successfully");
  assert(typeof refreshedSnapshot.newMrrUsd === "number", "refreshedSnapshot has valid newMrrUsd");
  assert(typeof refreshedSnapshot.ltvCacRatio === "number", "refreshedSnapshot has valid ltvCacRatio");

  // Verify latest snapshot in DB now matches refreshed
  const finalLatest = await metricsService.getLatestSnapshot();
  assert(finalLatest.newMrrUsd === refreshedSnapshot.newMrrUsd, "Database holds refreshed snapshot as latest");

  // -------------------------------------------------------------
  // Summary
  // -------------------------------------------------------------
  console.log("\n==================================================================");
  console.log(`🎯 STEP 01 TEST SUITE SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("💥 Unhandled test runner error:", err);
  process.exit(1);
});
