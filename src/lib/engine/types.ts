/**
 * ScrollWorld Engine Types & Interfaces
 * High-performance scrub engine architecture (ADR-005 & ADR-006)
 */

export interface SceneMedia {
  id: string;
  index: number;
  title: string;
  subtitle?: string;
  description?: string;
  prompt?: string;
  cameraMovement?: string;
  tags?: string[];
  stillPosterUrl?: string;
  stillUrl?: string;
  stillDesktop?: string;
  stillMobile?: string;
  firstFramePosterUrl?: string;
  lastFramePosterUrl?: string;
  connectorVideoUrl?: string;
  videoDesktopUrl?: string;
  videoMobileUrl?: string;
  videoHdDesktopUrl?: string;
  videoHdMobileUrl?: string;
  clipDesktop?: string;
  clipMobile?: string;
  videoUrl?: string;
  duration?: number;
  diveScrollPx?: number;
  lingerFactor?: number;
  cta?: {
    text: string;
    url: string;
  };
  ctaText?: string;
  ctaUrl?: string;
}

export interface VideoPoolItem {
  id: string;
  sceneIndex: number;
  videoElement: HTMLVideoElement;
  rawUrl: string;
  blobUrl: string;
  objectUrl: string | null;
  isAttached: boolean;
  lastUsedTimestamp: number;
  isLoaded: boolean;
  isSeeking: boolean;
  pendingSeekTime: number | null;
  aspectRatio: "desktop" | "mobile";
}

export interface ScrubEngineOptions {
  container: HTMLElement;
  scenes: SceneMedia[];
  dampingFactor?: number;
  lingerEasePower?: number;
  maxVideoPoolSize?: number;
  mode?: "desktop" | "mobile";
  debug?: boolean;
  preferBlobStreaming?: boolean;
  apiHost?: string;
  useStickyTrack?: boolean;
  onProgress?: (progress: number, sceneIndex: number, sceneProgress: number) => void;
  onSceneChange?: (sceneIndex: number, scene: SceneMedia) => void;
  onReady?: () => void;
  onError?: (error: Error) => void;
  onFpsUpdate?: (fps: number) => void;
}

export interface ScrubState {
  currentProgress: number;
  targetProgress: number;
  currentSceneIndex: number;
  sceneLocalProgress: number;
  isSeeking: boolean;
  isPrimed: boolean;
  isLoaded: boolean;
  fps: number;
  activeVideoCount: number;
  activeVideosInPool?: number;
  memoryEstimateMb: number;
}

export type EasingFunction = (t: number) => number;

/**
 * Extracts optional original HD video URLs persisted on scene metadata.
 */
export function extractSceneHdUrls(metadata: unknown): {
  videoHdDesktopUrl?: string;
  videoHdMobileUrl?: string;
} {
  if (!metadata || typeof metadata !== "object") {
    return {};
  }
  const meta = metadata as Record<string, unknown>;
  const videoHdDesktopUrl =
    typeof meta.hdVideoDesktopUrl === "string" ? meta.hdVideoDesktopUrl : undefined;
  const videoHdMobileUrl =
    typeof meta.hdVideoMobileUrl === "string"
      ? meta.hdVideoMobileUrl
      : videoHdDesktopUrl;
  return { videoHdDesktopUrl, videoHdMobileUrl };
}
