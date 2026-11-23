/**
 * FFmpeg Video Encoding Profiles and Transcode Preset Configurations
 */

export type VideoEncodingProfile =
  | "desktop"
  | "mobile"
  | "webm"
  | "mobile-webm"
  | "desktop-1080p-gop8"
  | "mobile-720p-gop4"
  | "desktop-webm-vp9"
  | "mobile-webm-vp9";

export interface TranscodePresetConfig {
  name: string;
  resolution: { width: number; height: number };
  gopSize: number;
  keyintMin: number;
  scThreshold: number;
  crf: number;
  preset: string;
  unsharpFilter?: string;
  movFlags?: string;
  videoCodec: string;
  pixelFormat: string;
  audioDisabled: boolean;
  bitrate?: string;
  cpuUsed?: number;
  rowMt?: number;
  container: "mp4" | "webm";
}

export const TRANSCODE_PRESETS: Record<VideoEncodingProfile, TranscodePresetConfig> = {
  desktop: {
    name: "desktop-1080p-gop8",
    resolution: { width: 1920, height: 1080 },
    gopSize: 8,
    keyintMin: 8,
    scThreshold: 0,
    crf: 20,
    preset: "medium",
    unsharpFilter: "unsharp=5:5:0.8:5:5:0.0",
    movFlags: "+faststart",
    videoCodec: "libx264",
    pixelFormat: "yuv420p",
    audioDisabled: true,
    container: "mp4",
  },
  "desktop-1080p-gop8": {
    name: "desktop-1080p-gop8",
    resolution: { width: 1920, height: 1080 },
    gopSize: 8,
    keyintMin: 8,
    scThreshold: 0,
    crf: 20,
    preset: "medium",
    unsharpFilter: "unsharp=5:5:0.8:5:5:0.0",
    movFlags: "+faststart",
    videoCodec: "libx264",
    pixelFormat: "yuv420p",
    audioDisabled: true,
    container: "mp4",
  },
  mobile: {
    name: "mobile-720p-gop4",
    resolution: { width: 720, height: 1280 },
    gopSize: 4,
    keyintMin: 4,
    scThreshold: 0,
    crf: 22,
    preset: "fast",
    unsharpFilter: "unsharp=5:5:0.6:5:5:0.0",
    movFlags: "+faststart",
    videoCodec: "libx264",
    pixelFormat: "yuv420p",
    audioDisabled: true,
    container: "mp4",
  },
  "mobile-720p-gop4": {
    name: "mobile-720p-gop4",
    resolution: { width: 720, height: 1280 },
    gopSize: 4,
    keyintMin: 4,
    scThreshold: 0,
    crf: 22,
    preset: "fast",
    unsharpFilter: "unsharp=5:5:0.6:5:5:0.0",
    movFlags: "+faststart",
    videoCodec: "libx264",
    pixelFormat: "yuv420p",
    audioDisabled: true,
    container: "mp4",
  },
  webm: {
    name: "desktop-webm-vp9",
    resolution: { width: 1920, height: 1080 },
    gopSize: 8,
    keyintMin: 8,
    scThreshold: 0,
    crf: 28,
    preset: "good",
    videoCodec: "libvpx-vp9",
    pixelFormat: "yuv420p",
    audioDisabled: true,
    container: "webm",
  },
  "desktop-webm-vp9": {
    name: "desktop-webm-vp9",
    resolution: { width: 1920, height: 1080 },
    gopSize: 8,
    keyintMin: 8,
    scThreshold: 0,
    crf: 28,
    preset: "good",
    videoCodec: "libvpx-vp9",
    pixelFormat: "yuv420p",
    audioDisabled: true,
    container: "webm",
  },
  "mobile-webm": {
    name: "mobile-webm-vp9",
    resolution: { width: 720, height: 1280 },
    gopSize: 4,
    keyintMin: 4,
    scThreshold: 0,
    crf: 30,
    preset: "good",
    videoCodec: "libvpx-vp9",
    pixelFormat: "yuv420p",
    audioDisabled: true,
    container: "webm",
  },
  "mobile-webm-vp9": {
    name: "mobile-webm-vp9",
    resolution: { width: 720, height: 1280 },
    gopSize: 4,
    keyintMin: 4,
    scThreshold: 0,
    crf: 30,
    preset: "good",
    videoCodec: "libvpx-vp9",
    pixelFormat: "yuv420p",
    audioDisabled: true,
    container: "webm",
  },
};
