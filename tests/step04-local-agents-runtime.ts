/**
 * Step 04 Automated Test Suite: Local Agent Server Runtime & Gemini 3.8 Flash Integration
 * 
 * Tests:
 * 1. Markdown Agent Prompts Verification:
 *    - Existence of local-agent-server/agents/ (5 markdown files)
 *    - data-analyst.md: role, thinking_level: low
 *    - growth-pm.md: role, thinking_level: medium
 *    - ux-swe-optimizer.md: thinking_level: high, strictly restricted (no PRs, no code edits, no 3D worlds, generates reports/ux/ markdown)
 *    - sales-assist.md: thinking_level: low, zero auto-send (PENDING, EMAIL_DISPATCH)
 *    - inside-sales-ae.md: thinking_level: medium, zero auto-send (PENDING, EMAIL_DISPATCH)
 * 2. Documentation & Configuration:
 *    - local-agent-server/.env.example contains AGENT_SECRET_KEY, ADMIN_SYNC_URL, MAX_MONTHLY_AI_BUDGET_USD
 *    - local-agent-server/README.md documents npm run agent:start
 *    - package.json contains test:commercial:step4 and agent:start
 * 3. Gemini 3.8 Flash Client & Guardrails (local-agent-server/src/gemini-client.ts):
 *    - Model name is 'gemini-3.8-flash'
 *    - Strict rejection of prohibited parameters:
 *      * temperature
 *      * top_p
 *      * top_k
 *      * candidate_count
 *      * thinking_budget
 *      * thinking_level: "minimal"
 *    - Enforcement of exact thinking_level per agent
 *    - Rejection of mismatched or invalid thinking_level
 *    - Prompt wrapping with <context>...</context> at the top
 *    - Accurate token cost calculation ($0.75/1M in, $3.75/1M out)
 *    - Monthly budget guard (MAX_MONTHLY_AI_BUDGET_USD = 100.00 default)
 *    - Multi-agent handoff preserving previous_interaction_id with system_instruction and generation_config
 * 4. Deterministic Pre-AI Telemetry Filter (local-agent-server/src/deterministic-filter.ts):
 *    - Event aggregation over 60s windows
 *    - Noise suppression: 0 AI calls and 0 tokens spent on routine background telemetry
 *    - Anomaly detection: triggers ux-swe-optimizer on UI_ERROR bursts
 *    - High-value trigger: triggers inside-sales-ae on HIGH_USAGE_THRESHOLD
 *    - Conversion trigger: triggers sales-assist on CHECKOUT_STARTED
 *    - Activation trigger: triggers growth-pm on FIRST_VALUE_ACHIEVED
 * 5. Local Agent Server Orchestrator (local-agent-server/src/orchestrator.ts):
 *    - Sync cycle with /api/admin/agent-sync sending x-agent-secret
 *    - Heartbeat recording with machine name and monthlySpendUsd
 *    - Zero auto-send: Email proposals stored strictly with status PENDING and action_type EMAIL_DISPATCH
 *    - Logging of interaction_id, previous_interaction_id, tokens and costs
 *    - Processing and marking of product events
 *    - Handling admin decisions
 */

import * as fs from "fs";
import * as path from "path";
import { NextRequest } from "next/server";
import { CommercialRepository } from "../src/lib/db/commercial-repository";
import { POST as agentSyncPostHandler, GET as agentSyncGetHandler } from "../src/app/api/admin/agent-sync/route";

