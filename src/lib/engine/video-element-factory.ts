import { VideoPoolItem } from "./types";

export interface CreateVideoPoolItemCallbacks {
  getActiveSceneIndex: () => number;
  setSeekingActive: (active: boolean) => void;
  hasAnySeekingInPool: () => boolean;
  onPerformPendingSeek: (item: VideoPoolItem, nextTarget: number) => void;
}

export function createConfiguredVideoPoolItem(
  sceneIndex: number,
  rawUrl: string,
  mode: "desktop" | "mobile",
  callbacks: CreateVideoPoolItemCallbacks
): VideoPoolItem {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.autoplay = false;
  video.preload = "auto";
  if (/^https?:\/\//i.test(rawUrl)) {
    video.crossOrigin = "anonymous";
  }
  video.setAttribute("playsinline", "");
  video.setAttribute("webkit-playsinline", "");
  video.setAttribute("muted", "");
  video.setAttribute("tabindex", "-1");
  video.disablePictureInPicture = true;

  Object.assign(video.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    objectFit: "cover",
    objectPosition: "center center",
    opacity: "0",
    transition: "opacity 0.2s ease-out",
    willChange: "opacity",
    backgroundColor: "transparent",
  });

  const item: VideoPoolItem = {
    id: `video-scene-${sceneIndex}`,
    sceneIndex,
    videoElement: video,
    rawUrl,
    blobUrl: rawUrl,
    objectUrl: null,
    isAttached: false,
    lastUsedTimestamp: performance.now(),
    isLoaded: false,
    isSeeking: false,
    pendingSeekTime: null,
    aspectRatio: mode,
  };

  video.addEventListener("seeking", () => {
    item.isSeeking = true;
    callbacks.setSeekingActive(true);
  });

  video.addEventListener("seeked", () => {
    item.isSeeking = false;
    callbacks.setSeekingActive(callbacks.hasAnySeekingInPool());

    if (item.pendingSeekTime !== null) {
      const nextTarget = item.pendingSeekTime;
      item.pendingSeekTime = null;
      if (Math.abs(video.currentTime - nextTarget) > 0.015) {
        callbacks.onPerformPendingSeek(item, nextTarget);
      }
    }

    if (item.isLoaded) {
      video.style.opacity =
        item.sceneIndex === callbacks.getActiveSceneIndex() ? "1" : "0";
    }
  });

  const handleReady = () => {
    item.isLoaded = true;
    if (!item.isSeeking) {
      video.style.opacity =
        item.sceneIndex === callbacks.getActiveSceneIndex() ? "1" : "0";
    }
  };

  video.addEventListener("loadedmetadata", () => {
    if (item.pendingSeekTime !== null) {
      const target = item.pendingSeekTime;
      item.pendingSeekTime = null;
      try {
        video.currentTime = target;
      } catch {}
    } else if (!item.isLoaded && video.readyState >= 1 && video.currentTime === 0) {
      try {
        video.currentTime = 0.001;
      } catch {}
    }
    handleReady();
  });

  video.addEventListener("loadeddata", handleReady);
  video.addEventListener("canplay", handleReady);

  video.addEventListener("error", () => {
    item.isLoaded = false;
    item.isSeeking = false;
    callbacks.setSeekingActive(callbacks.hasAnySeekingInPool());
    video.style.opacity = "0";
  });

  return item;
}

export function disposeVideoPoolItemResources(
  item: VideoPoolItem,
  blobCache: Map<string, string>,
  settleTimers: Map<number, ReturnType<typeof setTimeout>>
): void {
  try {
    const timer = settleTimers.get(item.sceneIndex);
    if (timer) {
      clearTimeout(timer);
      settleTimers.delete(item.sceneIndex);
    }

    if (item.videoElement.parentNode) {
      item.videoElement.parentNode.removeChild(item.videoElement);
    }
    item.isAttached = false;

    item.videoElement.pause();
    item.videoElement.removeAttribute("src");
    item.videoElement.src = "";
    item.videoElement.load();

    if (item.objectUrl && item.objectUrl.startsWith("blob:")) {
      const revokedUrl = item.objectUrl;
      URL.revokeObjectURL(revokedUrl);
      item.objectUrl = null;
      for (const [k, v] of blobCache.entries()) {
        if (v === revokedUrl) {
          blobCache.delete(k);
        }
      }
    }
    if (item.rawUrl && blobCache.has(item.rawUrl)) {
      const cached = blobCache.get(item.rawUrl);
      if (cached && cached.startsWith("blob:")) {
        URL.revokeObjectURL(cached);
      }
      blobCache.delete(item.rawUrl);
    }

    item.isLoaded = false;
    item.isSeeking = false;
    item.pendingSeekTime = null;
  } catch {}
}
