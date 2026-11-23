/**
 * Monid Seedance 2.0 & Kling 3.0 Failover Test Suite
 * Sprint 3 Validation: REST Client, Dives, Connectors, Polling Backoff, Failover & Cancellation
 */

import {
  MonidApiClient,
  normalizeBaseUrl,
  extractMonidVideoUrl,
  MODEL_SEEDANCE_2_0,
  MODEL_KLING_3_0,
} from "../monid";
import * as fs from "fs";
import * as path from "path";

async function runMonidSeedanceSuite() {
  console.log("==================================================================");
  console.log("🚀 RUNNING SPRINT 3 MONID SEEDANCE 2.0 & AI PIPELINE TEST SUITE");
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

  // Backup original fetch
  const originalFetch = globalThis.fetch;

  try {
    // -----------------------------------------------------------------
    // [1] REST Client Initialization & Base URL Normalization
    // -----------------------------------------------------------------
    console.log("\n[1] Testing REST Client Initialization & Base URL Normalization...");

    assert(
      normalizeBaseUrl("https://api.monid.ai") === "https://api.monid.ai/v1",
      "Append /v1 when baseUrl lacks version path"
    );
    assert(
      normalizeBaseUrl("https://api.monid.ai/v1") === "https://api.monid.ai/v1",
      "Preserve existing /v1 in baseUrl"
    );
    assert(
      normalizeBaseUrl("https://api.monid.ai/v1/") === "https://api.monid.ai/v1",
      "Trim trailing slashes from baseUrl"
    );

    const clientWithKey = new MonidApiClient({
      apiKey: "test_secret_key_123",
      baseUrl: "https://custom.monid.ai",
    });
    assert(
      clientWithKey.isConfigured() === true &&
        clientWithKey.getApiKey() === "test_secret_key_123" &&
        clientWithKey.getBaseUrl() === "https://custom.monid.ai/v1",
      "Client initialized with explicit apiKey and normalized baseUrl"
    );

    const clientNoKey = new MonidApiClient({ apiKey: "" });
    assert(
      clientNoKey.isConfigured() === false,
      "Client without apiKey reports isConfigured() = false"
    );

    // -----------------------------------------------------------------
    // [2] Defensive Video URL Extraction
    // -----------------------------------------------------------------
    console.log("\n[2] Testing Defensive Video URL Parser...");

    const directPayload = { output: { video_url: "https://cdn.monid.ai/seedance/render_01.mp4" } };
    assert(
      extractMonidVideoUrl(directPayload) === "https://cdn.monid.ai/seedance/render_01.mp4",
      "Extract video_url from direct output object"
    );

    const nestedContentPayload = {
      result: {
        content: [
          {
            type: "video",
            url: "https://tos-boe.volces.com/seedance_render_99.mov",
          },
        ],
      },
    };
    assert(
      extractMonidVideoUrl(nestedContentPayload) === "https://tos-boe.volces.com/seedance_render_99.mov",
      "Deeply extract video URL from nested content array"
    );

    const localRelativePayload = { videoUrl: "/generated/videos/seedance_mock_123.mp4" };
    assert(
      extractMonidVideoUrl(localRelativePayload) === "/generated/videos/seedance_mock_123.mp4",
      "Extract local relative generated video path"
    );

    assert(
      extractMonidVideoUrl({ output: { image_url: "https://example.com/photo.png" } }) === null,
      "Return null when no video extension or candidate is present"
    );

    // -----------------------------------------------------------------
    // [3] Seedance 2.0 Dive Generation (Image-to-Video with First Frame)
    // -----------------------------------------------------------------
    console.log("\n[3] Testing Seedance 2.0 Dive Generation (Image-to-Video Conditioning)...");

    let recordedSubmitPayload: any = null;
    let recordedHeaders: any = null;

    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = url.toString();

      if (urlStr.includes("/video/generations") && init?.method === "POST") {
        recordedSubmitPayload = JSON.parse(init.body as string);
        recordedHeaders = init.headers;
        return new Response(
          JSON.stringify({
            id: "task_seedance_dive_001",
            status: "queued",
            model: MODEL_SEEDANCE_2_0,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (urlStr.includes("/video/generations/task_seedance_dive_001")) {
        return new Response(
          JSON.stringify({
            id: "task_seedance_dive_001",
            status: "completed",
            output: {
              video_url: "https://cdn.monid.ai/videos/dive_render_001.mp4",
              model: MODEL_SEEDANCE_2_0,
            },
            cost: { value: 0.28 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (urlStr.includes("dive_render_001.mp4")) {
        return new Response(Buffer.from("mock_mp4_binary_stream_data"), {
          status: 200,
          headers: { "Content-Type": "video/mp4" },
        });
      }

      return new Response("Not found", { status: 404 });
    }) as any;

    const testClient = new MonidApiClient({
      apiKey: "sk_test_seedance_key",
      baseUrl: "https://api.monid.ai/v1",
      initialPollIntervalMs: 50,
      maxPollIntervalMs: 100,
    });

    const diveResult = await testClient.generateDive({
      prompt: "Cinematic camera plunge into futuristic crystal canyon, 60fps",
      startImageUrl: "https://cdn.scrollworld.app/stills/scene_0_still.png",
      quality: "1080p",
      aspectRatio: "16:9",
      durationSeconds: 4,
    });

    assert(
      recordedSubmitPayload?.model === MODEL_SEEDANCE_2_0,
      `Payload specifies model '${MODEL_SEEDANCE_2_0}'`
    );
    assert(
      recordedSubmitPayload?.content?.some(
        (c: any) => c.role === "first_frame" && c.image_url?.url === "https://cdn.scrollworld.app/stills/scene_0_still.png"
      ),
      "Payload includes startImageUrl as 'first_frame' role"
    );
    assert(
      recordedSubmitPayload?.resolution === "1080p" && recordedSubmitPayload?.ratio === "16:9",
      "Payload includes 1080p resolution and 16:9 ratio"
    );
    assert(
      recordedHeaders?.Authorization === "Bearer sk_test_seedance_key",
      "REST request contains Bearer token authorization header"
    );
    assert(
      diveResult.status === "COMPLETED" && diveResult.providerUsed === "seedance-2.0",
      `Dive generation completed with provider '${diveResult.providerUsed}'`
    );
    assert(
      diveResult.videoUrl !== undefined && diveResult.videoUrl.length > 0,
      `Dive generated valid videoUrl: ${diveResult.videoUrl}`
    );

    // -----------------------------------------------------------------
    // [4] Seedance 2.0 Connector Generation (First-and-Last Frame Conditioning)
    // -----------------------------------------------------------------
    console.log("\n[4] Testing Seedance 2.0 Connector Generation (First-and-Last Frame Conditioning)...");

    let connectorSubmitPayload: any = null;

    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = url.toString();

      if (urlStr.includes("/video/generations") && init?.method === "POST") {
        connectorSubmitPayload = JSON.parse(init.body as string);
        return new Response(
          JSON.stringify({
            id: "task_seedance_conn_002",
            status: "queued",
            model: MODEL_SEEDANCE_2_0,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (urlStr.includes("/video/generations/task_seedance_conn_002")) {
        return new Response(
          JSON.stringify({
            id: "task_seedance_conn_002",
            status: "completed",
            output: {
              video_url: "https://cdn.monid.ai/videos/conn_render_002.mp4",
              model: MODEL_SEEDANCE_2_0,
            },
            cost: { value: 0.35 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (urlStr.includes("conn_render_002.mp4")) {
        return new Response(Buffer.from("mock_connector_mp4_binary"), {
          status: 200,
          headers: { "Content-Type": "video/mp4" },
        });
      }

      return new Response("Not found", { status: 404 });
    }) as any;

    // SFS workspace boundary upload
    const dummyFrame = Buffer.from("dummy_png_bytes");
    const sfsResult = await testClient.uploadToSfsWorkspace(dummyFrame, "test_boundary_last.png");
    assert(
      sfsResult.sfsUri === "sfs://frames/test_boundary_last.png" &&
        sfsResult.publicUrl === "/generated/frames/test_boundary_last.png",
      "uploadToSfsWorkspace saves frame buffer and returns valid SFS uri & public url"
    );

    const connectorResult = await testClient.generateConnector({
      prompt: "Match cut forward drift transition between Scene 1 and Scene 2",
      fromImageUrl: "https://cdn.scrollworld.app/frames/scene_0_last.png",
      toImageUrl: "https://cdn.scrollworld.app/frames/scene_1_first.png",
      quality: "1080p",
      durationSeconds: 4,
    });

    assert(
      connectorSubmitPayload?.content?.some(
        (c: any) => c.role === "first_frame" && c.image_url?.url === "https://cdn.scrollworld.app/frames/scene_0_last.png"
      ),
      "Connector payload includes fromImageUrl as 'first_frame'"
    );
    assert(
      connectorSubmitPayload?.content?.some(
        (c: any) => c.role === "last_frame" && c.image_url?.url === "https://cdn.scrollworld.app/frames/scene_1_first.png"
      ),
      "Connector payload includes toImageUrl as 'last_frame'"
    );
    assert(
      connectorResult.status === "COMPLETED",
      "Connector generation finished with status COMPLETED"
    );

    // -----------------------------------------------------------------
    // [5] Asynchronous Polling with Exponential Backoff
    // -----------------------------------------------------------------
    console.log("\n[5] Testing Asynchronous Polling with Exponential Backoff & Progress Events...");

    let pollAttempts = 0;
    const progressEvents: Array<{ percent: number; status: string }> = [];

    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = url.toString();

      if (urlStr.includes("/video/generations/task_polling_test")) {
        pollAttempts++;
        if (pollAttempts === 1) {
          return new Response(
            JSON.stringify({ id: "task_polling_test", status: "queued", progress: 0.1 }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (pollAttempts === 2) {
          return new Response(
            JSON.stringify({ id: "task_polling_test", status: "processing", progress: 0.6 }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify({
            id: "task_polling_test",
            status: "completed",
            progress: 1.0,
            output: {
              video_url: "https://cdn.monid.ai/videos/polled_output.mp4",
              model: MODEL_SEEDANCE_2_0,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (urlStr.includes("polled_output.mp4")) {
        return new Response(Buffer.from("polled_video_data"), {
          status: 200,
          headers: { "Content-Type": "video/mp4" },
        });
      }

      return new Response("Not found", { status: 404 });
    }) as any;

    const pollClient = new MonidApiClient({
      apiKey: "sk_poll_test",
      initialPollIntervalMs: 30,
      maxPollIntervalMs: 100,
      backoffFactor: 1.5,
    });

    const polledStatus = await pollClient.pollTaskStatus("task_polling_test", {
      onProgress: (percent, status) => {
        progressEvents.push({ percent, status });
      },
    });

    assert(
      pollAttempts >= 3,
      `Polling executed across multiple attempts with backoff (total attempts: ${pollAttempts})`
    );
    assert(
      progressEvents.length >= 3,
      `Recorded progress events during polling (events: ${JSON.stringify(progressEvents)})`
    );
    assert(
      polledStatus.status === "COMPLETED" && polledStatus.progressPercent === 100,
      "Final polled task reached 100% COMPLETED state"
    );

    // -----------------------------------------------------------------
    // [6] Graceful Automatic Failover to Kling 3.0 on 429 & 5xx
    // -----------------------------------------------------------------
    console.log("\n[6] Testing Automatic Failover to Kling 3.0 on Rate Limit (429) & Server Errors (5xx)...");

    let attemptsCount = 0;
    let lastUsedModel = "";

    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = url.toString();

      if (urlStr.includes("/video/generations") && init?.method === "POST") {
        attemptsCount++;
        const body = JSON.parse(init.body as string);
        lastUsedModel = body.model;

        // First attempt with Seedance 2.0 returns 429 Rate Limit
        if (body.model === MODEL_SEEDANCE_2_0) {
          return new Response(
            JSON.stringify({ error: "Rate limit exceeded for bytedance/seedance-2.0. Capacity exhausted." }),
            { status: 429, headers: { "Content-Type": "application/json" } }
          );
        }

        // Failover attempt with Kling 3.0 succeeds!
        if (body.model === MODEL_KLING_3_0) {
          return new Response(
            JSON.stringify({
              id: "task_kling_failover_003",
              status: "queued",
              model: MODEL_KLING_3_0,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
      }

      return new Response("Not found", { status: 404 });
    }) as any;

    const failoverSubmission = await testClient.submitVideoTask({
      prompt: "High speed forward flythrough across hyper-detailed cityscape",
      startImageUrl: "https://cdn.scrollworld.app/stills/city.png",
      preferredModel: "seedance-2.0",
    });

    assert(
      failoverSubmission.failoverTriggered === true,
      "failoverTriggered flag is set to true"
    );
    assert(
      failoverSubmission.provider === "kling-3.0" && failoverSubmission.model === MODEL_KLING_3_0,
      `Failover transferred task to Kling 3.0 (${MODEL_KLING_3_0})`
    );
    assert(
      failoverSubmission.failoverReason?.includes("429") === true,
      `failoverReason records HTTP 429 error: '${failoverSubmission.failoverReason}'`
    );

    // -----------------------------------------------------------------
    // [7] Simulated Mock Fallback for Local Dev / Testing
    // -----------------------------------------------------------------
    console.log("\n[7] Testing Simulated Mock Fallback (when MONID_API_KEY is not defined)...");

    // Restore real fetch / unconfigured client
    const unconfiguredClient = new MonidApiClient({ apiKey: "" });

    const mockTask = await unconfiguredClient.submitVideoTask({
      prompt: "Simulated offline test diorama flythrough",
      startImageUrl: "/generated/stills/mock_still.png",
    });

    assert(
      mockTask.taskId.startsWith("mock_monid_"),
      `Simulated task ID generated: ${mockTask.taskId}`
    );

    let mockProgressFired: boolean = false;
    const mockCompleted = await unconfiguredClient.pollTaskStatus(mockTask.taskId, {
      onProgress: (percent, status) => {
        mockProgressFired = true;
      },
    });

    assert(
      mockCompleted.status === "COMPLETED" && Boolean(mockProgressFired),
      "Mock task successfully completed with progress callback"
    );
    assert(
      mockCompleted.videoUrl?.includes(".mp4") === true,
      `Mock video file generated: ${mockCompleted.videoUrl}`
    );

    // Verify local mock video file was created
    const cleanPath = mockCompleted.videoUrl!.replace(/^\/+/, "");
    const localVideoFile = path.join(process.cwd(), "public", cleanPath);
    assert(
      fs.existsSync(localVideoFile),
      `Mock video file exists on disk: ${localVideoFile}`
    );

    // -----------------------------------------------------------------
    // [8] AbortSignal Cancellation Support
    // -----------------------------------------------------------------
    console.log("\n[8] Testing AbortSignal Cancellation Support...");

    const abortController = new AbortController();
    abortController.abort(); // Pre-aborted

    let cancellationCaught = false;
    try {
      await testClient.submitVideoTask(
        { prompt: "Cancelled task prompt" },
        { signal: abortController.signal }
      );
    } catch (err: any) {
      cancellationCaught =
        err.message.includes("cancelled") ||
        err.message.includes("aborted") ||
        err.name === "AbortError";
    }

    assert(
      cancellationCaught === true,
      "submitVideoTask rejects immediately when AbortSignal is already aborted"
    );

    // -----------------------------------------------------------------
    // [9] Health Check & Balance Verification
    // -----------------------------------------------------------------
    console.log("\n[9] Testing Health Check & Balance Endpoint...");

    // 1. Health check with valid balance
    globalThis.fetch = (async (url: string | URL | Request) => {
      const urlStr = url.toString();
      if (urlStr.includes("/wallet/balance") || urlStr.includes("/user/balance")) {
        return new Response(
          JSON.stringify({ balance: 48.50, currency: "USD" }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("Unauthorized", { status: 401 });
    }) as any;

    const healthyStatus = await testClient.checkHealth();
    assert(
      healthyStatus.status === "healthy" &&
        healthyStatus.mode === "rest" &&
        healthyStatus.balanceUsd === 48.50,
      `Health check returns healthy status with $48.50 USD balance (${healthyStatus.message})`
    );

    // 2. Health check in mock mode (no key)
    const mockHealth = await unconfiguredClient.checkHealth();
    assert(
      mockHealth.status === "healthy" && mockHealth.mode === "mock",
      `Unconfigured client returns mock mode health: ${mockHealth.message}`
    );

    // -----------------------------------------------------------------
    // Summary
    // -----------------------------------------------------------------
    console.log("\n==================================================================");
    console.log(`🎯 SPRINT 3 TEST SUMMARY: ${passed} Passed, ${failed} Failed`);
    console.log("==================================================================");

    if (failed > 0) {
      process.exit(1);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
}

runMonidSeedanceSuite().catch((err) => {
  console.error("Sprint 3 Test suite runtime error:", err);
  process.exit(1);
});