async function runStep04TestSuite() {
  console.log("==================================================================");
  console.log("🚀 STARTING STEP 04: LOCAL AGENT SERVER & GEMINI 3.8 RUNTIME SUITE");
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

  const rootDir = path.resolve(__dirname, "..");
  const serverDir = path.join(rootDir, "local-agent-server");
  const agentsDir = path.join(serverDir, "agents");

  // --------------------------------------------------------------------------
  // [1] Verify Markdown Agent Prompts
  // --------------------------------------------------------------------------
  console.log("\n[1] Checking Markdown Agent Prompts in local-agent-server/agents/...");

  assert(fs.existsSync(agentsDir), "Directory local-agent-server/agents/ exists");

  const requiredAgentFiles = [
    "data-analyst.md",
    "growth-pm.md",
    "ux-swe-optimizer.md",
    "sales-assist.md",
    "inside-sales-ae.md",
  ];

  for (const filename of requiredAgentFiles) {
    const filePath = path.join(agentsDir, filename);
    assert(fs.existsSync(filePath), `Agent file ${filename} exists in local-agent-server/agents/`);
  }

  // 1.1 data-analyst.md
  const dataAnalystContent = fs.readFileSync(path.join(agentsDir, "data-analyst.md"), "utf-8");
  assert(
    dataAnalystContent.includes("data-analyst") || dataAnalystContent.includes("Data Analyst"),
    "data-analyst.md defines agent identity"
  );
  assert(
    dataAnalystContent.toLowerCase().includes("low"),
    "data-analyst.md specifies thinking_level 'low'"
  );
  assert(
    dataAnalystContent.includes("TTV") || dataAnalystContent.includes("telemetr"),
    "data-analyst.md covers telemetry and commercial metrics analysis"
  );

  // 1.2 growth-pm.md
  const growthPmContent = fs.readFileSync(path.join(agentsDir, "growth-pm.md"), "utf-8");
  assert(
    growthPmContent.includes("growth-pm") || growthPmContent.includes("Growth PM"),
    "growth-pm.md defines agent identity"
  );
  assert(
    growthPmContent.toLowerCase().includes("medium"),
    "growth-pm.md specifies thinking_level 'medium'"
  );
  assert(
    growthPmContent.includes("handoff") || growthPmContent.includes("previous_interaction_id"),
    "growth-pm.md handles handoff from data-analyst"
  );

  // 1.3 ux-swe-optimizer.md - STRICT RESTRICTIONS
  const uxSweContent = fs.readFileSync(path.join(agentsDir, "ux-swe-optimizer.md"), "utf-8");
  assert(
    uxSweContent.includes("ux-swe-optimizer") || uxSweContent.includes("UX SWE"),
    "ux-swe-optimizer.md defines agent identity"
  );
  assert(
    uxSweContent.toLowerCase().includes("high"),
    "ux-swe-optimizer.md specifies thinking_level 'high'"
  );
  // Strict scope checks: No PRs, No code alteration, No 3D worlds, Only reports/ux/
  assert(
    uxSweContent.includes("Proibido abrir PR") ||
      uxSweContent.includes("proibido") ||
      uxSweContent.includes("PROHIBITED") ||
      uxSweContent.includes("strict") ||
      uxSweContent.includes("restrito"),
    "ux-swe-optimizer.md defines strict negative scope"
  );
  assert(
    uxSweContent.includes("reports/ux") || uxSweContent.includes("reports/ux/"),
    "ux-swe-optimizer.md generates weekly markdown UX reports in reports/ux/"
  );
  assert(
    (uxSweContent.includes("3D") || uxSweContent.includes("mundos")) &&
      (uxSweContent.includes("proibido") || uxSweContent.includes("Proibido") || uxSweContent.includes("PROHIBITED")),
    "ux-swe-optimizer.md explicitly prohibits generating new 3D worlds"
  );

  // 1.4 sales-assist.md - ZERO AUTO-SEND
  const salesAssistContent = fs.readFileSync(path.join(agentsDir, "sales-assist.md"), "utf-8");
  assert(
    salesAssistContent.includes("sales-assist") || salesAssistContent.includes("Sales Assist"),
    "sales-assist.md defines agent identity"
  );
  assert(
    salesAssistContent.toLowerCase().includes("low"),
    "sales-assist.md specifies thinking_level 'low'"
  );
  assert(
    salesAssistContent.includes("PENDING") && salesAssistContent.includes("EMAIL_DISPATCH"),
    "sales-assist.md enforces proposals as PENDING with action_type EMAIL_DISPATCH"
  );
  assert(
    salesAssistContent.includes("proibido") ||
      salesAssistContent.includes("humana") ||
      salesAssistContent.includes("aprovação") ||
      salesAssistContent.includes("approval"),
    "sales-assist.md strictly prohibits direct automatic email sending without human approval"
  );

  // 1.5 inside-sales-ae.md - HIGH VALUE ACCOUNTS & ZERO AUTO-SEND
  const insideSalesContent = fs.readFileSync(path.join(agentsDir, "inside-sales-ae.md"), "utf-8");
  assert(
    insideSalesContent.includes("inside-sales-ae") || insideSalesContent.includes("Inside Sales AE"),
    "inside-sales-ae.md defines agent identity"
  );
  assert(
    insideSalesContent.toLowerCase().includes("medium"),
    "inside-sales-ae.md specifies thinking_level 'medium'"
  );
  assert(
    insideSalesContent.includes("HIGH_USAGE_THRESHOLD") || insideSalesContent.includes("enterprise") || insideSalesContent.includes("contrato"),
    "inside-sales-ae.md targets enterprise and high-usage thresholds"
  );
  assert(
    insideSalesContent.includes("PENDING") && insideSalesContent.includes("EMAIL_DISPATCH"),
    "inside-sales-ae.md enforces proposals as PENDING with action_type EMAIL_DISPATCH"
  );

  // --------------------------------------------------------------------------
  // [2] Check Documentation & Scripts Configuration
  // --------------------------------------------------------------------------
  console.log("\n[2] Checking Server Configuration & package.json Scripts...");

  const envExamplePath = path.join(serverDir, ".env.example");
  assert(fs.existsSync(envExamplePath), "local-agent-server/.env.example exists");
  const envContent = fs.readFileSync(envExamplePath, "utf-8");
  assert(envContent.includes("AGENT_SECRET_KEY"), ".env.example declares AGENT_SECRET_KEY");
  assert(envContent.includes("ADMIN_SYNC_URL"), ".env.example declares ADMIN_SYNC_URL");
  assert(envContent.includes("MAX_MONTHLY_AI_BUDGET_USD"), ".env.example declares MAX_MONTHLY_AI_BUDGET_USD");

  const readmePath = path.join(serverDir, "README.md");
  assert(fs.existsSync(readmePath), "local-agent-server/README.md exists");
  const readmeContent = fs.readFileSync(readmePath, "utf-8");
  assert(
    readmeContent.includes("npm run agent:start") || readmeContent.includes("agent:start"),
    "local-agent-server/README.md documents 'npm run agent:start'"
  );

  const pkgJsonPath = path.join(rootDir, "package.json");
  const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, "utf-8"));
  assert(
    Boolean(pkgJson.scripts?.["test:commercial:step4"]),
    "package.json registers 'test:commercial:step4' script"
  );
  assert(
    Boolean(pkgJson.scripts?.["agent:start"]),
    "package.json registers 'agent:start' script"
  );

  // --------------------------------------------------------------------------
  // [3] Gemini 3.8 Flash Client & Guardrails
  // --------------------------------------------------------------------------
  console.log("\n[3] Testing Gemini 3.8 Flash Client (gemini-client.ts)...");

  const {
    GeminiClient,
    GEMINI_38_MODEL,
    AGENT_THINKING_LEVELS,
    calculateGemini38Cost,
    wrapPromptWithContext,
    PROHIBITED_GENAI_PARAMS,
    loadAgentPrompt,
  } = await import("../local-agent-server/src/gemini-client");

  assert(GEMINI_38_MODEL === "gemini-3.8-flash", "Default model is strictly 'gemini-3.8-flash'");

  // 3.0 Verify loadAgentPrompt loads system instructions for all 5 agents
  for (const agent of requiredAgentFiles.map((f) => f.replace(".md", "")) as any[]) {
    const promptText = loadAgentPrompt(agent);
    assert(
      promptText.length > 50 && promptText.includes(agent),
      `loadAgentPrompt loads markdown system instruction for '${agent}' (${promptText.length} bytes)`
    );
  }

  // 3.1 Thinking levels mapping check
  assert(AGENT_THINKING_LEVELS["data-analyst"] === "low", "data-analyst thinking_level is 'low'");
  assert(AGENT_THINKING_LEVELS["sales-assist"] === "low", "sales-assist thinking_level is 'low'");
  assert(AGENT_THINKING_LEVELS["growth-pm"] === "medium", "growth-pm thinking_level is 'medium'");
  assert(AGENT_THINKING_LEVELS["inside-sales-ae"] === "medium", "inside-sales-ae thinking_level is 'medium'");
  assert(AGENT_THINKING_LEVELS["ux-swe-optimizer"] === "high", "ux-swe-optimizer thinking_level is 'high'");

  // 3.2 Token Cost Calculation ($0.75 / 1M in, $3.75 / 1M out)
  const cost1 = calculateGemini38Cost(1000000, 0);
  assert(cost1 === 0.75, "1,000,000 input tokens = $0.75 (got " + cost1 + ")");

  const cost2 = calculateGemini38Cost(0, 1000000);
  assert(cost2 === 3.75, "1,000,000 output tokens = $3.75 (got " + cost2 + ")");

  const cost3 = calculateGemini38Cost(100000, 20000);
  // (100000 * 0.75 + 20000 * 3.75) / 1000000 = (75000 + 75000) / 1000000 = 0.15
  assert(cost3 === 0.15, "100k in + 20k out = $0.15 (got " + cost3 + ")");

  const costZero = calculateGemini38Cost(0, 0);
  assert(costZero === 0, "0 tokens = $0.00");

  // 3.3 Prompt Context Tagging (<context>...</context>)
  const sampleContext = { eventCount: 15, trigger: "CHECKOUT_STARTED", userEmail: "lead@acme.corp" };
  const wrapped = wrapPromptWithContext(sampleContext, "Recommend plan upgrade");
  assert(
    wrapped.startsWith("<context>\n"),
    "wrapPromptWithContext places <context> at the very beginning of the prompt"
  );
  assert(
    wrapped.includes("</context>\n"),
    "wrapPromptWithContext closes </context> before the prompt body"
  );
  assert(
    wrapped.includes("lead@acme.corp"),
    "wrapPromptWithContext serializes context JSON inside <context>"
  );
  assert(
    wrapped.endsWith("Recommend plan upgrade"),
    "wrapPromptWithContext appends prompt instructions after context"
  );

  // 3.4 Prohibited Parameters Guard
  const client = new GeminiClient({
    apiKey: "test_key",
    maxMonthlyBudgetUsd: 100.0,
    mockMode: true,
  });

  const prohibitedParamsList = [
    { key: "temperature", value: 0.7 },
    { key: "top_p", value: 0.9 },
    { key: "top_k", value: 40 },
    { key: "candidate_count", value: 1 },
    { key: "thinking_budget", value: 2048 },
    { key: "thinking_level", value: "minimal" },
  ];

  for (const item of prohibitedParamsList) {
    let rejected = false;
    try {
      client.validateGenerationConfig({ [item.key]: item.value } as any);
    } catch (e: any) {
      rejected = true;
    }
    assert(rejected, `Client strictly rejects prohibited parameter '${item.key}'`);
  }

  // 3.5 Reject thinking_level mismatch
  let mismatchRejected = false;
  try {
    client.validateAgentCall("data-analyst", "high"); // data-analyst must be low
  } catch {
    mismatchRejected = true;
  }
  assert(mismatchRejected, "Client rejects mismatched thinking_level ('high' for data-analyst)");

  // 3.5.1 Reject camelCase thinkingLevel mismatch in generate() call
  let camelCaseMismatchRejected = false;
  try {
    await client.generate({
      agentName: "data-analyst",
      prompt: "Analyze metrics",
      generationConfig: { thinkingLevel: "high" as any },
    });
  } catch {
    camelCaseMismatchRejected = true;
  }
  assert(
    camelCaseMismatchRejected,
    "generate() strictly rejects camelCase thinkingLevel mismatch ('high' for data-analyst)"
  );

  let minimalRejected = false;
  try {
    client.validateAgentCall("sales-assist", "minimal" as any);
  } catch {
    minimalRejected = true;
  }
  assert(minimalRejected, "Client rejects prohibited thinking_level 'minimal'");

  // 3.6 Budget Cap Guard (MAX_MONTHLY_AI_BUDGET_USD)
  const budgetCappedClient = new GeminiClient({
    apiKey: "test_key",
    maxMonthlyBudgetUsd: 50.0,
    mockMode: true,
  });

  budgetCappedClient.setCurrentMonthlySpend(49.99);
  assert(
    budgetCappedClient.canSpend(0.005) === true,
    "Permits call when within monthly budget ($49.99 + $0.005 < $50.00)"
  );

  budgetCappedClient.setCurrentMonthlySpend(50.0);
  assert(
    budgetCappedClient.canSpend(0.01) === false,
    "Blocks call when spend hits or exceeds monthly budget cap ($50.00 >= $50.00)"
  );

  let budgetErrorThrown = false;
  try {
    await budgetCappedClient.generate({
      agentName: "data-analyst",
      prompt: "Analyze telemetry",
      context: {},
    });
  } catch (e: any) {
    budgetErrorThrown = true;
    assert(
      e.message.includes("budget") || e.message.includes("limit") || e.message.includes("exceeded"),
      "Budget exception message indicates budget limit reached"
    );
  }
  assert(budgetErrorThrown, "generate() throws error when monthly budget is exhausted");

  // 3.7 Valid Agent Call & Mock Output Verification
  const validClient = new GeminiClient({
    apiKey: "test_key",
    maxMonthlyBudgetUsd: 100.0,
    mockMode: true,
  });

  const analystResponse = await validClient.generate({
    agentName: "data-analyst",
    prompt: "Analyze signups vs TTV",
    context: { signups: 10 },
  });

  assert(Boolean(analystResponse.interactionId), "Returns interactionId");
  assert(analystResponse.agentName === "data-analyst", "Response agentName is 'data-analyst'");
  assert(analystResponse.thinkingLevel === "low", "Response thinkingLevel is 'low'");
  assert(analystResponse.tokensInput > 0, "Response tracks tokensInput > 0");
  assert(analystResponse.tokensOutput > 0, "Response tracks tokensOutput > 0");
  assert(analystResponse.costUsd > 0, "Response tracks computed costUsd > 0");
  assert(analystResponse.status === "SUCCESS", "Response status is 'SUCCESS'");

  // 3.8 Handoff preserving previous_interaction_id
  const growthHandoffResponse = await validClient.generate({
    agentName: "growth-pm",
    prompt: "Evaluate funnel bottleneck based on analyst output",
    context: { analystSummary: analystResponse.actionSummary },
    previousInteractionId: analystResponse.interactionId,
  });

  assert(
    growthHandoffResponse.previousInteractionId === analystResponse.interactionId,
    "growth-pm handoff preserves previousInteractionId from data-analyst"
  );
  assert(growthHandoffResponse.thinkingLevel === "medium", "growth-pm uses thinkingLevel 'medium'");

  // --------------------------------------------------------------------------
  // [4] Deterministic Pre-AI Telemetry Filter
  // --------------------------------------------------------------------------
  console.log("\n[4] Testing Deterministic Pre-AI Filter (deterministic-filter.ts)...");

  const {
    DeterministicFilter,
    DEFAULT_AGGREGATION_WINDOW_MS,
  } = await import("../local-agent-server/src/deterministic-filter");

  assert(DEFAULT_AGGREGATION_WINDOW_MS === 60000, "Default aggregation window is 60,000ms (60s)");

  const filter = new DeterministicFilter({
    aggregationWindowMs: 60000,
    uiErrorThreshold: 3,
  });

  // 4.1 Filter noise: routine telemetry events should NOT trigger Gemini calls
  const routineEvents = [
    { id: "e1", eventName: "PAGE_VIEW", createdAt: new Date() },
    { id: "e2", eventName: "PAGE_VIEW", createdAt: new Date() },
    { id: "e3", eventName: "PAGE_SCROLL", createdAt: new Date() },
  ];

  const routineResult = filter.evaluateBatch(routineEvents as any);
  assert(
    routineResult.requiresAi === false,
    "Routine background telemetry does NOT trigger AI (requiresAi: false)"
  );
  assert(
    routineResult.tokensSaved > 0 || routineResult.suppressedCount === 3,
    "Routine background telemetry suppresses 3 non-anomalous events without AI invocation"
  );
  assert(
    routineResult.agentDispatches.length === 0,
    "Zero agent dispatches created for routine events"
  );

  // 4.2 Anomaly: UI_ERROR burst triggers ux-swe-optimizer
  const uiErrorEvents = [
    { id: "e4", eventName: "UI_ERROR", metadataJson: { error: "WebGL lost context" }, createdAt: new Date() },
    { id: "e5", eventName: "UI_ERROR", metadataJson: { error: "WebGL lost context" }, createdAt: new Date() },
    { id: "e6", eventName: "UI_ERROR", metadataJson: { error: "Seek frame dropped" }, createdAt: new Date() },
  ];

  const errorResult = filter.evaluateBatch(uiErrorEvents as any);
  assert(errorResult.requiresAi === true, "UI_ERROR burst triggers AI evaluation");
  const uxDispatch = errorResult.agentDispatches.find((d) => d.agentName === "ux-swe-optimizer");
  assert(Boolean(uxDispatch), "Dispatches to ux-swe-optimizer on UI_ERROR anomaly");
  assert(uxDispatch?.thinkingLevel === "high", "ux-swe-optimizer receives thinkingLevel 'high'");

  // 4.2.1 Strict Threshold: 2 UI errors with threshold 3 MUST be suppressed without AI call
  const belowThresholdEvents = [
    { id: "sub1", eventName: "UI_ERROR", metadataJson: { error: "minor glitch" }, createdAt: new Date() },
    { id: "sub2", eventName: "UI_ERROR", metadataJson: { error: "minor glitch" }, createdAt: new Date() },
  ];
  const belowThresholdResult = filter.evaluateBatch(belowThresholdEvents as any);
  assert(
    belowThresholdResult.requiresAi === false,
    "Strict thresholding: 2 UI errors below threshold of 3 are suppressed (requiresAi: false)"
  );
  assert(
    belowThresholdResult.suppressedCount === 2,
    "Strict thresholding: both sub-threshold error events counted in suppressedCount"
  );

  // 4.3 High-Value: HIGH_USAGE_THRESHOLD triggers inside-sales-ae
  const highUsageEvents = [
    {
      id: "e7",
      eventName: "HIGH_USAGE_THRESHOLD",
      userEmail: "cto@megacorp.com",
      companyDomain: "megacorp.com",
      metadataJson: { rendersThisWeek: 450, teamSize: 30 },
      createdAt: new Date(),
    },
  ];

  const highUsageResult = filter.evaluateBatch(highUsageEvents as any);
  assert(highUsageResult.requiresAi === true, "HIGH_USAGE_THRESHOLD triggers AI evaluation");
  const aeDispatch = highUsageResult.agentDispatches.find((d) => d.agentName === "inside-sales-ae");
  assert(Boolean(aeDispatch), "Dispatches to inside-sales-ae on HIGH_USAGE_THRESHOLD");
  assert(aeDispatch?.thinkingLevel === "medium", "inside-sales-ae receives thinkingLevel 'medium'");

  // 4.4 Conversion: CHECKOUT_STARTED triggers sales-assist
  const checkoutEvents = [
    {
      id: "e8",
      eventName: "CHECKOUT_STARTED",
      userEmail: "creator@artstudio.io",
      metadataJson: { tier: "PRO", cartValue: 99 },
      createdAt: new Date(),
    },
  ];

  const checkoutResult = filter.evaluateBatch(checkoutEvents as any);
  assert(checkoutResult.requiresAi === true, "CHECKOUT_STARTED triggers AI evaluation");
  const salesDispatch = checkoutResult.agentDispatches.find((d) => d.agentName === "sales-assist");
  assert(Boolean(salesDispatch), "Dispatches to sales-assist on CHECKOUT_STARTED");
  assert(salesDispatch?.thinkingLevel === "low", "sales-assist receives thinkingLevel 'low'");

  // 4.5 Activation: FIRST_VALUE_ACHIEVED triggers growth-pm
  const activationEvents = [
    {
      id: "e9",
      eventName: "FIRST_VALUE_ACHIEVED",
      userEmail: "newuser@startup.co",
      metadataJson: { sceneCount: 6, exportedSeconds: 45 },
      createdAt: new Date(),
    },
  ];

  const activationResult = filter.evaluateBatch(activationEvents as any);
  assert(activationResult.requiresAi === true, "FIRST_VALUE_ACHIEVED triggers AI evaluation");
  const growthDispatch = activationResult.agentDispatches.find((d) => d.agentName === "growth-pm");
  assert(Boolean(growthDispatch), "Dispatches to growth-pm on FIRST_VALUE_ACHIEVED");
  assert(growthDispatch?.thinkingLevel === "medium", "growth-pm receives thinkingLevel 'medium'");

  // 4.6 Telemetry Digest / Metric Anomaly triggers data-analyst
  const metricEvents = [
    {
      id: "m1",
      eventName: "METRIC_ANOMALY",
      metadataJson: { metric: "winRate", value: 0.12 },
      createdAt: new Date(),
    },
  ];
  const metricResult = filter.evaluateBatch(metricEvents as any);
  assert(metricResult.requiresAi === true, "METRIC_ANOMALY triggers AI evaluation");
  const analystDispatch = metricResult.agentDispatches.find((d) => d.agentName === "data-analyst");
  assert(Boolean(analystDispatch), "Dispatches to data-analyst on METRIC_ANOMALY");
  assert(analystDispatch?.thinkingLevel === "low", "data-analyst receives thinkingLevel 'low'");

  // --------------------------------------------------------------------------
  // [5] Local Agent Server Orchestrator & Sync Loop
  // --------------------------------------------------------------------------
  console.log("\n[5] Testing Local Agent Orchestrator (orchestrator.ts)...");

  const { LocalAgentOrchestrator } = await import("../local-agent-server/src/orchestrator");

  CommercialRepository.clearMemoryStores();
  const TEST_SECRET = "local_agent_secret_key_step4";
  process.env.AGENT_SECRET_KEY = TEST_SECRET;

  // Enqueue test events in CommercialRepository for the agent to pick up
  await CommercialRepository.createProductEvent({
    eventName: "CHECKOUT_STARTED",
    userEmail: "founder@bigagency.com",
    companyDomain: "bigagency.com",
    metadataJson: { plan: "STUDIO", price: 299 },
  });

  await CommercialRepository.createProductEvent({
    eventName: "HIGH_USAGE_THRESHOLD",
    userEmail: "vp@enterprise.com",
    companyDomain: "enterprise.com",
    metadataJson: { scenesRendered: 1200, users: 40 },
  });

  const orchestrator = new LocalAgentOrchestrator({
    agentSecret: TEST_SECRET,
    machineName: "test-local-worker",
    ipHash: "127.0.0.1",
    syncIntervalMs: 60000,
    maxMonthlyBudgetUsd: 100.0,
    mockMode: true,
    // Custom sync invoker passing through Next.js API route handler directly
    syncHandler: async (payload, headers) => {
      const req = new NextRequest("http://localhost:3000/api/admin/agent-sync", {
        method: "POST",
        headers: headers as any,
        body: JSON.stringify(payload),
      });
      const res = await agentSyncPostHandler(req);
      const json = await res.json();
      return { status: res.status, data: json };
    },
  });

  // 5.1 Execute one tick of the orchestrator
  const tickResult = await orchestrator.runSyncCycle();
  assert(tickResult.success === true, "runSyncCycle executes successfully");
  assert(tickResult.eventsProcessed >= 2, "Processed the 2 enqueued commercial events");

  // 5.2 Verify Heartbeat was recorded
  const latestHeartbeat = await CommercialRepository.getLatestHeartbeat();
  assert(Boolean(latestHeartbeat), "Agent heartbeat recorded in database");
  assert(latestHeartbeat?.machineName === "test-local-worker", "Heartbeat preserves machine name");
  assert(latestHeartbeat?.monthlySpendUsd! >= 0, "Heartbeat reports monthlySpendUsd");

  // 5.3 Verify Zero Automatic Email Dispatch: All proposals are PENDING
  const pendingApprovals = await CommercialRepository.getPendingApprovals();
  assert(pendingApprovals.length > 0, "Agent generated pending approvals for human review");

  for (const app of pendingApprovals) {
    assert(app.status === "PENDING", `Approval ${app.id} is strictly in status 'PENDING'`);
    assert(
      app.actionType === "EMAIL_DISPATCH" || app.actionType === "SALES_PROPOSAL",
      `Approval ${app.id} has valid commercial actionType`
    );
    assert(
      Boolean(app.payloadJson?.to || app.payloadJson?.recipient || app.payloadJson?.targetEmail),
      `Approval ${app.id} includes recipient metadata in payloadJson`
    );
  }

  // 5.4 Verify Agent Execution Logs
  const recentLogs = await CommercialRepository.listRecentLogs(20);
  assert(recentLogs.length >= 2, "Agent execution logs recorded in database");

  const salesLog = recentLogs.find((l) => l.agentName === "sales-assist");
  assert(Boolean(salesLog), "Recorded log for sales-assist execution");
  assert(salesLog?.thinkingLevel === "low", "sales-assist log recorded thinkingLevel 'low'");
  assert(salesLog?.costUsd! > 0, "sales-assist log calculated positive costUsd");

  const aeLog = recentLogs.find((l) => l.agentName === "inside-sales-ae");
  assert(Boolean(aeLog), "Recorded log for inside-sales-ae execution");
  assert(aeLog?.thinkingLevel === "medium", "inside-sales-ae log recorded thinkingLevel 'medium'");

  // 5.5 Verify Unprocessed Events queue is cleared
  const remainingEvents = await CommercialRepository.getUnprocessedEvents(50);
  assert(
    remainingEvents.length === 0,
    "Events marked as processed by agent (unprocessed queue is empty)"
  );

  // 5.6 Rejection of invalid agent secret in orchestrator sync
  const unauthorizedOrchestrator = new LocalAgentOrchestrator({
    agentSecret: "wrong_secret_key",
    machineName: "rogue-worker",
    mockMode: true,
    syncHandler: async (payload, headers) => {
      const req = new NextRequest("http://localhost:3000/api/admin/agent-sync", {
        method: "POST",
        headers: headers as any,
        body: JSON.stringify(payload),
      });
      const res = await agentSyncPostHandler(req);
      const json = await res.json();
      return { status: res.status, data: json };
    },
  });

  const unauthorizedTick = await unauthorizedOrchestrator.runSyncCycle();
  assert(
    unauthorizedTick.success === false && unauthorizedTick.httpStatus === 401,
    "Orchestrator handles HTTP 401 Unauthorized cleanly when secret key is rejected"
  );

  // 5.7 Verify executeA2AChain executes full multi-agent cascading workflow
  const a2aChainResults = await orchestrator.executeA2AChain(
    "data-analyst",
    "Evaluate signup velocity and diagnose drop-offs",
    { totalSignups: 40, activeCreators: 12 }
  );

  assert(a2aChainResults.length >= 3, "executeA2AChain executes cascading multi-agent workflow (>= 3 stages)");
  assert(a2aChainResults[0].agentName === "data-analyst", "A2A stage 1 is 'data-analyst'");
  assert(a2aChainResults[0].thinkingLevel === "low", "A2A stage 1 uses thinkingLevel 'low'");
  assert(a2aChainResults[1].agentName === "growth-pm", "A2A stage 2 is 'growth-pm'");
  assert(a2aChainResults[1].thinkingLevel === "medium", "A2A stage 2 uses thinkingLevel 'medium'");
  assert(
    a2aChainResults[1].previousInteractionId === a2aChainResults[0].interactionId,
    "A2A stage 2 receives previousInteractionId from stage 1"
  );
  assert(a2aChainResults[2].agentName === "inside-sales-ae", "A2A stage 3 is 'inside-sales-ae'");
  assert(a2aChainResults[2].thinkingLevel === "medium", "A2A stage 3 uses thinkingLevel 'medium'");
  assert(
    a2aChainResults[2].previousInteractionId === a2aChainResults[1].interactionId,
    "A2A stage 3 receives previousInteractionId from stage 2"
  );
  assert(
    a2aChainResults[2].status === "AWAITING_APPROVAL",
    "A2A stage 3 proposal is held in 'AWAITING_APPROVAL'"
  );

  // 5.8 Verify Approval Payload Nodemailer format (html & text)
  for (const app of pendingApprovals) {
    assert(
      Boolean(app.payloadJson?.html || app.payloadJson?.bodyHtml),
      `Approval ${app.id} includes html payload for Nodemailer rendering`
    );
    assert(
      Boolean(app.payloadJson?.text || app.payloadJson?.bodyText || app.payloadJson?.body),
      `Approval ${app.id} includes text payload for Nodemailer fallback`
    );
  }

  // --------------------------------------------------------------------------
  // [6] CLI & Daemon Graceful Shutdown
  // --------------------------------------------------------------------------
  console.log("\n[6] Testing CLI Daemon Entrypoint & Shutdown Signals...");

  const { AgentDaemon } = await import("../local-agent-server/src/index");
  assert(typeof AgentDaemon === "function", "AgentDaemon class is exported from index.ts");

  const daemon = new AgentDaemon({
    agentSecret: TEST_SECRET,
    machineName: "daemon-test-worker",
    syncIntervalMs: 100000, // Long interval to prevent auto-tick in test
    mockMode: true,
  });

  assert(daemon.isRunning() === false, "Daemon is initially stopped");
  daemon.start();
  assert(daemon.isRunning() === true, "Daemon enters running state after start()");
  daemon.stop();
  assert(daemon.isRunning() === false, "Daemon cleans up interval and stops gracefully");

  // --------------------------------------------------------------------------
  // Summary
  // --------------------------------------------------------------------------
  console.log("\n==================================================================");
  console.log(`🎯 STEP 04 TEST SUITE SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runStep04TestSuite().catch((err) => {
  console.error("💥 Unhandled Error in Step 04 Test Suite:", err);
  process.exit(1);
});
