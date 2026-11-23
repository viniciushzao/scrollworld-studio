/**
 * ScrollWorld Scrub Engine Core
 * Ultra-smooth, hardware-accelerated video scrub player (ADR-005 & ADR-006)
 */

import { SceneMedia, ScrubEngineOptions, ScrubState, VideoPoolItem } from "./types";
import { clamp, lerp, computeSceneProgress, FpsTracker } from "./frame-interpolator";
import { VideoWindowManager } from "./video-window-manager";
import {
  createScrubDomLayers,
  renderPosterElements,
  updatePosterBoundaryLock,
} from "./scrub-poster-layer";

export { clamp, lerp, smoothDamp, applyLingerEase, computeSceneProgress } from "./frame-interpolator";
export { VideoWindowManager } from "./video-window-manager";

export class ScrubEngine {
  private container: HTMLElement;
  private scenes: SceneMedia[] = [];
  private options: Required<ScrubEngineOptions> & { lingerFactor: number };
  private windowManager: VideoWindowManager;
  private fpsTracker = new FpsTracker();

  public videoContainer!: HTMLElement;
  public posterContainer!: HTMLElement;
  public overlayContainer!: HTMLElement;
  private posterImages: HTMLImageElement[] = [];

  private targetProgress = 0;
  private currentProgress = 0;
  private isPrimed = false;
  private isDestroyed = false;
  private hasRenderedInitialFrame = false;
  private rafId: number | null = null;
  private currentFps = 60;
  private lastFrameTime = 0;

  private lastWindowWidth = 0;
  private lastWindowHeight = 0;
  private currentSceneIndex = 0;
  private localSceneProgress = 0;
  private resizeHandler: (() => void) | null = null;
  private primeListeners: Array<{
    target: EventTarget;
    type: string;
    handler: EventListenerOrEventListenerObject;
  }> = [];

  constructor(options: ScrubEngineOptions & { lingerFactor?: number }) {
    this.container = options.container;
    this.scenes = options.scenes || [];
    this.options = {
      dampingFactor: 0.18,
      lingerFactor: 0.35,
      lingerEasePower: 3.0,
      maxVideoPoolSize: 2,
      mode: "desktop",
      debug: false,
      preferBlobStreaming: true,
      apiHost: "",
      useStickyTrack: false,
      onProgress: () => {},
      onSceneChange: () => {},
      onReady: () => {},
      onError: () => {},
      onFpsUpdate: () => {},
      ...options,
      container: options.container,
      scenes: options.scenes || [],
    };

    const layers = createScrubDomLayers(this.container);
    this.posterContainer = layers.posterContainer;
    this.videoContainer = layers.videoContainer;
    this.overlayContainer = layers.overlayContainer;

    this.windowManager = new VideoWindowManager(this.videoContainer, this.scenes, this.options);
    this.renderPosters();

    if (typeof window !== "undefined") {
      this.lastWindowWidth = window.innerWidth;
      this.lastWindowHeight = window.innerHeight;
      this.setupTouchPriming();
      this.setupResizeListener();
      this.preloadInitialMedia().then(() => {
        if (this.isDestroyed) return;
        this.startRenderLoop();
        this.options.onReady();
      });
    }
  }

  public get pool(): Map<number, VideoPoolItem> {
    return this.windowManager.pool;
  }

  public performSeek(item: VideoPoolItem, targetTime: number): void {
    this.windowManager.performSeek(item, targetTime);
  }

  private renderPosters(): void {
    this.posterImages = renderPosterElements(this.posterContainer, this.scenes, this.windowManager);
  }

  private async preloadInitialMedia(): Promise<void> {
    if (!this.scenes.length) return;
    this.windowManager.getOrCreateVideoElement(0);
    if (this.scenes.length > 1) {
      this.windowManager.getOrCreateVideoElement(1);
    }
  }

