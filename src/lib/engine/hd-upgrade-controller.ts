"use client";

import { clamp } from "./frame-interpolator";
import {
  evictVideoBlob,
  isSaveDataEnabled,
  PreloadSubscription,
  subscribePreloadVideoBlob,
  waitForAllTransientVideosReady,
  waitForPrimaryVideoReady,
  warmUpVideoDecoder,
} from "./landing-preload";
import {
  createScrubSeekController,
  isValidMediaDuration,
  ScrubSeekController,
} from "./scrub-seek-controller";

const DEFAULT_HD_DEFER_MS = 250;
const INITIAL_SEEK_FALLBACK_MS = 450;
const CROSSFADE_SETTLE_FALLBACK_MS = 420;
const METADATA_WAKE_DELAY_MS = 60;

export interface HdUpgradeParams {
  transientVideo: HTMLVideoElement;
  hdVideo: HTMLVideoElement;
  hdRawUrl: string;
  initialRawUrl: string;
  deferMs?: number;
  isPrimary?: boolean;
  getProgress: () => number;
  transientSeekCtrl?: ScrubSeekController;
  hdSeekCtrlRef: { current: ScrubSeekController | null };
  onProgress?: (percent: number) => void;
  onPromoted: () => void;
  onDemoted?: () => void;
  onCrossfadeSettled?: () => void;
}

export interface HdUpgradeHandle {
  notifyTransitionSettled: () => void;
  isPromoted: () => boolean;
  isCrossfading: () => boolean;
  isDecoderWarmed: () => boolean;
  destroy: () => void;
}

const NOOP_HANDLE: HdUpgradeHandle = {
  notifyTransitionSettled: () => undefined,
  isPromoted: () => false,
  isCrossfading: () => false,
  isDecoderWarmed: () => false,
  destroy: () => undefined,
};

function waitAbortable(
  ms: number,
  isDestroyed: () => boolean,
  registerTimer: (id: ReturnType<typeof setTimeout> | null) => void
): Promise<boolean> {
  if (ms <= 0) return Promise.resolve(!isDestroyed());
  return new Promise<boolean>((resolve) => {
    const id = setTimeout(() => {
      registerTimer(null);
      resolve(!isDestroyed());
    }, ms);
    registerTimer(id);
  });
}

/**
 * Coordinates tier-3 background download, pre-reveal timestamp synchronization,
 * dual-video opacity promotion, and transient resource release for HD master assets.
 */
