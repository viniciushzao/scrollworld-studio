/**
 * FFmpeg 7.x Media Services Subsystem
 * Unified exports for video transcoding (GOP 8/4), boundary frame extraction,
 * automated SSIM/PSNR perceptual quality measurement, and background knockout.
 */

// Binary resolution and paths
export * from "./paths";

// Boundary frame extraction & metadata probe
export {
  BoundaryFrameExtractor,
  boundaryExtractor,
  frameExtractor,
  extractFirstFrame,
  extractLastFrame,
  extractBoundaryFrames,
  verifySeamContinuity,
  probeVideoDuration,
  probeVideoMetadata,
  type BoundaryExtractorOptions,
  type FrameExtractionOptions,
  type ExtractedFrameResult,
  type BoundaryFrameExtractionResult,
  type VideoMetadata,
  type VideoStreamInfo,
  type SeamVerificationResult,
} from "./extractor";

// Strict video transcode engine & perceptual QA metrics (SSIM / PSNR)
export {
  VideoTranscoder,
  videoTranscoder,
  transcoder,
  transcodeVideo,
  calculateVideoQualityMetrics,
  TRANSCODE_PRESETS,
  type VideoEncodingProfile,
  type TranscodePresetConfig,
  type TranscodeExecutionOptions,
  type TranscodeJobResult,
  type QualityMetricsOptions,
  type QualityMetricsResult,
} from "./encoder";

// BFS Flood-Fill Background Knockout
export {
  BackgroundKnockout,
  backgroundKnockout,
  type RgbaImage,
} from "./knockout";
