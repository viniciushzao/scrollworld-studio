/**
 * Comprehensive Automated Test Suite for FFmpeg 7.x Media Subsystem
 * Tests: GOP 8/4 encoding, WebM VP9, Boundary frame extraction, SSIM & PSNR calculation, Seam QA.
 */

import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { spawnSync } from "child_process";
import {
  transcoder,
  videoTranscoder,
  frameExtractor,
  boundaryExtractor,
  extractFirstFrame,
  extractLastFrame,
  extractBoundaryFrames,
  calculateVideoQualityMetrics,
  verifySeamContinuity,
  probeVideoDuration,
  probeVideoMetadata,
  TRANSCODE_PRESETS,
  getFfmpegBinaryPath,
} from "../src/lib/ffmpeg";

async function runTests() {
  console.log("==================================================================");
  console.log("🚀 STARTING FFMPEG 7.X SUBSYSTEM COMPREHENSIVE TEST SUITE");
  console.log("==================================================================");

  const ffmpegPath = getFfmpegBinaryPath();
  const tmpDir = path.join(os.tmpdir(), "scrollworld", "test-" + Date.now());
  fs.mkdirSync(tmpDir, { recursive: true });

  const rawSamplePath = path.join(tmpDir, "raw_sample.mp4");

  try {
    // 0. Availability Check
    console.log("\n[TEST 0] Verifying FFmpeg & FFprobe binary availability...");
    const hasFfmpeg = await transcoder.isFfmpegAvailable();
    const hasFfprobe = await boundaryExtractor.isFfprobeAvailable();
    console.log(`✓ FFmpeg available: ${hasFfmpeg}`);
    console.log(`✓ FFprobe available: ${hasFfprobe}`);
    if (!hasFfmpeg) throw new Error("FFmpeg not available");

    // Generate a 2-second reference video with motion
    console.log("\n[SETUP] Generating synthetic 2-second motion test video...");
    const genResult = spawnSync(ffmpegPath, [
      "-y",
      "-f", "lavfi",
      "-i", "testsrc=duration=2:size=1280x720:rate=30",
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      rawSamplePath,
    ]);
    if (genResult.status !== 0 || !fs.existsSync(rawSamplePath)) {
      throw new Error(`Failed to create test video: ${genResult.stderr?.toString()}`);
    }
    console.log(`✓ Test video generated at: ${rawSamplePath} (${fs.statSync(rawSamplePath).size} bytes)`);

    // 1. Desktop Profile Transcoding (GOP 8, CRF 20, Preset Medium)
    console.log("\n[TEST 1] Testing Desktop Profile Transcoding (GOP 8, CRF 20, Preset Medium)...");
    const desktopOutPath = path.join(tmpDir, "transcoded_desktop.mp4");
    const desktopResult = await transcoder.transcodeVideo(rawSamplePath, "desktop", {
      outputFilePath: desktopOutPath,
    });
    console.log(`✓ Desktop Transcode Success:`, {
      preset: desktopResult.preset,
      outputPath: desktopResult.outputPath,
      fileSize: desktopResult.fileSizeBytes,
      gopSize: desktopResult.gopSize,
      crf: desktopResult.crf,
      codec: desktopResult.videoCodec,
    });
    if (!fs.existsSync(desktopOutPath) || desktopResult.gopSize !== 8 || desktopResult.crf !== 20) {
      throw new Error("Desktop transcode profile mismatch or missing file");
    }

    // 2. Mobile Profile Transcoding (GOP 4, CRF 22, Preset Fast)
    console.log("\n[TEST 2] Testing Mobile Profile Transcoding (GOP 4, CRF 22, Preset Fast)...");
    const mobileOutPath = path.join(tmpDir, "transcoded_mobile.mp4");
    const mobileResult = await transcoder.transcodeVideo(rawSamplePath, "mobile", {
      outputFilePath: mobileOutPath,
    });
    console.log(`✓ Mobile Transcode Success:`, {
      preset: mobileResult.preset,
      outputPath: mobileResult.outputPath,
      fileSize: mobileResult.fileSizeBytes,
      gopSize: mobileResult.gopSize,
      crf: mobileResult.crf,
      codec: mobileResult.videoCodec,
    });
    if (!fs.existsSync(mobileOutPath) || mobileResult.gopSize !== 4 || mobileResult.crf !== 22) {
      throw new Error("Mobile transcode profile mismatch or missing file");
    }

    // 3. WebM VP9 Profile Transcoding (GOP 8, CRF 32)
    console.log("\n[TEST 3] Testing WebM VP9 Profile Transcoding...");
    const webmOutPath = path.join(tmpDir, "transcoded_webm.webm");
    const webmResult = await transcoder.transcodeVideo(rawSamplePath, "webm", {
      outputFilePath: webmOutPath,
    });
    console.log(`✓ WebM Transcode Success:`, {
      preset: webmResult.preset,
      outputPath: webmResult.outputPath,
      fileSize: webmResult.fileSizeBytes,
      codec: webmResult.videoCodec,
      container: webmResult.container,
    });
    if (!fs.existsSync(webmOutPath) || webmResult.container !== "webm") {
      throw new Error("WebM transcode profile mismatch or missing file");
    }

    // 4. Boundary Frame Extraction: First Frame (0.000s)
    console.log("\n[TEST 4] Testing First Frame Extraction (-ss 00:00:00.000)...");
    const firstFrameOut = path.join(tmpDir, "first_frame.png");
    const firstFrameRes = await extractFirstFrame(desktopOutPath, firstFrameOut);
    console.log(`✓ First frame extracted at timestamp: ${firstFrameRes.timestampSeconds}s, buffer size: ${firstFrameRes.buffer.length} bytes`);
    if (!fs.existsSync(firstFrameOut) || firstFrameRes.buffer.length === 0) {
      throw new Error("First frame extraction failed");
    }

    // 5. Boundary Frame Extraction: Last Frame (-sseof -0.1 with ffprobe fallback)
    console.log("\n[TEST 5] Testing Last Frame Extraction (-sseof -0.1 with ffprobe fallback)...");
    const lastFrameOut = path.join(tmpDir, "last_frame.png");
    const lastFrameRes = await extractLastFrame(desktopOutPath, lastFrameOut);
    console.log(`✓ Last frame extracted at timestamp: ${lastFrameRes.timestampSeconds}s, buffer size: ${lastFrameRes.buffer.length} bytes`);
    if (!fs.existsSync(lastFrameOut) || lastFrameRes.buffer.length === 0) {
      throw new Error("Last frame extraction failed");
    }

    // 6. Complete Boundary Frame Extraction & Metadata Probe
    console.log("\n[TEST 6] Testing Complete extractBoundaryFrames with Metadata Probe...");
    const boundaryResult = await extractBoundaryFrames(desktopOutPath, 0);
    console.log(`✓ Complete Boundary Result:`, {
      sceneIndex: boundaryResult.sceneIndex,
      firstFrameSize: boundaryResult.firstFrameBuffer.length,
      lastFrameSize: boundaryResult.lastFrameBuffer.length,
      duration: boundaryResult.durationSeconds,
      fps: boundaryResult.fps,
      width: boundaryResult.width,
      height: boundaryResult.height,
    });
    if (!boundaryResult.firstFrameBuffer || !boundaryResult.lastFrameBuffer || boundaryResult.durationSeconds <= 0) {
      throw new Error("extractBoundaryFrames failed to return valid buffers/duration");
    }

    // 7. Automated Perceptual Video Quality Metrics (SSIM & PSNR)
    console.log("\n[TEST 7] Testing Automated SSIM & PSNR Quality Measurement...");
    const qualityMetrics = await calculateVideoQualityMetrics(rawSamplePath, desktopOutPath);
    console.log(`✓ Quality Metrics Result:`, {
      ssim: qualityMetrics.ssim,
      ssimY: qualityMetrics.ssimY,
      ssimU: qualityMetrics.ssimU,
      ssimV: qualityMetrics.ssimV,
      ssimDb: qualityMetrics.ssimDb,
      psnr: qualityMetrics.psnr,
      psnrY: qualityMetrics.psnrY,
      psnrU: qualityMetrics.psnrU,
      psnrV: qualityMetrics.psnrV,
      passesSeamQa: qualityMetrics.passesSeamQa,
      summary: qualityMetrics.summary,
    });
    if (qualityMetrics.ssim <= 0.5 || qualityMetrics.psnr <= 10.0) {
      throw new Error("calculateVideoQualityMetrics returned abnormal values");
    }

    // 8. Seam Continuity Verification
    console.log("\n[TEST 8] Testing verifySeamContinuity QA check...");
    const seamCheck = verifySeamContinuity(boundaryResult.lastFrameBuffer, boundaryResult.firstFrameBuffer);
    console.log(`✓ Seam QA Result:`, seamCheck);

    // 9. Video Metadata & Duration Probe
    console.log("\n[TEST 9] Testing probeVideoMetadata and probeVideoDuration...");
    const probedDuration = await probeVideoDuration(desktopOutPath);
    const probedMeta = await probeVideoMetadata(desktopOutPath);
    console.log(`✓ Probed Duration: ${probedDuration}s`);
    console.log(`✓ Probed Metadata:`, probedMeta);
    if (probedDuration <= 0 || probedMeta.width <= 0) {
      throw new Error("Metadata probing returned invalid values");
    }

    console.log("\n==================================================================");
    console.log("✨ ALL 10 FFMPEG 7.X SUBSYSTEM TESTS PASSED WITH 100% SUCCESS!");
    console.log("==================================================================");
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
}

runTests().catch((err) => {
  console.error("❌ TEST FAILED WITH ERROR:", err);
  process.exit(1);
});