  private attemptPrime(): void {
    if (this.isPrimed || this.isDestroyed) return;
    const activeItem = this.windowManager.getOrCreateVideoElement(this.currentSceneIndex);
    const videoEl = activeItem?.videoElement;
    if (!videoEl?.src) return;

    const playPromise = videoEl.play?.();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise
        .then(() => {
          if (this.isDestroyed) return;
          videoEl.pause();
          this.isPrimed = true;
          this.cleanupTouchPriming();
        })
        .catch(() => {});
    }
  }

  private setupTouchPriming(): void {
    const primeHandler = () => {
      this.attemptPrime();
    };

    ["touchstart", "pointerdown", "wheel"].forEach((type) => {
      window.addEventListener(type, primeHandler as EventListener, { capture: true, passive: true });
      this.primeListeners.push({ target: window, type, handler: primeHandler as EventListener });
    });
  }

  private cleanupTouchPriming(): void {
    this.primeListeners.forEach(({ target, type, handler }) =>
      target.removeEventListener(type, handler, { capture: true })
    );
    this.primeListeners = [];
  }

  private setupResizeListener(): void {
    this.resizeHandler = () => {
      const widthDelta = Math.abs(window.innerWidth - this.lastWindowWidth);
      const heightDelta = Math.abs(window.innerHeight - this.lastWindowHeight);
      if (widthDelta === 0 && heightDelta < 120) return;
      this.lastWindowWidth = window.innerWidth;
      this.lastWindowHeight = window.innerHeight;
      this.resize();
    };
    window.addEventListener("resize", this.resizeHandler);
  }

  private ensureRenderLoop(): void {
    if (this.isDestroyed || this.rafId !== null) return;
    this.startRenderLoop();
  }

  private startRenderLoop(): void {
    if (this.isDestroyed) return;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.lastFrameTime = 0;

    const render = (now: number) => {
      if (this.isDestroyed) {
        this.rafId = null;
        return;
      }

      this.currentFps = this.fpsTracker.tick(now, this.options.onFpsUpdate);
      const dt = this.lastFrameTime > 0 ? Math.min(64, Math.max(1, now - this.lastFrameTime)) : 16.67;
      this.lastFrameTime = now;
      const dtFactor = Math.min(2.5, dt / 16.67);

      const diff = this.targetProgress - this.currentProgress;
      const isMoving = Math.abs(diff) > 0.00004;

      if (isMoving) {
        const effectiveDamping = Math.min(1.0, this.options.dampingFactor * dtFactor);
        this.currentProgress = lerp(this.currentProgress, this.targetProgress, effectiveDamping);
        this.updatePlayerFrame(this.currentProgress);
        this.rafId = requestAnimationFrame(render);
      } else {
        this.currentProgress = this.targetProgress;
        this.hasRenderedInitialFrame = true;
        this.updatePlayerFrame(this.currentProgress);
        this.rafId = null;
      }
    };

    this.rafId = requestAnimationFrame(render);
  }

  public updatePlayerFrame(progress: number): void {
    if (!this.scenes.length) return;

    const totalScenes = this.scenes.length;
    const clampedProgress = clamp(progress, 0, 1);
    const prevSceneIndex = this.currentSceneIndex;

    const activeSceneBefore = this.scenes[this.currentSceneIndex];
    const sceneProgress = computeSceneProgress(
      clampedProgress,
      totalScenes,
      activeSceneBefore?.lingerFactor ?? this.options.lingerFactor ?? 0.35
    );

    this.currentSceneIndex = sceneProgress.sceneIndex;
    this.localSceneProgress = sceneProgress.localProgress;
    this.windowManager.setActiveSceneIndex(this.currentSceneIndex);
    const activeScene = this.scenes[this.currentSceneIndex];

    const currentVideoItem = this.windowManager.getOrCreateVideoElement(this.currentSceneIndex);
    if (currentVideoItem?.videoElement) {
      const v = currentVideoItem.videoElement;
      const duration = v.duration || activeScene.duration || 4.0;
      const targetTime = clamp(this.localSceneProgress * duration, 0, duration);
      const threshold = Math.max(0.008, 0.5 / (v.playbackRate * 30 || 30));

      if (Math.abs(v.currentTime - targetTime) > threshold) {
        this.windowManager.performSeek(currentVideoItem, targetTime);
      }
    }

    const isMovingForward = this.targetProgress >= this.currentProgress || this.localSceneProgress >= 0.5;
    if (isMovingForward && this.currentSceneIndex + 1 < totalScenes) {
      this.windowManager.getOrCreateVideoElement(this.currentSceneIndex + 1);
    } else if (!isMovingForward && this.currentSceneIndex - 1 >= 0) {
      this.windowManager.getOrCreateVideoElement(this.currentSceneIndex - 1);
    }

    updatePosterBoundaryLock(
      this.posterImages,
      this.currentSceneIndex,
      this.localSceneProgress,
      activeScene,
      this.windowManager
    );

    this.options.onProgress(clampedProgress, this.currentSceneIndex, this.localSceneProgress);

    if (prevSceneIndex !== this.currentSceneIndex) {
      this.options.onSceneChange(this.currentSceneIndex, activeScene);
    }
  }

  public scrollToProgress(progress: number): void {
    this.targetProgress = clamp(progress, 0, 1);
    this.ensureRenderLoop();
  }

  public setDirectProgress(progress: number): void {
    const clamped = clamp(progress, 0, 1);
    this.targetProgress = clamped;
    this.currentProgress = clamped;
    this.updatePlayerFrame(clamped);
  }

  public scrollBy(delta: number): void {
    this.scrollToProgress(this.targetProgress + delta);
  }

  public goToScene(index: number): void {
    if (!this.scenes.length) return;
    const denom = Math.max(1, this.scenes.length - 1);
    const progress = clamp(index / denom, 0, 1);
    this.targetProgress = progress;
    this.currentProgress = progress;
    this.updatePlayerFrame(progress);
    if (this.scenes[index] && this.currentSceneIndex !== index) {
      this.options.onSceneChange(index, this.scenes[index]);
    }
  }

  public setMode(mode: "desktop" | "mobile"): void {
    if (this.options.mode === mode) return;
    this.options.mode = mode;
    this.windowManager.resetPool();
    this.renderPosters();
    this.preloadInitialMedia();
    this.updatePlayerFrame(this.currentProgress);
    this.ensureRenderLoop();
  }

  public updateScenes(newScenes: SceneMedia[]): void {
    this.scenes = newScenes;
    this.windowManager.updateScenes(newScenes);
    this.renderPosters();
    this.preloadInitialMedia();
    this.updatePlayerFrame(this.currentProgress);
    this.ensureRenderLoop();
  }

  public prime(): void {
    this.attemptPrime();
  }

  public resize(): void {
    this.updatePlayerFrame(this.currentProgress);
    this.ensureRenderLoop();
  }

  public getState(): ScrubState {
    const activeItem = this.pool.get(this.currentSceneIndex);
    const attachedCount = Array.from(this.pool.values()).filter((i) => i.isAttached).length;

    return {
      currentProgress: this.currentProgress,
      targetProgress: this.targetProgress,
      currentSceneIndex: this.currentSceneIndex,
      sceneLocalProgress: this.localSceneProgress,
      isSeeking: activeItem ? activeItem.isSeeking : this.windowManager.isSeeking,
      isPrimed: this.isPrimed,
      isLoaded: activeItem ? activeItem.isLoaded : false,
      fps: this.currentFps,
      activeVideoCount: attachedCount,
      activeVideosInPool: attachedCount,
      memoryEstimateMb: Math.round(this.windowManager.blobCache.size * 18.5 + attachedCount * 12.0),
    };
  }

  public destroy(): void {
    this.isDestroyed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.resizeHandler && typeof window !== "undefined") {
      window.removeEventListener("resize", this.resizeHandler);
    }
    this.cleanupTouchPriming();
    this.windowManager.destroy();

    [this.posterContainer, this.videoContainer, this.overlayContainer].forEach((el) => {
      if (el?.parentNode) el.parentNode.removeChild(el);
    });
  }
}
