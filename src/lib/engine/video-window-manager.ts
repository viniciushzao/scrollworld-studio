/**
 * Video Window Manager for ScrubEngine (ADR-005 & ADR-006)
 * Handles Memory Sliding Window (Max 2 active video elements),
 * Seek Coalescing, and aggressive GPU texture/VRAM disposal.
 */

import {
  isSaveDataEnabled,
  isVideoCachedPersisted,
  persistVideoBlob,
  readPersistentVideoBlob,
} from "./landing-preload";
import { isValidMediaDuration } from "./scrub-seek-controller";
import { SceneMedia, ScrubEngineOptions, VideoPoolItem } from "./types";
import {
  createConfiguredVideoPoolItem,
  disposeVideoPoolItemResources,
} from "./video-element-factory";

export class VideoWindowManager {
  public pool: Map<number, VideoPoolItem> = new Map();
  public blobCache: Map<string, string> = new Map();
  private fetchingBlobs: Map<string, Promise<string>> = new Map();
  private activeAbortControllers: Map<string, AbortController> = new Map();
  private settleTimers: Map<number, ReturnType<typeof setTimeout>> = new Map();
  private hdUpgradeTimers: Map<number, ReturnType<typeof setTimeout>> = new Map();
  private hdUpgradedScenes: Set<number> = new Set();
  private isDestroyed = false;
  private isSeekingActive = false;

  public activeSceneIndex: number = 0;

  constructor(
    private videoContainer: HTMLElement,
    private scenes: SceneMedia[],
    private options: Required<ScrubEngineOptions>
  ) {}

  public setActiveSceneIndex(index: number): void {
    this.activeSceneIndex = index;
    this.pool.forEach((item) => {
      if (item.videoElement) {
        item.videoElement.style.opacity =
          item.sceneIndex === index && item.isLoaded ? "1" : "0";
      }
    });
  }

  public updateScenes(scenes: SceneMedia[]) {
    this.scenes = scenes;
    const validIndices = new Set(scenes.map((_, i) => i));
    Array.from(this.pool.entries()).forEach(([idx, item]) => {
      if (!validIndices.has(idx)) {
        this.destroyVideoItem(item);
        this.pool.delete(idx);
      }
    });
  }

  public get isSeeking(): boolean {
    return this.isSeekingActive;
  }

  public resolveUrl(url?: string): string {
    if (!url) return "";
    if (
      /^https?:\/\//i.test(url) ||
      url.startsWith("blob:") ||
      url.startsWith("data:")
    ) {
      return url;
    }
    if (this.options.apiHost) {
      const base = this.options.apiHost.replace(/\/+$/, "");
      const path = url.replace(/^\/+/, "");
      return `${base}/${path}`;
    }
    return url;
  }

  public resolveVideoUrl(sceneIndex: number): string {
    const scene = this.scenes[sceneIndex];
    if (!scene) return "";

    const raw =
      this.options.mode === "mobile"
        ? scene.videoMobileUrl ||
          scene.clipMobile ||
          scene.videoDesktopUrl ||
          scene.clipDesktop ||
          scene.videoUrl ||
          ""
        : scene.videoDesktopUrl ||
          scene.clipDesktop ||
          scene.videoUrl ||
          scene.videoMobileUrl ||
          scene.clipMobile ||
          "";

    const resolvedTransient = this.resolveUrl(raw);
    if (!isSaveDataEnabled()) {
      const hdUrl = this.resolveHdVideoUrl(sceneIndex);
      if (
        hdUrl &&
        hdUrl !== resolvedTransient &&
        (this.blobCache.has(hdUrl) || isVideoCachedPersisted(hdUrl))
      ) {
        this.hdUpgradedScenes.add(sceneIndex);
        return hdUrl;
      }
    }
    return resolvedTransient;
  }

  public resolveHdVideoUrl(sceneIndex: number): string {
    const scene = this.scenes[sceneIndex];
    if (!scene) return "";
    const raw =
      this.options.mode === "mobile"
        ? scene.videoHdMobileUrl || scene.videoHdDesktopUrl || ""
        : scene.videoHdDesktopUrl || scene.videoHdMobileUrl || "";
    if (!raw || raw.includes("seedance_mock_") || raw.includes("mock_")) {
      return "";
    }
    return this.resolveUrl(raw);
  }

