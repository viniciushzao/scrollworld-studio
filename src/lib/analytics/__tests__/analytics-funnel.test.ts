/**
 * Automated Test Suite for Product Analytics & Funnel Tracking
 * Validates:
 * 1. Event Ingestion, Zod Schema Validation & First-Party Persistence
 * 2. Wizard Completion Rate & Step-by-Step Drop-Off Rate Aggregation
 * 3. Time To First Render (TTFR) precision latency metrics & percentiles
 * 4. PII Scrubbing (Password, Token, Credit Card, Email sanitization & Immutability)
 * 5. Autonomous Fallback without external PostHog/Mixpanel keys
 * 6. External Dispatcher forwarding when credentials are configured
 * 7. Rate Limiting defense against ingestion flood attacks (HTTP 429)
 * 8. API Route Handlers (/api/analytics/events & /api/analytics/funnel)
 * 9. Client Tracker singleton, Session Generation & Do Not Track (DNT) compliance
 */

import { NextRequest } from "next/server";
import { POST as eventsHandler } from "@/app/api/analytics/events/route";
import { GET as funnelHandler } from "@/app/api/analytics/funnel/route";
import { AnalyticsRepository } from "@/lib/db/repository";
import { sanitizePII } from "../pii-sanitizer";
import { calculateFunnelMetrics } from "../funnel-calculator";
import { dispatchToExternalProviders } from "../server-dispatcher";
import { AnalyticsTracker, analyticsTracker } from "../tracker";
import { checkRateLimit, resetRateLimit, RateLimitPresets } from "@/lib/security/rate-limit";
import { AnalyticsEventRecord } from "../types";