export function startHdBackgroundUpgrade({
  transientVideo,
  hdVideo,
  hdRawUrl,
  initialRawUrl,
  deferMs = DEFAULT_HD_DEFER_MS,
  isPrimary = false,
  getProgress,
  hdSeekCtrlRef,
  onProgress,
  onPromoted,
  onDemoted,
  onCrossfadeSettled,
}: HdUpgradeParams): HdUpgradeHandle {
  if (!hdRawUrl || hdRawUrl === initialRawUrl || isSaveDataEnabled()) {
    return NOOP_HANDLE;
  }

  let destroyed = false;
  let promoted = false;
  let crossfading = false;
  let settled = false;
  let mediaInitialized = false;
  let initialSyncWaiting = false;
  let wakeSeekIssued = false;
  let warmUpAttempted = false;
  let listenersAttached = false;
  let decoderWarmed = false;
  let resyncCount = 0;
  let syncFallbackExtensions = 0;

  let deferTimer: ReturnType<typeof setTimeout> | null = null;
  let metadataWakeTimer: ReturnType<typeof setTimeout> | null = null;
  let syncFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let settleFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let rvfcFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let hdSubscription: PreloadSubscription | null = null;
  let hdSeekCtrl: ScrubSeekController | null = null;

  const clearMetadataWake = () => {
    if (metadataWakeTimer !== null) {
      clearTimeout(metadataWakeTimer);
      metadataWakeTimer = null;
    }
  };

  const clearSyncFallback = () => {
    if (syncFallbackTimer !== null) {
      clearTimeout(syncFallbackTimer);
      syncFallbackTimer = null;
    }
  };

  const clearSettleFallback = () => {
    if (settleFallbackTimer !== null) {
      clearTimeout(settleFallbackTimer);
      settleFallbackTimer = null;
    }
  };

  const clearRvfcFallback = () => {
    if (rvfcFallbackTimer !== null) {
      clearTimeout(rvfcFallbackTimer);
      rvfcFallbackTimer = null;
    }
  };

  const settleCrossfade = () => {
    if (destroyed || settled || !promoted) return;
    settled = true;
    crossfading = false;
    clearSettleFallback();
    onCrossfadeSettled?.();
  };

  const promote = () => {
    if (destroyed || promoted) return;
    if (hdVideo.seeking || hdVideo.readyState < 2) return;
    if (hdVideo.videoWidth > 0 && Math.max(hdVideo.videoWidth, hdVideo.videoHeight) < 1080) {
      return;
    }
    clearMetadataWake();
    clearSyncFallback();
    clearRvfcFallback();
    initialSyncWaiting = false;

    const finalizePromote = () => {
      clearRvfcFallback();
      if (destroyed || promoted || hdVideo.seeking || hdVideo.readyState < 2) return;
      promoted = true;
      crossfading = true;
      onPromoted();
      settleFallbackTimer = setTimeout(settleCrossfade, CROSSFADE_SETTLE_FALLBACK_MS);
    };

    const videoWithRvfc = hdVideo as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
    };
    if (typeof videoWithRvfc.requestVideoFrameCallback === "function") {
      let fired = false;
      rvfcFallbackTimer = setTimeout(() => {
        rvfcFallbackTimer = null;
        if (!fired) {
          fired = true;
          finalizePromote();
        }
      }, 120);
      try {
        videoWithRvfc.requestVideoFrameCallback(() => {
          if (fired) return;
          fired = true;
          clearRvfcFallback();
          finalizePromote();
        });
        return;
      } catch {
        clearRvfcFallback();
      }
    }

    finalizePromote();
  };

  const scheduleSyncFallback = () => {
    clearSyncFallback();
    syncFallbackTimer = setTimeout(() => {
      syncFallbackTimer = null;
      if (destroyed || !initialSyncWaiting || promoted) return;
      if ((hdVideo.seeking || hdVideo.readyState < 2) && syncFallbackExtensions < 4) {
        syncFallbackExtensions += 1;
        if (hdVideo.readyState >= 1 && isValidMediaDuration(hdVideo.duration)) {
          const retryTime = clamp(getProgress(), 0, 1) * hdVideo.duration;
          hdSeekCtrl?.performSeek(retryTime);
        }
        scheduleSyncFallback();
        return;
      }
      if (!hdVideo.seeking && hdVideo.readyState >= 2) {
        promote();
      }
    }, INITIAL_SEEK_FALLBACK_MS);
  };

  const completeInitialSync = () => {
    if (destroyed || !initialSyncWaiting || hdVideo.seeking) return;
    clearSyncFallback();

    if (isValidMediaDuration(hdVideo.duration)) {
      const latestTime = clamp(getProgress(), 0, 1) * hdVideo.duration;
      if (Math.abs(hdVideo.currentTime - latestTime) > 0.06 && resyncCount < 1) {
        resyncCount += 1;
        hdSeekCtrl?.performSeek(latestTime);
        if (hdVideo.seeking || hdSeekCtrl?.isLockActive()) {
          scheduleSyncFallback();
          return;
        }
      }
    }

    if (wakeSeekIssued && !warmUpAttempted && hdVideo.readyState >= 2) {
      warmUpAttempted = true;
      void warmUpVideoDecoder(hdVideo)
        .then((warmed) => {
          decoderWarmed = warmed;
        })
        .finally(() => {
          if (destroyed || promoted) return;
          if (isValidMediaDuration(hdVideo.duration)) {
            const latestTime = clamp(getProgress(), 0, 1) * hdVideo.duration;
            if (Math.abs(hdVideo.currentTime - latestTime) > 0.004) {
              hdSeekCtrl?.performSeek(latestTime);
              if (hdVideo.seeking || hdSeekCtrl?.isLockActive()) {
                initialSyncWaiting = true;
                scheduleSyncFallback();
                return;
              }
            }
          }
          initialSyncWaiting = false;
          promote();
        });
      return;
    }

    initialSyncWaiting = false;
    promote();
  };

  const handleLoadedOrCanPlay = () => {
    clearMetadataWake();
    hdSeekCtrl?.handleCanPlay();
    if (destroyed) return;
    if (initialSyncWaiting) {
      if (!hdVideo.seeking && hdVideo.readyState >= 2) {
        completeInitialSync();
      }
      return;
    }
    if (mediaInitialized) return;
    if (hdVideo.readyState < 2 || !isValidMediaDuration(hdVideo.duration)) return;
    mediaInitialized = true;
    warmUpAttempted = true;

    void warmUpVideoDecoder(hdVideo)
      .then((warmed) => {
        decoderWarmed = warmed;
      })
      .finally(() => {
        if (destroyed || promoted) return;
        if (!isValidMediaDuration(hdVideo.duration)) return;

        const currentProgress = clamp(getProgress(), 0, 1);
        const targetTime = currentProgress * hdVideo.duration;
        if (targetTime > 0.002 || Math.abs(hdVideo.currentTime - targetTime) > 0.004) {
          hdSeekCtrl?.performSeek(targetTime);
        }

        if (
          hdVideo.seeking ||
          hdSeekCtrl?.isLockActive() ||
          Math.abs(hdVideo.currentTime - targetTime) > 0.004
        ) {
          initialSyncWaiting = true;
          syncFallbackExtensions = 0;
          scheduleSyncFallback();
          return;
        }

        promote();
      });
  };

  const handleLoadedMetadata = () => {
    if (destroyed || promoted || mediaInitialized) return;
    if (hdVideo.readyState >= 2) {
      handleLoadedOrCanPlay();
      return;
    }
    if (
      hdVideo.readyState === 1 &&
      isValidMediaDuration(hdVideo.duration) &&
      metadataWakeTimer === null
    ) {
      metadataWakeTimer = setTimeout(() => {
        metadataWakeTimer = null;
        if (destroyed || promoted || mediaInitialized) return;
        if (hdVideo.readyState >= 2) {
          handleLoadedOrCanPlay();
          return;
        }
        if (hdVideo.readyState === 1 && isValidMediaDuration(hdVideo.duration)) {
          mediaInitialized = true;
          wakeSeekIssued = true;
          initialSyncWaiting = true;
          syncFallbackExtensions = 0;
          const targetTime = clamp(getProgress(), 0, 1) * hdVideo.duration;
          const wakeTime =
            targetTime > 0.003 ? targetTime : Math.min(0.003, hdVideo.duration * 0.5);
          hdSeekCtrl?.performSeek(wakeTime);
          scheduleSyncFallback();
        }
      }, METADATA_WAKE_DELAY_MS);
    }
  };

  const handleSeeked = () => {
    hdSeekCtrl?.handleSeeked();
    if (!destroyed && initialSyncWaiting && !hdVideo.seeking) {
      completeInitialSync();
    }
  };

  const detachMedia = () => {
    if (!listenersAttached) return;
    listenersAttached = false;
    hdVideo.removeEventListener("loadedmetadata", handleLoadedMetadata);
    hdVideo.removeEventListener("loadeddata", handleLoadedOrCanPlay);
    hdVideo.removeEventListener("canplay", handleLoadedOrCanPlay);
    hdVideo.removeEventListener("seeked", handleSeeked);
    hdVideo.removeEventListener("error", handleMediaError);
  };

  const handleMediaError = () => {
    const wasPromoted = promoted;
    promoted = false;
    crossfading = false;
    initialSyncWaiting = false;
    evictVideoBlob(hdRawUrl);
    clearMetadataWake();
    clearSyncFallback();
    clearSettleFallback();
    detachMedia();
    hdSeekCtrl?.destroy();
    if (hdSeekCtrlRef.current === hdSeekCtrl) {
      hdSeekCtrlRef.current = null;
    }
    hdSeekCtrl = null;
    hdSubscription?.release();
    hdSubscription = null;
    hdVideo.pause();
    hdVideo.removeAttribute("src");
    hdVideo.load();
    if (!destroyed && wasPromoted) {
      onDemoted?.();
    }
  };

  void (async () => {
    if (isPrimary) {
      await waitForPrimaryVideoReady();
    } else {
      await waitForAllTransientVideosReady();
    }
    if (destroyed) return;

    const shouldProceed = await waitAbortable(
      deferMs,
      () => destroyed,
      (id) => {
        deferTimer = id;
      }
    );
    if (!shouldProceed) return;

    const sub = subscribePreloadVideoBlob(hdRawUrl, {
      priority: isPrimary ? "high" : "low",
      onProgress,
    });
    if (destroyed) {
      sub.release();
      return;
    }
    hdSubscription = sub;

    const result = await sub.promise;
    if (destroyed) return;

    // Require a completely downloaded in-memory Blob before disturbing active playback
    if (!result.isBlob || transientVideo.readyState < 0) {
      sub.release();
      if (hdSubscription === sub) hdSubscription = null;
      return;
    }

    hdSeekCtrl = createScrubSeekController(hdVideo);
    hdSeekCtrlRef.current = hdSeekCtrl;

    listenersAttached = true;
    hdVideo.addEventListener("loadedmetadata", handleLoadedMetadata);
    hdVideo.addEventListener("loadeddata", handleLoadedOrCanPlay);
    hdVideo.addEventListener("canplay", handleLoadedOrCanPlay);
    hdVideo.addEventListener("seeked", handleSeeked);
    hdVideo.addEventListener("error", handleMediaError);

    hdVideo.preload = "auto";
    hdVideo.src = result.objectUrl;
    hdVideo.load();

    if (hdVideo.readyState >= 2) {
      handleLoadedOrCanPlay();
    } else if (hdVideo.readyState === 1) {
      handleLoadedMetadata();
    }
  })();

  return {
    notifyTransitionSettled: settleCrossfade,
    isPromoted: () => promoted,
    isCrossfading: () => crossfading,
    isDecoderWarmed: () => decoderWarmed,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      if (deferTimer !== null) {
        clearTimeout(deferTimer);
        deferTimer = null;
      }
      clearMetadataWake();
      clearSyncFallback();
      clearSettleFallback();
      clearRvfcFallback();
      detachMedia();
      hdSeekCtrl?.destroy();
      if (hdSeekCtrlRef.current === hdSeekCtrl) {
        hdSeekCtrlRef.current = null;
      }
      hdSeekCtrl = null;
      hdSubscription?.release();
      hdSubscription = null;
      hdVideo.pause();
      hdVideo.removeAttribute("src");
      hdVideo.load();
    },
  };
}