  private scheduleHdUpgrade(
    sceneIndex: number,
    item: VideoPoolItem,
    transientRawUrl: string
  ): void {
    if (this.isDestroyed || this.hdUpgradedScenes.has(sceneIndex) || isSaveDataEnabled()) {
      return;
    }
    const hdUrl = this.resolveHdVideoUrl(sceneIndex);
    if (!hdUrl || hdUrl === transientRawUrl) {
      return;
    }

    const existing = this.hdUpgradeTimers.get(sceneIndex);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.hdUpgradeTimers.delete(sceneIndex);
      if (this.isDestroyed || !item.isAttached) return;

      void this.fetchBlob(hdUrl).then((hdBlobUrl) => {
        if (
          this.isDestroyed ||
          !item.isAttached ||
          !hdBlobUrl.startsWith("blob:") ||
          item.videoElement.src === hdBlobUrl
        ) {
          return;
        }
        this.hdUpgradedScenes.add(sceneIndex);
        const v = item.videoElement;
        const savedTime = v.currentTime || 0;
        const previousObjectUrl = item.objectUrl;
        const onHdLoaded = () => {
          v.removeEventListener("loadeddata", onHdLoaded);
          if (this.isDestroyed || !item.isAttached) return;
          const targetTime =
            item.pendingSeekTime ?? (v.currentTime > 0.002 ? v.currentTime : savedTime);
          item.pendingSeekTime = null;
          if (targetTime > 0.002 && isValidMediaDuration(v.duration)) {
            try {
              v.currentTime = Math.min(targetTime, v.duration);
            } catch {}
          }
        };
        v.addEventListener("loadeddata", onHdLoaded);

        if (
          previousObjectUrl &&
          previousObjectUrl.startsWith("blob:") &&
          previousObjectUrl !== hdBlobUrl
        ) {
          const isTransientStillUsed = Array.from(this.pool.values()).some(
            (other) => other !== item && (other.rawUrl === transientRawUrl || other.objectUrl === previousObjectUrl)
          );
          if (!isTransientStillUsed) {
            try { URL.revokeObjectURL(previousObjectUrl); } catch {}
            if (this.blobCache.get(transientRawUrl) === previousObjectUrl) {
              this.blobCache.delete(transientRawUrl);
            }
          }
        }

        item.rawUrl = hdUrl;
        item.objectUrl = hdBlobUrl;
        item.blobUrl = hdBlobUrl;
        v.src = hdBlobUrl;
        v.load();
      });
    }, 300);

    this.hdUpgradeTimers.set(sceneIndex, timer);
  }

  public resolvePosterUrl(
    sceneIndex: number,
    type: "first" | "last" | "still" = "still"
  ): string {
    const scene = this.scenes[sceneIndex];
    if (!scene) return "";

    const fallback =
      scene.stillPosterUrl ||
      scene.stillUrl ||
      (this.options.mode === "mobile"
        ? scene.stillMobile || scene.stillDesktop
        : scene.stillDesktop || scene.stillMobile) ||
      "";

    const raw =
      type === "first"
        ? scene.firstFramePosterUrl || fallback
        : type === "last"
        ? scene.lastFramePosterUrl || fallback
        : fallback;
    return this.resolveUrl(raw);
  }

  public async fetchBlob(rawUrl: string): Promise<string> {
    if (!rawUrl || this.isDestroyed) return rawUrl;
    if (this.blobCache.has(rawUrl)) {
      return this.blobCache.get(rawUrl)!;
    }
    if (this.fetchingBlobs.has(rawUrl)) {
      return this.fetchingBlobs.get(rawUrl)!;
    }

    const abortController = new AbortController();
    this.activeAbortControllers.set(rawUrl, abortController);

    const fetchPromise = (async () => {
      try {
        let blob: Blob | null = null;
        let cameFromPersistentCache = false;

        if (isVideoCachedPersisted(rawUrl)) {
          blob = await readPersistentVideoBlob(rawUrl);
          cameFromPersistentCache = blob !== null;
        }

        if (this.isDestroyed || abortController.signal.aborted) {
          return rawUrl;
        }

        if (!blob) {
          const response = await fetch(rawUrl, {
            mode: "cors",
            cache: "force-cache",
            signal: abortController.signal,
          });
          if (!response.ok || this.isDestroyed) {
            return rawUrl;
          }
          blob = await response.blob();
        }

        if (this.isDestroyed || !blob || blob.size <= 0) {
          return rawUrl;
        }

        if (blob.size < 1024) {
          const isTextOrMockType =
            blob.type.startsWith("text/") || blob.type.includes("json") || blob.type.includes("html");
          let isCorruptMockPayload = isTextOrMockType;
          if (!isCorruptMockPayload && typeof blob.slice === "function") {
            try {
              const headText = await blob.slice(0, 32).text();
              if (/^(mock_|<!doctype|<html|\{)/i.test(headText.trim())) {
                isCorruptMockPayload = true;
              }
            } catch {}
          }
          if (isCorruptMockPayload) {
            return rawUrl;
          }
        }

        if (!cameFromPersistentCache) {
          await persistVideoBlob(rawUrl, blob);
        }
        if (this.isDestroyed) {
          return rawUrl;
        }

        const objectUrl = URL.createObjectURL(blob);
        if (this.isDestroyed) {
          try {
            URL.revokeObjectURL(objectUrl);
          } catch {}
          return rawUrl;
        }
        this.blobCache.set(rawUrl, objectUrl);
        return objectUrl;
      } catch {
        return rawUrl;
      } finally {
        this.fetchingBlobs.delete(rawUrl);
        this.activeAbortControllers.delete(rawUrl);
      }
    })();

    this.fetchingBlobs.set(rawUrl, fetchPromise);
    return fetchPromise;
  }

  public evictDistantVideos(activeSceneIndex: number): void {
    const poolEntries = Array.from(this.pool.entries());

    for (const [index, item] of poolEntries) {
      const distance = Math.abs(index - activeSceneIndex);
      if (distance >= 2) {
        this.destroyVideoItem(item);
        this.pool.delete(index);
      }
    }

    const attachedItems = Array.from(this.pool.values()).filter(
      (i) => i.isAttached
    );
    if (attachedItems.length > this.options.maxVideoPoolSize) {
      attachedItems.sort(
        (a, b) =>
          Math.abs(b.sceneIndex - activeSceneIndex) -
          Math.abs(a.sceneIndex - activeSceneIndex)
      );

      while (attachedItems.length > this.options.maxVideoPoolSize) {
        const toEvict = attachedItems.shift();
        if (toEvict && toEvict.sceneIndex !== activeSceneIndex) {
          this.destroyVideoItem(toEvict);
          this.pool.delete(toEvict.sceneIndex);
        }
      }
    }
  }

  public destroyVideoItem(item: VideoPoolItem): void {
    const hdTimer = this.hdUpgradeTimers.get(item.sceneIndex);
    if (hdTimer) {
      clearTimeout(hdTimer);
      this.hdUpgradeTimers.delete(item.sceneIndex);
    }
    this.hdUpgradedScenes.delete(item.sceneIndex);

    const urlToAbort = item.rawUrl;
    const isUrlSharedInPool = Array.from(this.pool.values()).some(
      (other) => other !== item && other.rawUrl === urlToAbort
    );
    if (urlToAbort && !isUrlSharedInPool) {
      const ctrl = this.activeAbortControllers.get(urlToAbort);
      if (ctrl) {
        try { ctrl.abort(); } catch {}
        this.activeAbortControllers.delete(urlToAbort);
      }
    }

    disposeVideoPoolItemResources(item, this.blobCache, this.settleTimers);
  }

  public getOrCreateVideoElement(sceneIndex: number): VideoPoolItem | null {
    if (sceneIndex < 0 || sceneIndex >= this.scenes.length) return null;

    const rawUrl = this.resolveVideoUrl(sceneIndex);
    if (!rawUrl) return null;

    let item = this.pool.get(sceneIndex);

    if (!item) {
      item = createConfiguredVideoPoolItem(
        sceneIndex,
        rawUrl,
        this.options.mode,
        {
          getActiveSceneIndex: () => this.activeSceneIndex,
          setSeekingActive: (active) => {
            this.isSeekingActive = active;
          },
          hasAnySeekingInPool: () =>
            Array.from(this.pool.values()).some((i) => i.isSeeking),
          onPerformPendingSeek: (targetItem, nextTarget) => {
            this.performSeek(targetItem, nextTarget);
          },
        }
      );

      this.pool.set(sceneIndex, item);
    }

    item.lastUsedTimestamp = performance.now();

    if (!item.isAttached) {
      this.videoContainer.appendChild(item.videoElement);
      item.isAttached = true;
      this.evictDistantVideos(sceneIndex);

      if (this.options.preferBlobStreaming) {
        const cachedUrl = this.blobCache.get(rawUrl);
        if (cachedUrl) {
          item.objectUrl = cachedUrl;
          if (item.videoElement.src !== cachedUrl) {
            item.videoElement.src = cachedUrl;
            item.videoElement.load();
          }
          this.scheduleHdUpgrade(sceneIndex, item, rawUrl);
        } else {
          this.fetchBlob(rawUrl).then((url) => {
            if (url && item && item.isAttached) {
              item.objectUrl = url;
              if (item.videoElement.src !== url) {
                item.videoElement.src = url;
                item.videoElement.load();
              }
              this.scheduleHdUpgrade(sceneIndex, item, rawUrl);
            }
          });
        }
      } else {
        if (item.videoElement.src !== rawUrl) {
          item.videoElement.src = rawUrl;
          item.videoElement.load();
        }
        this.scheduleHdUpgrade(sceneIndex, item, rawUrl);
      }
    }

    return item;
  }

  public performSeek(item: VideoPoolItem, targetTime: number): void {
    const v = item.videoElement as HTMLVideoElement & {
      fastSeek?: (time: number) => void;
    };

    const existingTimer = this.settleTimers.get(item.sceneIndex);
    if (existingTimer) {
      clearTimeout(existingTimer);
      this.settleTimers.delete(item.sceneIndex);
    }

    if (v.seeking || (typeof v.readyState === "number" && v.readyState < 1)) {
      item.pendingSeekTime = targetTime;
      return;
    }

    item.pendingSeekTime = null;
    item.isSeeking = true;
    this.isSeekingActive = true;

    try {
      const timeDiff = Math.abs(v.currentTime - targetTime);
      if (timeDiff > 0.08 && typeof v.fastSeek === "function") {
        v.fastSeek(targetTime);

        const settleTimer = setTimeout(() => {
          try {
            if (
              !item.isSeeking &&
              !v.seeking &&
              Math.abs(v.currentTime - targetTime) > 0.01
            ) {
              v.currentTime = targetTime;
            }
          } catch {}
        }, 80);
        this.settleTimers.set(item.sceneIndex, settleTimer);
      } else {
        v.currentTime = targetTime;
      }
    } catch {
      item.isSeeking = false;
      this.isSeekingActive = Array.from(this.pool.values()).some((i) => i.isSeeking);
    }
  }

  public resetPool(): void {
    this.pool.forEach((item) => {
      this.destroyVideoItem(item);
    });
    this.pool.clear();
  }

  public destroy(): void {
    this.isDestroyed = true;
    this.activeAbortControllers.forEach((ctrl) => {
      try {
        ctrl.abort();
      } catch {}
    });
    this.activeAbortControllers.clear();

    this.settleTimers.forEach((t) => clearTimeout(t));
    this.settleTimers.clear();
    this.hdUpgradeTimers.forEach((t) => clearTimeout(t));
    this.hdUpgradeTimers.clear();
    this.hdUpgradedScenes.clear();

    this.resetPool();

    this.blobCache.forEach((objectUrl) => {
      if (objectUrl && objectUrl.startsWith("blob:")) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {}
      }
    });
    this.blobCache.clear();
    this.fetchingBlobs.clear();
  }
}