async function runAnalyticsTestSuite() {
  console.log("==================================================");
  console.log("📊 SCROLLWORLD PRODUCT ANALYTICS & FUNNEL TEST SUITE");
  console.log("==================================================");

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

  // Clear repository before tests
  await AnalyticsRepository.clearEvents();

  // -------------------------------------------------------------
  // [1] PII Sanitization & Data Protection
  // -------------------------------------------------------------
  console.log("\n[1] Testing PII Sanitizer & Immutability...");

  const rawSensitivePayload = {
    user: "creator_test",
    email: "creator.jane@scrollworld.studio",
    password: "super_secret_password_123",
    authToken: "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummy.sig",
    apiKey: "dummy_mock_api_key_test_value_12345",
    billing: {
      cardNumber: "4532 0150 9999 1234",
      cvv: "888",
      stripeSecret: "dummy_mock_stripe_secret_value_12345",
    },
    metadata: {
      notes: "Customer card is 4532015099991234 and email is john.doe@example.com",
    },
    // AI Generation usage metrics (must NOT be redacted)
    tokenCount: 450,
    totalTokens: 1200,
    // False positive trap words (must NOT be redacted)
    monkey: "primate",
    spinSpeed: 3.5,
    // Sensitive PIN (must be redacted)
    pinCode: "9988",
  };

  const originalCopy = JSON.parse(JSON.stringify(rawSensitivePayload));
  const sanitized = sanitizePII(rawSensitivePayload);

  assert(
    sanitized.password === "[REDACTED]",
    "Password field masked to [REDACTED]"
  );
  assert(
    sanitized.authToken === "[REDACTED]",
    "AuthToken field masked to [REDACTED]"
  );
  assert(
    sanitized.apiKey === "[REDACTED]",
    "API Key field masked to [REDACTED]"
  );
  assert(
    sanitized.billing.cardNumber === "[REDACTED]",
    "Credit card number key masked to [REDACTED]"
  );
  assert(
    sanitized.billing.cvv === "[REDACTED]",
    "CVV key masked to [REDACTED]"
  );
  assert(
    sanitized.billing.stripeSecret === "[REDACTED]",
    "Stripe secret key masked to [REDACTED]"
  );
  assert(
    sanitized.pinCode === "[REDACTED]",
    "Pin code field masked to [REDACTED]"
  );
  assert(
    sanitized.tokenCount === 450 && sanitized.totalTokens === 1200,
    "AI resource tokenCount and totalTokens metrics preserved as numbers"
  );
  assert(
    sanitized.monkey === "primate" && sanitized.spinSpeed === 3.5,
    "Non-sensitive keys (monkey, spinSpeed) not falsely redacted"
  );
  assert(
    !sanitized.metadata.notes.includes("4532015099991234"),
    "Inline credit card string redacted inside freeform text"
  );
  assert(
    sanitized.email.includes("c***e@scrollworld.studio"),
    `Email user is masked preserving domain: got ${sanitized.email}`
  );
  assert(
    JSON.stringify(rawSensitivePayload) === JSON.stringify(originalCopy),
    "Input object was NOT mutated (Immutability guarantee preserved)"
  );

  // -------------------------------------------------------------
  // [2] Autonomous Fallback Without PostHog/Mixpanel Keys
  // -------------------------------------------------------------
  console.log("\n[2] Testing Autonomous Fallback (No External Keys)...");

  // Temporarily unset env vars
  const origPosthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  const origMixpanelToken = process.env.NEXT_PUBLIC_MIXPANEL_TOKEN;
  delete process.env.NEXT_PUBLIC_POSTHOG_KEY;
  delete process.env.POSTHOG_KEY;
  delete process.env.NEXT_PUBLIC_MIXPANEL_TOKEN;
  delete process.env.MIXPANEL_TOKEN;

  const fallbackResult = await dispatchToExternalProviders({
    eventName: "wizard_started",
    distinctId: "user_test_123",
    properties: { step: 1 },
  });

  assert(
    fallbackResult.posthog?.skipped === true,
    "PostHog gracefully skipped without crash when key is missing"
  );
  assert(
    fallbackResult.mixpanel?.skipped === true,
    "Mixpanel gracefully skipped without crash when token is missing"
  );

  // Test with configured dummy keys and mocked fetch
  console.log("\n[2.1] Testing External Dispatcher with Configured Keys...");
  process.env.NEXT_PUBLIC_POSTHOG_KEY = "phc_mock_test_key_12345";
  process.env.NEXT_PUBLIC_MIXPANEL_TOKEN = "mp_mock_token_67890";

  const originalFetch = globalThis.fetch;
  let posthogFetched = false;
  let mixpanelFetched = false;

  globalThis.fetch = (async (url: any, options: any) => {
    const urlStr = url.toString();
    if (urlStr.includes("posthog") || urlStr.includes("/capture/")) {
      posthogFetched = true;
      return new Response(JSON.stringify({ status: 1 }), { status: 200 });
    }
    if (urlStr.includes("mixpanel")) {
      mixpanelFetched = true;
      return new Response("1", { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as any;

  const externalResult = await dispatchToExternalProviders({
    eventName: "wizard_completed",
    distinctId: "usr_mock_1",
    properties: { totalDurationMs: 4200 },
  });

  assert(
    posthogFetched && externalResult.posthog?.success === true,
    "Dispatched event payload to PostHog HTTP endpoint"
  );
  assert(
    mixpanelFetched && externalResult.mixpanel?.success === true,
    "Dispatched event payload to Mixpanel HTTP endpoint"
  );

  // Test Mixpanel returning HTTP 200 with "0" rejection
  globalThis.fetch = (async (url: any) => {
    const urlStr = url.toString();
    if (urlStr.includes("mixpanel")) {
      return new Response("0", { status: 200 });
    }
    return new Response(JSON.stringify({ status: 1 }), { status: 200 });
  }) as any;

  const rejectedResult = await dispatchToExternalProviders({
    eventName: "wizard_abandoned",
    distinctId: "usr_mock_rejected",
    properties: { step: 2 },
  });

  assert(
    rejectedResult.mixpanel?.success === false &&
      rejectedResult.mixpanel?.error?.includes("Mixpanel rejected payload") === true,
    "Mixpanel HTTP 200 with body '0' correctly detected and flagged as rejection"
  );

  // Restore fetch and unset keys
  globalThis.fetch = originalFetch;
  if (origPosthogKey) process.env.NEXT_PUBLIC_POSTHOG_KEY = origPosthogKey;
  else delete process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (origMixpanelToken) process.env.NEXT_PUBLIC_MIXPANEL_TOKEN = origMixpanelToken;
  else delete process.env.NEXT_PUBLIC_MIXPANEL_TOKEN;

  // -------------------------------------------------------------
  // [3] Event Ingestion & API Route Validation
  // -------------------------------------------------------------
  console.log("\n[3] Testing Ingestion Route (/api/analytics/events)...");

  // 3.1 Invalid JSON payload -> 400
  const badJsonReq = new NextRequest("http://localhost:3000/api/analytics/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "INVALID_JSON_BODY{{{",
  });
  const badJsonRes = await eventsHandler(badJsonReq);
  assert(
    badJsonRes.status === 400,
    `Malformed JSON rejected with HTTP 400 (got: ${badJsonRes.status})`
  );

  // 3.2 Missing eventName -> 400 validation error
  const invalidPayloadReq = new NextRequest("http://localhost:3000/api/analytics/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ properties: { foo: "bar" } }),
  });
  const invalidPayloadRes = await eventsHandler(invalidPayloadReq);
  assert(
    invalidPayloadRes.status === 400,
    `Payload missing eventName rejected with HTTP 400 (got: ${invalidPayloadRes.status})`
  );

  // 3.3 Valid event ingestion -> 201 Created
  const validEventReq = new NextRequest("http://localhost:3000/api/analytics/events", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": "192.168.1.100",
      "user-agent": "ScrollWorld-TestAgent/1.0",
    },
    body: JSON.stringify({
      eventName: "wizard_started",
      projectId: "proj_unit_test",
      userId: "usr_alice",
      sessionId: "sess_unit_test_100",
      properties: { creationMode: "prompt" },
    }),
  });
  const validEventRes = await eventsHandler(validEventReq);
  const validEventJson = await validEventRes.json();
  assert(
    validEventRes.status === 201 && validEventJson.success === true,
    `Valid analytics event accepted with HTTP 201 and eventId: ${validEventJson.eventId}`
  );

  // Verify persistence in repository
  const storedEvents = await AnalyticsRepository.getEvents({ sessionId: "sess_unit_test_100" });
  assert(
    storedEvents.length === 1 && storedEvents[0].eventType === "wizard_started",
    `Event persisted and retrieved from repository (stored count: ${storedEvents.length})`
  );

  // -------------------------------------------------------------
  // [4] Rate Limiting Protection (HTTP 429)
  // -------------------------------------------------------------
  console.log("\n[4] Testing Analytics Ingestion Rate Limiting...");

  const testIp = "203.0.113.195";
  resetRateLimit(testIp, RateLimitPresets.ANALYTICS_INGESTION.prefix);

  // Consume up to limit (120 requests)
  for (let i = 0; i < 120; i++) {
    await checkRateLimit(testIp, RateLimitPresets.ANALYTICS_INGESTION);
  }

  // Next request exceeds rate limit
  const rateLimitedReq = new NextRequest("http://localhost:3000/api/analytics/events", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": testIp,
    },
    body: JSON.stringify({ eventName: "spam_event" }),
  });
  const rateLimitedRes = await eventsHandler(rateLimitedReq);
  assert(
    rateLimitedRes.status === 429,
    `Exceeded requests blocked with HTTP 429 (got: ${rateLimitedRes.status})`
  );
  assert(
    rateLimitedRes.headers.get("retry-after") !== null,
    `HTTP 429 response contains Retry-After header: ${rateLimitedRes.headers.get("retry-after")}s`
  );

  // Reset rate limit for test IP
  resetRateLimit(testIp, RateLimitPresets.ANALYTICS_INGESTION.prefix);

  // -------------------------------------------------------------
  // [5] Wizard Completion & Step Drop-Off Rate Aggregation
  // -------------------------------------------------------------
  console.log("\n[5] Testing Wizard Funnel Calculation & Drop-Off Rates...");

  // Build a controlled dataset of 100 sessions:
  // - 100 sessions start (wizard_started)
  // - Step 1: 100 view, 80 complete (20 drop off at step 1)
  // - Step 2: 80 view, 60 complete (20 drop off at step 2)
  // - Step 3: 60 view, 45 complete (15 drop off at step 3)
  // - Step 4: 45 view, 40 complete (5 drop off during generation)
  // - 40 completed (wizard_completed)
  const mockFunnelEvents: AnalyticsEventRecord[] = [];

  for (let i = 1; i <= 100; i++) {
    const sessId = `sess_funnel_${i}`;
    const baseTime = new Date(Date.now() - (100 - i) * 60000);

    // All 100 start
    mockFunnelEvents.push({
      id: `ev_start_${i}`,
      sessionId: sessId,
      eventType: "wizard_started",
      createdAt: baseTime,
    });

    // Step 1 viewed by all
    mockFunnelEvents.push({
      id: `ev_s1_v_${i}`,
      sessionId: sessId,
      eventType: "wizard_step_viewed",
      eventData: { step: 1, stepName: "creative_vision" },
      createdAt: baseTime,
    });

    if (i <= 80) {
      // 80 complete Step 1
      mockFunnelEvents.push({
        id: `ev_s1_c_${i}`,
        sessionId: sessId,
        eventType: "wizard_step_completed",
        eventData: { step: 1, stepName: "creative_vision", stepDurationMs: 12000 },
        createdAt: baseTime,
      });

      // 80 view Step 2
      mockFunnelEvents.push({
        id: `ev_s2_v_${i}`,
        sessionId: sessId,
        eventType: "wizard_step_viewed",
        eventData: { step: 2, stepName: "art_style" },
        createdAt: baseTime,
      });
    } else {
      // 20 abandon at Step 1
      mockFunnelEvents.push({
        id: `ev_s1_a_${i}`,
        sessionId: sessId,
        eventType: "wizard_abandoned",
        eventData: { step: 1, stepName: "creative_vision", stepDurationMs: 8000 },
        createdAt: baseTime,
      });
    }

    if (i <= 60) {
      // 60 complete Step 2
      mockFunnelEvents.push({
        id: `ev_s2_c_${i}`,
        sessionId: sessId,
        eventType: "wizard_step_completed",
        eventData: { step: 2, stepName: "art_style", stepDurationMs: 7000 },
        createdAt: baseTime,
      });

      // 60 view Step 3
      mockFunnelEvents.push({
        id: `ev_s3_v_${i}`,
        sessionId: sessId,
        eventType: "wizard_step_viewed",
        eventData: { step: 3, stepName: "camera_motion" },
        createdAt: baseTime,
      });
    } else if (i <= 80) {
      // 20 abandon at Step 2
      mockFunnelEvents.push({
        id: `ev_s2_a_${i}`,
        sessionId: sessId,
        eventType: "wizard_abandoned",
        eventData: { step: 2, stepName: "art_style", stepDurationMs: 5000 },
        createdAt: baseTime,
      });
    }

    if (i <= 45) {
      // 45 complete Step 3
      mockFunnelEvents.push({
        id: `ev_s3_c_${i}`,
        sessionId: sessId,
        eventType: "wizard_step_completed",
        eventData: { step: 3, stepName: "camera_motion", stepDurationMs: 9000 },
        createdAt: baseTime,
      });

      // 45 view Step 4 (Generation)
      mockFunnelEvents.push({
        id: `ev_s4_v_${i}`,
        sessionId: sessId,
        eventType: "wizard_step_viewed",
        eventData: { step: 4, stepName: "generation" },
        createdAt: baseTime,
      });
    } else if (i <= 60) {
      // 15 abandon at Step 3
      mockFunnelEvents.push({
        id: `ev_s3_a_${i}`,
        sessionId: sessId,
        eventType: "wizard_abandoned",
        eventData: { step: 3, stepName: "camera_motion", stepDurationMs: 6000 },
        createdAt: baseTime,
      });
    }

    if (i <= 40) {
      // 40 complete Generation and Wizard
      mockFunnelEvents.push({
        id: `ev_s4_c_${i}`,
        sessionId: sessId,
        eventType: "wizard_step_completed",
        eventData: { step: 4, stepName: "generation", stepDurationMs: 14000 },
        createdAt: baseTime,
      });
      mockFunnelEvents.push({
        id: `ev_w_done_${i}`,
        sessionId: sessId,
        eventType: "wizard_completed",
        eventData: { totalDurationMs: 42000 },
        createdAt: baseTime,
      });
    } else if (i <= 45) {
      // 5 fail or abandon at Generation
      mockFunnelEvents.push({
        id: `ev_s4_a_${i}`,
        sessionId: sessId,
        eventType: "wizard_abandoned",
        eventData: { step: 4, stepName: "generation", stepDurationMs: 10000 },
        createdAt: baseTime,
      });
    }
  }

  const funnelReport = calculateFunnelMetrics(mockFunnelEvents);

  assert(
    funnelReport.wizard.started === 100,
    `Total wizard started is 100 (got: ${funnelReport.wizard.started})`
  );
  assert(
    funnelReport.wizard.completed === 40,
    `Total wizard completed is 40 (got: ${funnelReport.wizard.completed})`
  );
  assert(
    funnelReport.wizard.completionRatePct === 40.0,
    `Wizard completion rate is exactly 40.0% (got: ${funnelReport.wizard.completionRatePct}%)`
  );
  assert(
    funnelReport.wizard.dropOffRatePct === 60.0,
    `Wizard global drop-off rate is exactly 60.0% (got: ${funnelReport.wizard.dropOffRatePct}%)`
  );
  assert(
    funnelReport.wizard.averageCompletionTimeMs === 42000,
    `Average wizard completion time is 42000ms (got: ${funnelReport.wizard.averageCompletionTimeMs}ms)`
  );

  // Step 1: 100 views, 80 completions -> 20 drop-offs (20.0%)
  const s1 = funnelReport.wizard.steps.find((s) => s.step === 1)!;
  assert(
    s1.views === 100 && s1.completions === 80 && s1.dropOffs === 20 && s1.dropOffRatePct === 20.0,
    `Step 1 (Vision) drop-off: 20/100 = 20.0% (got: ${s1.dropOffRatePct}%)`
  );
  assert(
    s1.averageDurationMs === 12000,
    `Step 1 average duration: 12000ms (got: ${s1.averageDurationMs}ms)`
  );

  // Step 2: 80 views, 60 completions -> 20 drop-offs (25.0%)
  const s2 = funnelReport.wizard.steps.find((s) => s.step === 2)!;
  assert(
    s2.views === 80 && s2.completions === 60 && s2.dropOffs === 20 && s2.dropOffRatePct === 25.0,
    `Step 2 (Art Style) drop-off: 20/80 = 25.0% (got: ${s2.dropOffRatePct}%)`
  );

  // Step 3: 60 views, 45 completions -> 15 drop-offs (25.0%)
  const s3 = funnelReport.wizard.steps.find((s) => s.step === 3)!;
  assert(
    s3.views === 60 && s3.completions === 45 && s3.dropOffs === 15 && s3.dropOffRatePct === 25.0,
    `Step 3 (Camera Motion) drop-off: 15/60 = 25.0% (got: ${s3.dropOffRatePct}%)`
  );

  // Step 4: 45 views, 40 completions -> 5 drop-offs (11.1%)
  const s4 = funnelReport.wizard.steps.find((s) => s.step === 4)!;
  assert(
    s4.views === 45 && s4.completions === 40 && s4.dropOffs === 5 && s4.dropOffRatePct === 11.1,
    `Step 4 (Generation) drop-off: 5/45 = 11.1% (got: ${s4.dropOffRatePct}%)`
  );

  // Test Period Filtering (e.g., 24h cutoff filtering)
  const oldDate = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000); // 15 days ago
  const recentDate = new Date(Date.now() - 2 * 60 * 60 * 1000); // 2 hours ago
  const periodTestEvents: AnalyticsEventRecord[] = [
    {
      id: "ev_old_start",
      eventType: "wizard_started",
      createdAt: oldDate,
    },
    {
      id: "ev_recent_start",
      eventType: "wizard_started",
      createdAt: recentDate,
    },
    {
      id: "ev_recent_done",
      eventType: "wizard_completed",
      eventData: { totalDurationMs: 30000 },
      createdAt: recentDate,
    },
  ];

  const report24h = calculateFunnelMetrics(periodTestEvents, "24h");
  assert(
    report24h.wizard.started === 1 && report24h.wizard.completed === 1,
    `Period filtering '24h' strictly excludes events older than 24h (started: ${report24h.wizard.started})`
  );
  assert(
    report24h.wizard.completionRatePct === 100.0,
    `24h completion rate is 100.0% (got: ${report24h.wizard.completionRatePct}%)`
  );

  const reportAll = calculateFunnelMetrics(periodTestEvents, "all");
  assert(
    reportAll.wizard.started === 2 && reportAll.wizard.completed === 1,
    `Period 'all' includes both historical and recent events (started: ${reportAll.wizard.started})`
  );

  // -------------------------------------------------------------
  // [6] Time To First Render (TTFR) Precision Latency Metrics
  // -------------------------------------------------------------
  console.log("\n[6] Testing Time To First Render (TTFR) Calculation...");

  const ttfrTestEvents: AnalyticsEventRecord[] = [
    {
      id: "ev_ttfr_1",
      eventType: "time_to_first_render",
      eventData: { ttfrMs: 2100, projectId: "p1" },
      createdAt: new Date(),
    },
    {
      id: "ev_ttfr_2",
      eventType: "time_to_first_render",
      eventData: { ttfrMs: 3500, projectId: "p2" },
      createdAt: new Date(),
    },
    {
      id: "ev_ttfr_3",
      eventType: "time_to_first_render",
      eventData: { ttfrMs: 4200, projectId: "p3" },
      createdAt: new Date(),
    },
    {
      id: "ev_ttfr_4",
      eventType: "time_to_first_render",
      eventData: { ttfrMs: 6800, projectId: "p4" },
      createdAt: new Date(),
    },
    {
      id: "ev_ttfr_5",
      eventType: "time_to_first_render",
      eventData: { ttfrMs: 10000, projectId: "p5" },
      createdAt: new Date(),
    },
  ];

  const ttfrReport = calculateFunnelMetrics(ttfrTestEvents);
  const perf = ttfrReport.renderPerformance;

  assert(
    perf.totalMeasurements === 5,
    `Total TTFR measurements recorded: 5 (got: ${perf.totalMeasurements})`
  );
  assert(
    perf.averageTtfrMs === 5320 && perf.averageTtfrSeconds === 5.32,
    `Average TTFR is 5320ms / 5.32s (got: ${perf.averageTtfrSeconds}s)`
  );
  assert(
    perf.medianTtfrSeconds === 4.2,
    `Median TTFR (p50) is 4.20s (got: ${perf.medianTtfrSeconds}s)`
  );
  assert(
    perf.p95TtfrSeconds === 10.0,
    `95th percentile TTFR (p95) is 10.0s (got: ${perf.p95TtfrSeconds}s)`
  );
  assert(
    perf.minTtfrSeconds === 2.1,
    `Min TTFR is 2.10s (got: ${perf.minTtfrSeconds}s)`
  );
  assert(
    perf.maxTtfrSeconds === 10.0,
    `Max TTFR is 10.0s (got: ${perf.maxTtfrSeconds}s)`
  );

  // -------------------------------------------------------------
  // [7] Funnel Query Endpoint (/api/analytics/funnel)
  // -------------------------------------------------------------
  console.log("\n[7] Testing Funnel Endpoint (/api/analytics/funnel)...");

  // Ingest events into repository
  await AnalyticsRepository.clearEvents();
  for (const ev of mockFunnelEvents.slice(0, 30)) {
    await AnalyticsRepository.trackEvent({
      sessionId: ev.sessionId || undefined,
      eventType: ev.eventType,
      eventData: ev.eventData,
    });
  }

  const unauthFunnelReq = new NextRequest("http://localhost:3000/api/analytics/funnel?period=7d", {
    method: "GET",
  });
  const unauthFunnelRes = await funnelHandler(unauthFunnelReq);
  assert(
    unauthFunnelRes.status === 401 || unauthFunnelRes.status === 403,
    `Unauthenticated Funnel API request is rejected with ${unauthFunnelRes.status} (RBAC enforced)`
  );

  const funnelApiReq = new NextRequest("http://localhost:3000/api/analytics/funnel?period=7d", {
    method: "GET",
    headers: {
      "x-user-id": "usr_admin_analytics",
      "x-user-role": "ADMIN",
      "x-user-email": "admin@scrollworld.studio",
    },
  });
  const funnelApiRes = await funnelHandler(funnelApiReq);
  const funnelApiJson = await funnelApiRes.json();

  assert(
    funnelApiRes.status === 200 && funnelApiJson.success === true,
    `Authenticated ADMIN Funnel API responded with HTTP 200 and success flag`
  );
  assert(
    funnelApiJson.data.wizard !== undefined && Array.isArray(funnelApiJson.data.wizard.steps),
    "Funnel response contains consolidated wizard funnel structure and steps"
  );

  // -------------------------------------------------------------
  // [8] Client Tracker, Session Lifecycle & Do Not Track (DNT)
  // -------------------------------------------------------------
  console.log("\n[8] Testing Client Tracker, Sessions & DNT Compliance...");

  const tracker = new AnalyticsTracker({ endpoint: "/api/analytics/events", respectDoNotTrack: true });
  const sessId1 = tracker.getSessionId();
  const sessId2 = tracker.getSessionId();
  assert(
    sessId1.startsWith("sess_") && sessId1 === sessId2,
    `Session ID is persistent across subsequent calls: ${sessId1}`
  );

  const anonId1 = tracker.getAnonymousId();
  const anonId2 = tracker.getAnonymousId();
  assert(
    anonId1.startsWith("anon_") && anonId1 === anonId2,
    `Anonymous ID is persistent across subsequent calls: ${anonId1}`
  );

  // Identify user
  tracker.identify("user_vip_42", { plan: "pro" });
  tracker.reset();
  const newSessId = tracker.getSessionId();
  assert(
    newSessId !== sessId1,
    `Calling reset() refreshes session ID (old: ${sessId1}, new: ${newSessId})`
  );

  // Do Not Track compliance (DNT=1)
  const dntTracker = new AnalyticsTracker({ respectDoNotTrack: true });
  (globalThis as any).doNotTrack = "1";
  const dntBlocked = await dntTracker.track("page_view", { path: "/secret" });
  assert(
    dntBlocked === false,
    "Tracker strictly honors Do Not Track (DNT=1) and drops telemetry transmission"
  );

  // Do Not Track compliance (DNT='yes' standard)
  (globalThis as any).doNotTrack = "yes";
  const dntYesBlocked = await dntTracker.track("page_view", { path: "/secret2" });
  assert(
    dntYesBlocked === false,
    "Tracker strictly honors Do Not Track (DNT='yes') and drops telemetry transmission"
  );
  delete (globalThis as any).doNotTrack;

  // TTFR Client Deduplication per project render
  const ttfrTracker = new AnalyticsTracker({ endpoint: "/api/analytics/events", respectDoNotTrack: false });
  const firstTtfr = await ttfrTracker.trackTimeToFirstRender({
    projectId: "proj_dedup_test",
    ttfrMs: 3400,
  });
  const duplicateTtfr = await ttfrTracker.trackTimeToFirstRender({
    projectId: "proj_dedup_test",
    ttfrMs: 3400,
  });
  assert(
    firstTtfr === true && duplicateTtfr === false,
    "Tracker prevents duplicate TTFR recordings for the same project render"
  );

  // -------------------------------------------------------------
  // Test Summary
  // -------------------------------------------------------------
  console.log("\n==================================================");
  console.log(`🎯 ANALYTICS TEST SUITE SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runAnalyticsTestSuite().catch((err) => {
  console.error("Test execution encountered an unhandled error:", err);
  process.exit(1);
});
