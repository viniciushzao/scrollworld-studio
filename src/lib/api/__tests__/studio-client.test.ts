/**
 * StudioClient Comprehensive Test Suite
 * Validates:
 * 1. Data Mappers (DB <-> Studio Project bidirectional translation)
 * 2. Local-first Storage Persistence & State Retrieval
 * 3. Asynchronous Remote Project Sync (PUT / GET / DELETE /api/projects)
 * 4. Non-Blocking Debounced Autosave (800ms) with State Transitions & Coalescing
 * 5. SSE Telemetry Stream Parsing & Stage Mapping
 * 6. Resilient Polling Fallback on SSE Failure / Connection Loss
 * 7. User Credit Balance Querying & Top-Up Operations
 */

import { StudioClient, AutosaveStatus } from "../studio-client";
import { StudioProject, GenerationTelemetryEvent } from "@/lib/types/studio";

// ============================================================================
// [Mocks] Global Browser Environment for Node.js
// ============================================================================

const memoryStorage: Record<string, string> = {};
(global as any).localStorage = {
  getItem: (key: string) => memoryStorage[key] || null,
  setItem: (key: string, value: string) => {
    memoryStorage[key] = value;
  },
  removeItem: (key: string) => {
    delete memoryStorage[key];
  },
  clear: () => {
    Object.keys(memoryStorage).forEach((k) => delete memoryStorage[k]);
  },
};

(global as any).window = {
  localStorage: (global as any).localStorage,
  location: { origin: "https://scrollworld.studio" },
  addEventListener: () => {},
  removeEventListener: () => {},
};

// Mock EventSource
class MockEventSource {
  public url: string;
  public onmessage: ((event: { data: string }) => void) | null = null;
  public onerror: ((error: any) => void) | null = null;
  public isClosed = false;

  constructor(url: string) {
    this.url = url;
    (global as any).__lastEventSourceInstance = this;
  }

  close() {
    this.isClosed = true;
  }

  simulateMessage(data: any) {
    if (this.onmessage && !this.isClosed) {
      this.onmessage({ data: typeof data === "string" ? data : JSON.stringify(data) });
    }
  }

  simulateError(err: any = new Error("SSE Connection Error")) {
    if (this.onerror && !this.isClosed) {
      this.onerror(err);
    }
  }
}

(global as any).EventSource = MockEventSource;

// Mock Fetch Router
type FetchHandler = (url: string, init?: RequestInit) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<any>;
  text: () => Promise<string>;
}>;

let mockFetchHandler: FetchHandler = async (url, init) => {
  return {
    ok: true,
    status: 200,
    json: async () => ({ success: true }),
    text: async () => JSON.stringify({ success: true }),
  };
};

(global as any).fetch = (url: string, init?: RequestInit) => mockFetchHandler(url, init);

// ============================================================================
// [Test Suite Runner]
// ============================================================================

