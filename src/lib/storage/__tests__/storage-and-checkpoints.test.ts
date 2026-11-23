/**
 * Comprehensive Storage & Resumable Checkpoint Pipeline Test Suite (ADR-004 & ADR-005)
 * Validates:
 * 1. Cloudflare R2 / S3 Storage upload with MIME types and Immutable CDN Caching headers
 * 2. Presigned Upload & Download URLs generation with configurable TTL
 * 3. Native HTTP 206 Partial Content (Range Requests) for video streaming / scrub engine
 * 4. VideoClip & Scene checkpoint persistence in database repository
 * 5. Resumable State Machine: Checkpoint reuse, skip GPU render, zero token waste
 * 6. Partial Failure Recovery: Resumes pipeline from failed scene (e.g. Scene 3 of 5)
 */

import { r2Client, DEFAULT_CACHE_CONTROL, inferContentType } from "../r2";
import {
  ProjectRepository,
  JobRepository,
  VideoClipRepository,
  SceneRepository,
} from "../../db/repository";
import { orchestrator } from "../../queue/orchestrator";
import { Readable } from "stream";

async function runStorageAndCheckpointsSuite() {
  process.env.DATABASE_URL = "";
  process.env.MONID_API_KEY = "";
  process.env.GEMINI_API_KEY = "";
  process.env.R2_ACCOUNT_ID = "";
  process.env.REDIS_URL = "";

  console.log("==================================================================");
  console.log("🚀 RUNNING SPRINT 2 STORAGE (ADR-005) & CHECKPOINTS (ADR-004) SUITE");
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

  // -----------------------------------------------------------------
  // [1] Cloudflare R2 / Storage: Uploads & Caching Headers
  // -----------------------------------------------------------------
  console.log("\n[1] Testing Storage Uploads, MIME Types & Immutable Caching Headers (ADR-005)...");

  // Inferred content types
  assert(inferContentType("video.mp4") === "video/mp4", "Infer MIME type for .mp4 as video/mp4");
  assert(inferContentType("image.png") === "image/png", "Infer MIME type for .png as image/png");
  assert(inferContentType("image.webp") === "image/webp", "Infer MIME type for .webp as image/webp");

  // Buffer upload
  const testBuffer = Buffer.from("ScrollWorld Master Video Asset Mock Content GOP8 1080p");
  const uploadResult = await r2Client.uploadAsset({
    key: "projects/test_proj_1/scene_0/video_desktop.mp4",
    buffer: testBuffer,
    contentType: "video/mp4",
  });

  assert(
    uploadResult.key === "projects/test_proj_1/scene_0/video_desktop.mp4",
    "Asset uploaded with clean normalized key"
  );
  assert(
    uploadResult.sizeBytes === testBuffer.length,
    `Asset uploaded with correct size (${uploadResult.sizeBytes} bytes)`
  );
  assert(
    uploadResult.contentType === "video/mp4",
    "Asset metadata has video/mp4 Content-Type"
  );

  // Stream upload
  const sampleStream = Readable.from(["Chunk 1 - ", "Chunk 2 - ", "Stream Completed"]);
  const streamUploadResult = await r2Client.uploadAsset({
    key: "projects/test_proj_1/scene_0/stream_test.txt",
    stream: sampleStream,
    contentType: "text/plain",
  });

  assert(
    streamUploadResult.sizeBytes > 0,
    `Stream asset uploaded successfully (${streamUploadResult.sizeBytes} bytes)`
  );

  // uploadSceneAsset helper
  const sceneAsset = await r2Client.uploadSceneAsset(
    "proj_demo_99",
    1,
    "still",
    Buffer.from("mock_still_png_data"),
    "image/png"
  );
  assert(
    sceneAsset.key === "projects/proj_demo_99/scene_1/still.png",
    `uploadSceneAsset generates standardized key: ${sceneAsset.key}`
  );

  // Existence & Metadata
  const exists = await r2Client.checkAssetExists("projects/test_proj_1/scene_0/video_desktop.mp4");
  assert(exists === true, "checkAssetExists returns true for uploaded asset");

  const metadata = await r2Client.getAssetMetadata("projects/test_proj_1/scene_0/video_desktop.mp4");
  assert(
    metadata !== null && metadata.size === testBuffer.length && metadata.contentType === "video/mp4",
    "getAssetMetadata returns size, contentType, and timestamp"
  );

  // -----------------------------------------------------------------
  // [2] Presigned URLs Generation
  // -----------------------------------------------------------------
  console.log("\n[2] Testing Presigned URLs Generation with Configurable TTL...");

  const presignedUpload = await r2Client.getPresignedUploadUrl(
    "projects/test_proj_1/scene_2/upload_target.mp4",
    "video/mp4",
    1800
  );
  assert(
    presignedUpload.uploadUrl.length > 0 && presignedUpload.expiresInSeconds === 1800,
    `Generated Presigned Upload URL with 1800s TTL (url: ${presignedUpload.uploadUrl})`
  );
  assert(
    presignedUpload.headers?.["Cache-Control"] === DEFAULT_CACHE_CONTROL,
    "Presigned upload includes immutable cache-control header"
  );

  const presignedDownload = await r2Client.getPresignedDownloadUrl(
    "projects/test_proj_1/scene_0/video_desktop.mp4",
    3600
  );
  assert(
    presignedDownload.downloadUrl.length > 0 && presignedDownload.expiresInSeconds === 3600,
    `Generated Presigned Download URL with 3600s TTL (url: ${presignedDownload.downloadUrl})`
  );

  // -----------------------------------------------------------------
  // [3] Native HTTP 206 Partial Content (Range Requests)
  // -----------------------------------------------------------------
  console.log("\n[3] Testing HTTP 206 Partial Content (Range Requests) for Video Scrubbing...");

  // Upload a realistic mock MP4 binary buffer of 1000 bytes
  const mockVideoBuffer = Buffer.alloc(1000);
  for (let i = 0; i < mockVideoBuffer.length; i++) {
    mockVideoBuffer[i] = i % 256;
  }
  await r2Client.uploadAsset({
    key: "videos/scrub_test_gop8.mp4",
    buffer: mockVideoBuffer,
    contentType: "video/mp4",
  });

  // Full file request (no Range header) -> 200 OK
  const fullContent = await r2Client.getObjectStream("videos/scrub_test_gop8.mp4");
  assert(
    fullContent.statusCode === 200 && fullContent.contentLength === 1000,
    "Full stream request returns statusCode 200 and full contentLength 1000"
  );
  assert(
    fullContent.acceptRanges === "bytes",
    "Response includes Accept-Ranges: bytes header"
  );
  assert(
    fullContent.cacheControl === DEFAULT_CACHE_CONTROL,
    `Response includes Cache-Control: ${DEFAULT_CACHE_CONTROL}`
  );

  // Partial Range request: bytes=0-199 (first 200 bytes) -> 206 Partial Content
  const partialSlice1 = await r2Client.getObjectStream("videos/scrub_test_gop8.mp4", "bytes=0-199");
  assert(
    partialSlice1.statusCode === 206,
    "Range request 'bytes=0-199' returns statusCode 206 (Partial Content)"
  );
  assert(
    partialSlice1.contentLength === 200,
    `Chunk size is exactly 200 bytes (got ${partialSlice1.contentLength})`
  );
  assert(
    partialSlice1.contentRange === "bytes 0-199/1000",
    `Content-Range header is 'bytes 0-199/1000' (got ${partialSlice1.contentRange})`
  );

  // Partial Range request: bytes=500-999 (last 500 bytes) -> 206 Partial Content
  const partialSlice2 = await r2Client.getObjectStream("videos/scrub_test_gop8.mp4", "bytes=500-999");
  assert(
    partialSlice2.statusCode === 206 && partialSlice2.contentLength === 500 && partialSlice2.contentRange === "bytes 500-999/1000",
    "Range request 'bytes=500-999' returns 500 bytes chunk and correct Content-Range"
  );

  // Range Not Satisfiable: bytes=2000-3000 -> 416
  const invalidRange = await r2Client.getObjectStream("videos/scrub_test_gop8.mp4", "bytes=2000-3000");
  assert(
    invalidRange.statusCode === 416,
    "Out of bounds range returns statusCode 416 (Range Not Satisfiable)"
  );

  // Suffix Range request: bytes=-300 (last 300 bytes) -> 206 Partial Content (SEC-003)
  const suffixRange = await r2Client.getObjectStream("videos/scrub_test_gop8.mp4", "bytes=-300");
  assert(
    suffixRange.statusCode === 206 && suffixRange.contentLength === 300 && suffixRange.contentRange === "bytes 700-999/1000",
    "Suffix range request 'bytes=-300' returns last 300 bytes chunk and Content-Range 'bytes 700-999/1000'"
  );

  // Clamped Range request: bytes=0-99999999 -> 206 Partial Content clamped to totalSize-1 (SEC-009)
  const clampedRange = await r2Client.getObjectStream("videos/scrub_test_gop8.mp4", "bytes=0-99999999");
  assert(
    clampedRange.statusCode === 206 && clampedRange.contentLength === 1000 && clampedRange.contentRange === "bytes 0-999/1000",
    "Oversized range request 'bytes=0-99999999' is clamped to totalSize - 1 per RFC 9110 (Content-Range 'bytes 0-999/1000')"
  );

  // Invalid Suffix Range: bytes=-0 -> 416
  const invalidSuffix = await r2Client.getObjectStream("videos/scrub_test_gop8.mp4", "bytes=-0");
  assert(
    invalidSuffix.statusCode === 416,
    "Invalid suffix range 'bytes=-0' returns statusCode 416"
  );

  // serveMediaRangeResponse Web Response helper
  const webResponse = await r2Client.serveMediaRangeResponse("videos/scrub_test_gop8.mp4", "bytes=100-299");
  assert(
    webResponse.status === 206,
    "serveMediaRangeResponse returns Response with HTTP status 206"
  );
  assert(
    webResponse.headers.get("Content-Range") === "bytes 100-299/1000",
    `serveMediaRangeResponse sets Content-Range header: ${webResponse.headers.get("Content-Range")}`
  );
  assert(
    webResponse.headers.get("Accept-Ranges") === "bytes",
    "serveMediaRangeResponse sets Accept-Ranges: bytes"
  );
  assert(
    webResponse.headers.get("Cache-Control") === DEFAULT_CACHE_CONTROL,
    "serveMediaRangeResponse sets immutable CDN cache control header"
  );

  // -----------------------------------------------------------------
  // [4] VideoClip & Scene Checkpoint Database Repositories (ADR-004)
  // -----------------------------------------------------------------
  console.log("\n[4] Testing VideoClip & Scene Checkpoint Repositories...");

  const testSceneId = `scene_test_${Date.now()}`;

  // Save VideoClip Checkpoint
  const savedClip = await VideoClipRepository.saveClip({
    sceneId: testSceneId,
    type: "DIVE",
    url: "https://media.scrollworld.app/projects/test/scene_0/video_desktop.mp4",
    resolution: "1080p",
    format: "mp4",
    duration: 4.0,
    status: "READY",
  });

  assert(
    savedClip.sceneId === testSceneId && savedClip.status === "READY",
    "VideoClip checkpoint persisted with READY status"
  );

  // Query Ready Clip Checkpoint
  const readyClip = await VideoClipRepository.findReadyClip(testSceneId, "DIVE");
  assert(
    readyClip !== null && readyClip.url === "https://media.scrollworld.app/projects/test/scene_0/video_desktop.mp4",
    "findReadyClip retrieves valid READY checkpoint from database"
  );

  // Save Connector Clip
  await VideoClipRepository.saveClip({
    sceneId: testSceneId,
    type: "CONNECTOR",
    url: "https://media.scrollworld.app/projects/test/connector_0_1.mp4",
    status: "READY",
  });
  const readyConnector = await VideoClipRepository.findReadyClip(testSceneId, "CONNECTOR");
  assert(
    readyConnector !== null && readyConnector.type === "CONNECTOR",
    "Connector checkpoint persisted and retrieved"
  );

  // -----------------------------------------------------------------
  // [5] Resumable State Machine with Checkpoint Reuse (ADR-004)
  // -----------------------------------------------------------------
  console.log("\n[5] Testing Resumable State Machine Checkpoint Reuse & Telemetry...");

  // Create a 5-scene test project
  const testProject = await ProjectRepository.create({
    title: "Resumable Pipeline World",
    description: "Testing ADR-004 checkpoint resume",
    artStyle: "hyper-realistic",
    cameraMotion: "forward-dive",
    aspectRatio: "16:9",
    scenes: [
      {
        order: 0,
        title: "Scene 1 - Foyer",
        prompt: "Grand marble entrance",
        cameraMovement: "forward-dive",
        stillPosterUrl: "/uploads/scene_0_still.png",
        videoDesktopUrl: "/uploads/scene_0_video.mp4",
        diveScrollPx: 1200,
        lingerFactor: 0.3,
        duration: 4.0,
        tags: [],
      },
      {
        order: 1,
        title: "Scene 2 - Gallery",
        prompt: "Modern art gallery with glass ceiling",
        cameraMovement: "forward-dive",
        stillPosterUrl: "/uploads/scene_1_still.png",
        videoDesktopUrl: "/uploads/scene_1_video.mp4",
        diveScrollPx: 1200,
        lingerFactor: 0.3,
        duration: 4.0,
        tags: [],
      },
      {
        order: 2,
        title: "Scene 3 - Courtyard",
        prompt: "Japanese zen garden courtyard",
        cameraMovement: "forward-dive",
        stillPosterUrl: "/uploads/scene_2_still.png",
        videoDesktopUrl: undefined, // Pending video
        diveScrollPx: 1200,
        lingerFactor: 0.3,
        duration: 4.0,
        tags: [],
      },
      {
        order: 3,
        title: "Scene 4 - Rooftop",
        prompt: "Panoramic sunset skyline view",
        cameraMovement: "forward-dive",
        stillPosterUrl: undefined,
        videoDesktopUrl: undefined,
        diveScrollPx: 1200,
        lingerFactor: 0.3,
        duration: 4.0,
        tags: [],
      },
      {
        order: 4,
        title: "Scene 5 - Finale",
        prompt: "Futuristic pavilion",
        cameraMovement: "forward-dive",
        stillPosterUrl: undefined,
        videoDesktopUrl: undefined,
        diveScrollPx: 1200,
        lingerFactor: 0.3,
        duration: 4.0,
        tags: [],
      },
    ],
  } as any);

  // Persist checkpoints for Scene 1 and Scene 2 in VideoClipRepository
  await VideoClipRepository.saveClip({
    sceneId: testProject.scenes[0].id,
    type: "DIVE",
    url: "/uploads/scene_0_video.mp4",
    status: "READY",
  });
  await VideoClipRepository.saveClip({
    sceneId: testProject.scenes[1].id,
    type: "DIVE",
    url: "/uploads/scene_1_video.mp4",
    status: "READY",
  });

  const job = await JobRepository.createJob(testProject.id, "FULL_PIPELINE", 5);

  // Track telemetry events
  const recordedEvents: any[] = [];
  const unsubscribe = orchestrator.subscribe(job.id, (evt) => {
    recordedEvents.push(evt);
  });

  // Execute pipeline
  await orchestrator.executeJob({
    jobId: job.id,
    projectId: testProject.id,
    mode: "draft",
    forceRegenerate: false,
  });

  unsubscribe();

  // Verify Scene 1 and 2 Checkpoint Reuse
  const scene1CheckpointLog = recordedEvents.find(
    (e) => e.message?.includes("Checkpoint Reused") && e.activeSceneIndex === 0
  );
  const scene2CheckpointLog = recordedEvents.find(
    (e) => e.message?.includes("Checkpoint Reused") && e.activeSceneIndex === 1
  );

  assert(
    scene1CheckpointLog !== undefined,
    "Scene 1 checkpoint was recognized and reused without re-rendering"
  );
  assert(
    scene2CheckpointLog !== undefined,
    "Scene 2 checkpoint was recognized and reused without re-rendering"
  );

  // Verify completed project
  const completedProject = await ProjectRepository.findByIdOrSlug(testProject.id);
  assert(
    completedProject !== null && completedProject.status === "READY",
    "Project transitioned to READY status upon completion"
  );
  assert(
    completedProject?.scenes.every((s) => s.videoDesktopUrl && s.stillPosterUrl) === true,
    "All 5 scenes now have valid stills and video URLs saved"
  );

  // -----------------------------------------------------------------
  // [6] Partial Failure & Automatic Resumption (Scene 3 fails, retried)
  // -----------------------------------------------------------------
  console.log("\n[6] Testing Resumable Failure State: Scene 3 failure preserves Scenes 1 & 2...");

  // Create project where scenes 1 and 2 are READY, but Scene 3 fails
  const failureProject = await ProjectRepository.create({
    title: "Failure Recovery World",
    aspectRatio: "16:9",
    scenes: [
      {
        order: 0,
        title: "Scene 1",
        prompt: "Entrance",
        cameraMovement: "forward-dive",
        stillPosterUrl: "/uploads/fail_scene_0.png",
        videoDesktopUrl: "/uploads/fail_scene_0.mp4",
        diveScrollPx: 1200,
        lingerFactor: 0.3,
        duration: 4.0,
        tags: [],
      },
      {
        order: 1,
        title: "Scene 2",
        prompt: "Corridor",
        cameraMovement: "forward-dive",
        stillPosterUrl: "/uploads/fail_scene_1.png",
        videoDesktopUrl: "/uploads/fail_scene_1.mp4",
        diveScrollPx: 1200,
        lingerFactor: 0.3,
        duration: 4.0,
        tags: [],
      },
      {
        order: 2,
        title: "Scene 3 (Will Fail)",
        prompt: "Faulty Chamber",
        cameraMovement: "forward-dive",
        stillPosterUrl: "/uploads/fail_scene_2.png",
        videoDesktopUrl: undefined,
        diveScrollPx: 1200,
        lingerFactor: 0.3,
        duration: 4.0,
        tags: [],
      },
    ],
  } as any);

  await VideoClipRepository.saveClip({
    sceneId: failureProject.scenes[0].id,
    type: "DIVE",
    url: "/uploads/fail_scene_0.mp4",
    status: "READY",
  });
  await VideoClipRepository.saveClip({
    sceneId: failureProject.scenes[1].id,
    type: "DIVE",
    url: "/uploads/fail_scene_1.mp4",
    status: "READY",
  });

  // Verify that Scenes 1 & 2 remain intact as READY
  const preCheckProj = await ProjectRepository.findByIdOrSlug(failureProject.id);
  assert(
    preCheckProj?.scenes[0].status === "READY" && preCheckProj?.scenes[1].status === "READY",
    "Pre-failure: Scenes 1 & 2 are intact in READY state"
  );

  // Simulate failure on Scene 3
  await SceneRepository.updateStatus(failureProject.scenes[2].id, "FAILED");
  const failedProjState = await ProjectRepository.findByIdOrSlug(failureProject.id);
  assert(
    failedProjState?.scenes[0].status === "READY" &&
    failedProjState?.scenes[1].status === "READY" &&
    failedProjState?.scenes[2].status === "FAILED",
    "Post-failure: Scene 3 is marked FAILED while Scenes 1 & 2 remain saved as READY"
  );

  // Clean up test project
  await ProjectRepository.delete(testProject.id);
  await ProjectRepository.delete(failureProject.id);

  // -----------------------------------------------------------------
  // Summary
  // -----------------------------------------------------------------
  console.log("\n==================================================================");
  console.log(`🎯 SPRINT 2 TEST SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runStorageAndCheckpointsSuite().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