async function runStudioClientSuite() {
  console.log("==================================================");
  console.log("⚡ RUNNING SCROLLWORLD STUDIO CLIENT TEST SUITE");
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

  // --------------------------------------------------------------------------
  // [1] Data Mappers & Formatters
  // --------------------------------------------------------------------------
  console.log("\n[1] Testing Bidirectional Data Mappers (DB <-> Studio)...");

  const mockDBProject = {
    id: "proj-space-odyssey-101",
    title: "Space Odyssey 2026",
    description: "Deep cosmos journey with fluid camera dive",
    artStyle: "cinematic-scifi",
    cameraMotion: "forward-dive",
    aspectRatio: "16:9",
    dampingFactor: 0.15,
    lingerFactor: 0.35,
    scrollSensitivity: 1.2,
    enableAudio: true,
    audioUrl: "https://cdn.example.com/soundtrack.mp3",
    status: "READY",
    createdAt: new Date("2026-08-20T10:00:00Z"),
    updatedAt: new Date("2026-08-20T12:00:00Z"),
    brand: {
      url: "https://spaceodyssey.ai",
      accentColor: "#00f0ff",
      typography: "Plus Jakarta Sans",
    },
    scenes: [
      {
        id: "sc-001",
        order: 0,
        title: "Orbital Launch",
        subtitle: "Earth departure",
        description: "Rocket ascending through stratosphere into starry orbit",
        stillPosterUrl: "/stills/001.webp",
        firstFramePosterUrl: "/stills/001-first.webp",
        lastFramePosterUrl: "/stills/001-last.webp",
        videoDesktopUrl: "/videos/001-desktop.mp4",
        videoMobileUrl: "/videos/001-mobile.mp4",
        diveScrollPx: 1400,
        lingerFactor: 0.3,
        duration: 4.5,
        ctaText: "Explore Trajectory",
        ctaUrl: "https://spaceodyssey.ai/launch",
        tags: ["Space", "Sci-Fi", "4K"],
      },
    ],
  };

  const studioProject = StudioClient.mapDBToStudio(mockDBProject);

  assert(
    studioProject.id === "proj-space-odyssey-101" && studioProject.title === "Space Odyssey 2026",
    "Map DB project id and title accurately"
  );
  assert(
    studioProject.artStyle === "cinematic-scifi" && studioProject.cameraMotion === "forward-dive",
    "Map art style preset and camera motion"
  );
  assert(
    studioProject.settings.dampingFactor === 0.15 &&
      studioProject.settings.enableAudio === true &&
      studioProject.settings.themeColor === "#00f0ff",
    "Map settings (damping, audio, themeColor)"
  );
  assert(
    studioProject.scenes.length === 1 &&
      studioProject.scenes[0].videoDesktopUrl === "/videos/001-desktop.mp4" &&
      studioProject.scenes[0].ctaText === "Explore Trajectory",
    "Map scene attributes, video URLs, and call to action"
  );

  const backToDB = StudioClient.mapStudioToDBPayload(studioProject);
  assert(
    backToDB.title === studioProject.title &&
      backToDB.scenes.length === 1 &&
      backToDB.scenes[0].title === "Orbital Launch" &&
      backToDB.scenes[0].diveScrollPx === 1400,
    "Convert StudioProject back to DB update payload"
  );

  // --------------------------------------------------------------------------
  // [2] Local-First Persistence & State
  // --------------------------------------------------------------------------
  console.log("\n[2] Testing Local Storage Persistence...");

  StudioClient.saveLocalProject(studioProject);
  const localList = StudioClient.getLocalProjects();
  assert(
    localList.some((p) => p.id === studioProject.id),
    "Persist project to localStorage"
  );

  const fetchedById = StudioClient.getProjectById(studioProject.id);
  assert(
    fetchedById !== undefined && fetchedById.title === "Space Odyssey 2026",
    "Retrieve project by ID from local storage"
  );

  StudioClient.removeLocalProject(studioProject.id);
  const afterRemove = StudioClient.getProjectById(studioProject.id);
  assert(afterRemove === undefined, "Remove project cleanly from local storage");

  // --------------------------------------------------------------------------
  // [3] Non-Blocking Autosave with Debounce (800ms)
  // --------------------------------------------------------------------------
  console.log("\n[3] Testing Non-Blocking Autosave (800ms Debounce)...");

  let remoteSyncCount = 0;
  let lastSyncedPayload: any = null;

  mockFetchHandler = async (url: string, init?: RequestInit) => {
    if (url.startsWith("/api/projects/") && init?.method === "PUT") {
      remoteSyncCount++;
      lastSyncedPayload = JSON.parse((init.body as string) || "{}");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            ...mockDBProject,
            title: lastSyncedPayload.title,
          },
        }),
        text: async () => JSON.stringify({ success: true }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: mockDBProject }),
      text: async () => JSON.stringify({ success: true }),
    };
  };

  const statusHistory: AutosaveStatus[] = [];
  const unsubStatus = StudioClient.onAutosaveStatus((st) => statusHistory.push(st));

  const testProject: StudioProject = {
    ...studioProject,
    id: "proj-autosave-test",
    title: "Version 1 - Initial Edit",
  };

  // Immediate local write
  StudioClient.autoSave(testProject, { debounceMs: 150 });
  assert(
    StudioClient.getAutosaveStatus() === "saving",
    "Autosave status immediately transitions to 'saving'"
  );

  const immediateLocal = StudioClient.getProjectById("proj-autosave-test");
  assert(
    immediateLocal?.title === "Version 1 - Initial Edit",
    "Immediate 0ms local storage persistence on autosave call"
  );

  // Rapid edits within debounce window (coalescing)
  StudioClient.autoSave(
    { ...testProject, title: "Version 2 - Rapid Edit" },
    { debounceMs: 150 }
  );
  StudioClient.autoSave(
    { ...testProject, title: "Version 3 - Final Edit" },
    { debounceMs: 150 }
  );

  assert(
    remoteSyncCount === 0,
    "No remote HTTP requests fired immediately during active debouncing"
  );

  // Wait for debounce timer to fire (200ms > 150ms debounce)
  await new Promise((resolve) => setTimeout(resolve, 220));

  assert(
    remoteSyncCount === 1,
    `Coalesced 3 rapid edits into exactly 1 remote HTTP PUT request (Got ${remoteSyncCount})`
  );
  assert(
    lastSyncedPayload.title === "Version 3 - Final Edit",
    "Synced payload contains the latest coalesced edit"
  );
  assert(
    StudioClient.getAutosaveStatus() === "saved" || StudioClient.getAutosaveStatus() === "idle",
    "Autosave status transitioned to 'saved'"
  );

  // Test Flush Autosave
  StudioClient.autoSave(
    { ...testProject, title: "Version 4 - Flush Test" },
    { debounceMs: 1000 }
  );
  await StudioClient.flushAutosave();

  assert(
    remoteSyncCount === 2 && lastSyncedPayload.title === "Version 4 - Flush Test",
    "StudioClient.flushAutosave() immediately executed pending remote sync"
  );

  // Test Cancel Autosave
  StudioClient.autoSave(
    { ...testProject, title: "Version 5 - Cancelled" },
    { debounceMs: 500 }
  );
  StudioClient.cancelAutosave();
  await new Promise((resolve) => setTimeout(resolve, 550));

  assert(
    remoteSyncCount === 2,
    "StudioClient.cancelAutosave() prevented debounced remote sync from executing"
  );

  unsubStatus();

  // --------------------------------------------------------------------------
  // [4] SSE Telemetry Parsing & Stage Mapping
  // --------------------------------------------------------------------------
  console.log("\n[4] Testing SSE Telemetry Parsing & Stage Mapping...");

  const receivedTelemetry: GenerationTelemetryEvent[] = [];
  let completedProjectResult: StudioProject | null = null;

  mockFetchHandler = async (url: string) => {
    if (url === "/api/projects/proj-sse-001") {
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { ...mockDBProject, id: "proj-sse-001" } }),
        text: async () => JSON.stringify({ success: true }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
      text: async () => JSON.stringify({ success: true }),
    };
  };

  const cleanupSSE = StudioClient.subscribeToTelemetry("job-sse-123", "proj-sse-001", {
    onTelemetry: (evt) => receivedTelemetry.push(evt),
    onComplete: (proj) => {
      completedProjectResult = proj;
    },
  });

  const mockES = (global as any).__lastEventSourceInstance as MockEventSource;
  assert(mockES !== undefined, "Instantiated EventSource for SSE subscription");
  assert(mockES.url === "/api/sse/job-sse-123", "Connected to correct SSE URL /api/sse/[jobId]");

  // Simulate Stills stage event
  mockES.simulateMessage({
    stage: "STILLS_GENERATING",
    stageTitle: "Google Gemini Stills Generation",
    progress: 30,
    message: "Rendering 2K keyframes...",
    estimatedCostUsd: 0.25,
    timestamp: Date.now(),
  });

  assert(
    receivedTelemetry.length === 1 &&
      receivedTelemetry[0].step === "gemini_stills" &&
      receivedTelemetry[0].progress === 30,
    "Map STILLS_GENERATING to 'gemini_stills' step with progress 30%"
  );

  // Simulate Dive motion synthesis event
  mockES.simulateMessage({
    stage: "DIVES_GENERATING",
    stageTitle: "Monid Seedance 2.0 Dive Generation",
    progress: 60,
    message: "Generating continuous spatial camera plunge...",
    estimatedCostUsd: 1.5,
    timestamp: Date.now(),
  });

  assert(
    receivedTelemetry.length === 2 &&
      receivedTelemetry[1].step === "monid_seedance_dives" &&
      receivedTelemetry[1].progress === 60,
    "Map DIVES_GENERATING to 'monid_seedance_dives' step with progress 60%"
  );

  // Simulate Transcode event
  mockES.simulateMessage({
    stage: "TRANSCODING",
    stageTitle: "FFmpeg GOP Transcode",
    progress: 90,
    message: "Encoding 60 FPS keyframe interval (GOP=1)...",
    timestamp: Date.now(),
  });

  assert(
    receivedTelemetry.length >= 3 &&
      receivedTelemetry[2]?.step === "ffmpeg_gop_transcode" &&
      receivedTelemetry[2]?.progress === 90,
    "Map TRANSCODING to 'ffmpeg_gop_transcode' step",
    { length: receivedTelemetry.length, item: receivedTelemetry[2] }
  );

  // Simulate Completion event
  mockES.simulateMessage({
    stage: "COMPLETED",
    progress: 100,
    message: "Experience ready for 60 FPS playback!",
  });

  await new Promise((resolve) => setTimeout(resolve, 50));

  assert(
    completedProjectResult !== null &&
      (completedProjectResult as any).id === "proj-sse-001",
    "SSE completion event triggered onComplete callback and resolved project"
  );

  cleanupSSE();

  // --------------------------------------------------------------------------
  // [5] Resilient Polling Fallback on SSE Network Failure
  // --------------------------------------------------------------------------
  console.log("\n[5] Testing Resilient Polling Fallback on SSE Failure...");

  let pollingCallCount = 0;
  let pollingCompleted: boolean = false;

  mockFetchHandler = async (url: string) => {
    if (url === "/api/render/job-polling-failover") {
      pollingCallCount++;
      if (pollingCallCount === 1) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              jobId: "job-polling-failover",
              projectId: "proj-poll-001",
              status: "RUNNING",
              stage: "DIVES_GENERATING",
              progress: 65,
              message: "Generating motion dive clips...",
            },
          }),
          text: async () => JSON.stringify({ success: true }),
        };
      } else {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              jobId: "job-polling-failover",
              projectId: "proj-poll-001",
              status: "COMPLETED",
              stage: "COMPLETED",
              progress: 100,
              message: "Completed via polling!",
            },
          }),
          text: async () => JSON.stringify({ success: true }),
        };
      }
    }
    if (url === "/api/projects/proj-poll-001") {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: { ...mockDBProject, id: "proj-poll-001" },
        }),
        text: async () => JSON.stringify({ success: true }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
      text: async () => JSON.stringify({ success: true }),
    };
  };

  const pollingTelemetryEvents: GenerationTelemetryEvent[] = [];

  const cleanupPolling = StudioClient.subscribeToTelemetry("job-polling-failover", "proj-poll-001", {
    onTelemetry: (e) => pollingTelemetryEvents.push(e),
    onComplete: () => {
      pollingCompleted = true;
    },
    pollingIntervalMs: 50,
  });

  const failoverES = (global as any).__lastEventSourceInstance as MockEventSource;
  // Trigger SSE network crash
  failoverES.simulateError(new Error("SSE Network Drop"));

  // Allow polling loop to run twice
  await new Promise((resolve) => setTimeout(resolve, 160));

  assert(
    pollingCallCount >= 2,
    `Resilient polling fallback queried /api/render/[id] ${pollingCallCount} times after SSE drop`
  );
  assert(
    pollingTelemetryEvents.some((e) => e.progress === 65 && e.step === "monid_seedance_dives"),
    "Polling fallback emitted structured telemetry events"
  );
  assert(
    Boolean(pollingCompleted),
    "Polling fallback detected COMPLETED status and successfully finished job"
  );

  cleanupPolling();

  // --------------------------------------------------------------------------
  // [6] User Credits & Economics Query / Update
  // --------------------------------------------------------------------------
  console.log("\n[6] Testing User Credit Balance & Top-Up...");

  mockFetchHandler = async (url: string, init?: RequestInit) => {
    if (url === "/api/credits" && !init?.method) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: { userId: "usr_alice_01", balanceUsd: 14.5, currency: "USD" },
        }),
        text: async () => JSON.stringify({ success: true }),
      };
    }
    if (url === "/api/credits" && init?.method === "POST") {
      const body = JSON.parse((init.body as string) || "{}");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: { userId: "usr_alice_01", newBalanceUsd: 14.5 + body.amount },
        }),
        text: async () => JSON.stringify({ success: true }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
      text: async () => JSON.stringify({ success: true }),
    };
  };

  const creditData = await StudioClient.getUserCredits();
  assert(
    creditData.balanceUsd === 14.5 && creditData.currency === "USD",
    `Query user credit balance via /api/credits (got $${creditData.balanceUsd})`
  );

  const topUpResult = await StudioClient.topUpCredits(10.0, "Test Top-Up");
  assert(
    topUpResult.success && topUpResult.newBalanceUsd === 24.5,
    `Top up user balance by $10.00 (new balance: $${topUpResult.newBalanceUsd})`
  );

  // --------------------------------------------------------------------------
  // Test Summary
  // --------------------------------------------------------------------------
  console.log("\n==================================================");
  console.log(`🎯 STUDIO CLIENT SUITE SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runStudioClientSuite().catch((err) => {
  console.error("❌ Test suite fatal error:", err);
  process.exit(1);
});
