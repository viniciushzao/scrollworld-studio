"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { clamp, smoothDamp } from "./frame-interpolator";
import { HdUpgradeHandle, startHdBackgroundUpgrade } from "./hd-upgrade-controller";
import {
  beginPrimaryVideoLoad,
  beginTransientVideoLoad,
  evictVideoBlob,
  hasVerifiedPersistentVideoBlob,
  isFastNetworkForDirectHd,
  isSaveDataEnabled,
  isVideoCachedPersisted,
  PreloadSubscription,
  subscribePreloadVideoBlob,
  waitForPrimaryVideoReady,
  warmUpVideoDecoder,
} from "./landing-preload";
import {
  createScrubSeekController,
  isValidMediaDuration,
  ScrubSeekController,
} from "./scrub-seek-controller";

export type DeviceMode = "desktop" | "mobile";

export interface UseScrollScrubVideoOptions {
  desktopSrc: string;
  mobileSrc: string;
  /** Optional full HD original master for deferred background upgrade on desktop */
  hdDesktopSrc?: string;
  /** Optional full HD master for deferred background upgrade on mobile */
  hdMobileSrc?: string;
  /** Delay (ms) after all transient downloads complete before starting HD fetch */
  hdDeferMs?: number;
  /** Primary sections load first; secondary sections wait until primary finishes */
  isPrimary?: boolean;
  /** Critically damped spring response time in seconds (0.14 - 0.35) */
  smoothTime?: number;
  /** Maps normalized scroll progress [0..1] to the active narrative chapter index */
  getChapterIndex?: (progress: number) => number;
  /** Runs inside the rAF loop on every interpolated frame update */
  onProgressFrame?: (progress: number, activeChapterIndex: number) => void;
}

export interface UseScrollScrubVideoResult {
  sectionRef: React.RefObject<HTMLDivElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  hdVideoRef: React.RefObject<HTMLVideoElement | null>;
  activeChapterIndex: number;
  isVideoLoaded: boolean;
  isHdReady: boolean;
  isBlobReady: boolean;
  loadProgress: number;
  hdLoadProgress: number;
  isHydrated: boolean;
  hasVideoError: boolean;
  deviceMode: DeviceMode;
  notifyHdTransitionSettled: () => void;
}

function resolveAbsoluteUrl(rawUrl: string): string {
  if (!rawUrl || rawUrl.startsWith("blob:")) return rawUrl;
  try {
    return new URL(rawUrl, window.location.href).href;
  } catch {
    return rawUrl;
  }
}

function measureSectionProgress(section: HTMLElement): number {
  const rect = section.getBoundingClientRect();
  const totalScroll = Math.max(section.offsetHeight - window.innerHeight, 1);
  return clamp(-rect.top / totalScroll, 0, 1);
}

/**
 * Scroll-linked HTML5 video scrubbing hook optimized for zero first-paint stalls,
 * Safari/iOS WebKit hardware seek tolerance, and safe responsive teardown.
 */
export function useScrollScrubVideo({
  desktopSrc,
  mobileSrc,
  hdDesktopSrc,
  hdMobileSrc,
  hdDeferMs,
  isPrimary = false,
  smoothTime = 0.22,
  getChapterIndex,
  onProgressFrame,
}: UseScrollScrubVideoOptions): UseScrollScrubVideoResult {
  const sectionRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hdVideoRef = useRef<HTMLVideoElement>(null);
  const seekCtrlRef = useRef<ScrubSeekController | null>(null);
  const hdSeekCtrlRef = useRef<ScrubSeekController | null>(null);
  const hdUpgradeRef = useRef<HdUpgradeHandle | null>(null);

  const [activeChapterIndex, setActiveChapterIndex] = useState(0);
  const [isVideoLoaded, setIsVideoLoaded] = useState(false);
  const [isHdReady, setIsHdReady] = useState(false);
  const [isBlobReady, setIsBlobReady] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);
  const [hdLoadProgress, setHdLoadProgress] = useState(0);
  const [isHydrated, setIsHydrated] = useState(false);
  const [hasVideoError, setHasVideoError] = useState(false);
  const [deviceMode, setDeviceMode] = useState<DeviceMode>("desktop");

  const notifyHdTransitionSettled = useCallback(() => {
    hdUpgradeRef.current?.notifyTransitionSettled();
  }, []);

  const targetProgressRef = useRef(0);
  const currentProgressRef = useRef(0);
  const velocityRef = useRef<{ val: number }>({ val: 0 });
  const lastChapterRef = useRef(0);
  const getChapterIndexRef = useRef(getChapterIndex);
  const onProgressFrameRef = useRef(onProgressFrame);

  useEffect(() => {
    getChapterIndexRef.current = getChapterIndex;
  }, [getChapterIndex]);

  useEffect(() => {
    onProgressFrameRef.current = onProgressFrame;
  }, [onProgressFrame]);

  // Sync breakpoint and scroll chapter before first client paint (prevents transition flash)
  useLayoutEffect(() => {
    const nextDevice: DeviceMode = window.innerWidth < 768 ? "mobile" : "desktop";
    setDeviceMode(nextDevice);

    if (isPrimary) {
      if ("scrollRestoration" in window.history) {
        window.history.scrollRestoration = "manual";
      }
      if (!window.location.hash && window.scrollY > 0) {
        window.scrollTo(0, 0);
      }
    }

    const section = sectionRef.current;
    if (section) {
      const initialProgress = measureSectionProgress(section);
      targetProgressRef.current = initialProgress;
      currentProgressRef.current = initialProgress;

      let initialChapter = 0;
      if (getChapterIndexRef.current) {
        initialChapter = getChapterIndexRef.current(initialProgress);
        lastChapterRef.current = initialChapter;
        setActiveChapterIndex(initialChapter);
      }
      onProgressFrameRef.current?.(initialProgress, initialChapter);
    }

    const rafId = requestAnimationFrame(() => {
      setIsHydrated(true);
    });
    return () => cancelAnimationFrame(rafId);
  }, [isPrimary]);

  // Track desktop/mobile breakpoint transitions across window resize
  useEffect(() => {
    const handleResize = () => {
      const nextMode: DeviceMode = window.innerWidth < 768 ? "mobile" : "desktop";
      setDeviceMode((prev) => (prev === nextMode ? prev : nextMode));
    };

    window.addEventListener("resize", handleResize, { passive: true });
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Preload lifecycle, Blob ObjectURL ownership, Safari warmup, and error fallback
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const actualDeviceMode: DeviceMode = window.innerWidth < 768 ? "mobile" : "desktop";
    if (deviceMode !== actualDeviceMode) {
      setDeviceMode(actualDeviceMode);
      return;
    }

    const initialRawUrl = deviceMode === "mobile" ? mobileSrc : desktopSrc;
    const hdRawUrl = deviceMode === "mobile" ? (hdMobileSrc ?? "") : (hdDesktopSrc ?? "");
    if (!initialRawUrl) return;

    const preferDirectHd = Boolean(
      hdRawUrl &&
        hdRawUrl !== initialRawUrl &&
        !isSaveDataEnabled() &&
        ((isPrimary && isFastNetworkForDirectHd()) || isVideoCachedPersisted(hdRawUrl))
    );
    const primaryBootRawUrl = preferDirectHd ? hdRawUrl : initialRawUrl;

    let cancelled = false;
    let activeRawUrl = primaryBootRawUrl;
    let fallbackAttempted = false;
    let hdBootFailed = false;
    let gpuWarmed = false;
    let hdGpuWarmed = false;
    let warmupInFlight = false;
    let initialSyncStarted = false;
    let initialSeekPending = false;
    let revealed = false;
    let gestureAttached = false;
    let activeSubscription: PreloadSubscription | null = null;
    let revealFallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let metadataWakeTimer: ReturnType<typeof setTimeout> | null = null;
    const releasePrimaryBarrier = isPrimary ? beginPrimaryVideoLoad() : null;
    const releaseTransientBarrier = beginTransientVideoLoad();

    setIsVideoLoaded(false);
    setIsHdReady(false);
    setIsBlobReady(false);
    setLoadProgress(0);
    setHdLoadProgress(0);
    setHasVideoError(false);

    let seekCtrl = createScrubSeekController(video);
    seekCtrlRef.current = seekCtrl;

    const clearRevealTimer = () => {
      if (revealFallbackTimer !== null) {
        clearTimeout(revealFallbackTimer);
        revealFallbackTimer = null;
      }
    };

    const clearMetadataWakeTimer = () => {
      if (metadataWakeTimer !== null) {
        clearTimeout(metadataWakeTimer);
        metadataWakeTimer = null;
      }
    };

    const scheduleHdUpgrade = () => {
      const hdVideo = hdVideoRef.current;
      if (cancelled || !hdVideo || !hdRawUrl || hdRawUrl === activeRawUrl) return;
      hdUpgradeRef.current?.destroy();
      hdUpgradeRef.current = startHdBackgroundUpgrade({
        transientVideo: video,
        hdVideo,
        hdRawUrl,
        initialRawUrl: activeRawUrl,
        deferMs: hdDeferMs,
        isPrimary,
        getProgress: () => currentProgressRef.current,
        transientSeekCtrl: seekCtrl,
        hdSeekCtrlRef,
        onProgress: (pct) => {
          if (!cancelled) setHdLoadProgress(pct);
        },
        onPromoted: () => {
          if (cancelled) return;
          setHdLoadProgress(100);
          setIsHdReady(true);
          if (hdUpgradeRef.current?.isDecoderWarmed()) {
            hdGpuWarmed = true;
            gpuWarmed = true;
            detachGestureListeners();
          }
        },
        onDemoted: () => {
          if (cancelled) return;
          setIsHdReady(false);
          if (!video.getAttribute("src") && activeRawUrl) {
            if (!seekCtrlRef.current) {
              seekCtrl = createScrubSeekController(video);
              seekCtrlRef.current = seekCtrl;
            }
            void attachSourceUrl(activeRawUrl);
          }
        },
        onCrossfadeSettled: () => {
          if (cancelled) return;
          seekCtrl.destroy();
          if (seekCtrlRef.current === seekCtrl) {
            seekCtrlRef.current = null;
          }
          activeSubscription?.release();
          activeSubscription = null;
          video.pause();
          video.removeAttribute("src");
          video.load();
        },
      });
    };

    const revealVideo = () => {
      if (cancelled || revealed) return;
      revealed = true;
      clearRevealTimer();
      setIsVideoLoaded(true);
      if (hdRawUrl && activeRawUrl === hdRawUrl) {
        setHdLoadProgress(100);
        setIsHdReady(true);
        return;
      }
      if (!hdBootFailed) {
        scheduleHdUpgrade();
      }
    };

    const warmUpActiveElement = async (
      el: HTMLVideoElement,
      ctrl: ScrubSeekController | null
    ): Promise<boolean> => {
      if (cancelled || el.readyState < 2 || el.seeking) return false;
      const warmed = await warmUpVideoDecoder(el);
      if (cancelled || !warmed) return false;
      if (isValidMediaDuration(el.duration)) {
        const desiredTime = currentProgressRef.current * el.duration;
        if (Math.abs(el.currentTime - desiredTime) > 0.004) {
          ctrl?.performSeek(desiredTime);
        }
      }
      return true;
    };

    const runGpuWarmup = async (): Promise<boolean> => {
      if (cancelled || warmupInFlight) return false;
      warmupInFlight = true;

      let warmedTransient = gpuWarmed;
      if (hdUpgradeRef.current?.isPromoted()) {
        gpuWarmed = true;
        warmedTransient = true;
      } else if (!gpuWarmed) {
        warmedTransient = await warmUpActiveElement(video, seekCtrl);
        if (warmedTransient) gpuWarmed = true;
      }

      if (hdUpgradeRef.current?.isDecoderWarmed()) {
        hdGpuWarmed = true;
      }

      const hdEl = hdVideoRef.current;
      if (!cancelled && hdUpgradeRef.current?.isPromoted() && !hdGpuWarmed && hdEl) {
        hdGpuWarmed = await warmUpActiveElement(hdEl, hdSeekCtrlRef.current);
      }

      warmupInFlight = false;
      if (cancelled) return false;

      const needsHdWarmup = Boolean(
        hdRawUrl && hdRawUrl !== activeRawUrl && !isSaveDataEnabled() && !hdGpuWarmed
      );
      if (gpuWarmed && !needsHdWarmup) {
        detachGestureListeners();
      }
      return warmedTransient;
    };

    const handleGestureUnlock = () => {
      void runGpuWarmup();
    };

    const attachGestureListeners = () => {
      if (gestureAttached) return;
      gestureAttached = true;
      window.addEventListener("touchstart", handleGestureUnlock, { passive: true });
      window.addEventListener("pointerdown", handleGestureUnlock, { passive: true });
    };

    const detachGestureListeners = () => {
      if (!gestureAttached) return;
      gestureAttached = false;
      window.removeEventListener("touchstart", handleGestureUnlock);
      window.removeEventListener("pointerdown", handleGestureUnlock);
    };

    const syncInitialFrameOrSeek = () => {
      if (cancelled || initialSyncStarted || video.readyState < 2) return;
      initialSyncStarted = true;

      const section = sectionRef.current;
      if (section) {
        const progress = measureSectionProgress(section);
        targetProgressRef.current = progress;
        currentProgressRef.current = progress;
      }

      if (isValidMediaDuration(video.duration) && currentProgressRef.current > 0.002) {
        initialSeekPending = true;
        seekCtrl.performSeek(currentProgressRef.current * video.duration);
        if (!video.seeking && !seekCtrl.isLockActive()) {
          initialSeekPending = false;
          void runGpuWarmup().finally(() => {
            revealVideo();
          });
        } else {
          revealFallbackTimer = setTimeout(revealVideo, 450);
        }
      } else {
        void runGpuWarmup().finally(() => {
          revealVideo();
        });
      }
    };

    const handleLoadedMetadata = () => {
      if (cancelled || initialSyncStarted) return;
      if (video.readyState >= 2) {
        clearMetadataWakeTimer();
        syncInitialFrameOrSeek();
        return;
      }
      if (video.readyState === 1 && isValidMediaDuration(video.duration) && metadataWakeTimer === null) {
        metadataWakeTimer = setTimeout(() => {
          metadataWakeTimer = null;
          if (cancelled || initialSyncStarted) return;
          if (video.readyState >= 2) {
            syncInitialFrameOrSeek();
            return;
          }
          if (video.readyState === 1 && isValidMediaDuration(video.duration)) {
            const section = sectionRef.current;
            if (section) {
              const progress = measureSectionProgress(section);
              targetProgressRef.current = progress;
              currentProgressRef.current = progress;
            }
            const desiredTime = currentProgressRef.current * video.duration;
            const wakeTime =
              desiredTime > 0.003 ? desiredTime : Math.min(0.003, video.duration * 0.5);
            initialSyncStarted = true;
            initialSeekPending = true;
            seekCtrl.performSeek(wakeTime);
            revealFallbackTimer = setTimeout(revealVideo, 450);
          }
        }, 60);
      }
    };

    const handleLoadedData = () => {
      clearMetadataWakeTimer();
      syncInitialFrameOrSeek();
    };

    const handleCanPlay = () => {
      clearMetadataWakeTimer();
      seekCtrl.handleCanPlay();
      if (!initialSyncStarted) {
        syncInitialFrameOrSeek();
      } else if (initialSeekPending && !video.seeking) {
        initialSeekPending = false;
        void runGpuWarmup().finally(() => {
          revealVideo();
        });
      }
    };

    const handleSeeked = () => {
      clearMetadataWakeTimer();
      seekCtrl.handleSeeked();
      if (initialSeekPending && !video.seeking) {
        initialSeekPending = false;
        void runGpuWarmup().finally(() => {
          revealVideo();
        });
      }
    };

    const attachSourceUrl = async (rawUrl: string) => {
      if (cancelled) return;
      activeRawUrl = rawUrl;
      initialSyncStarted = false;
      initialSeekPending = false;
      clearMetadataWakeTimer();
      seekCtrl.resetLock();

      activeSubscription?.release();
      const sub = subscribePreloadVideoBlob(rawUrl, {
        priority: isPrimary ? "high" : "low",
        onProgress: (pct) => {
          if (!cancelled) setLoadProgress(pct);
        },
      });
      activeSubscription = sub;

      const result = await sub.promise;
      if (cancelled) return;

      if (activeRawUrl === primaryBootRawUrl || activeRawUrl === initialRawUrl) {
        releasePrimaryBarrier?.();
        releaseTransientBarrier();
      }

      setIsBlobReady(result.isBlob);

      const nextNormalized = resolveAbsoluteUrl(result.objectUrl);
      const currentNormalized = resolveAbsoluteUrl(video.currentSrc || video.src || "");

      if (currentNormalized !== nextNormalized) {
        video.src = result.objectUrl;
        video.load();
      }

      if (video.readyState >= 2) {
        syncInitialFrameOrSeek();
      } else if (video.readyState === 1) {
        handleLoadedMetadata();
      }
    };

    const handleVideoError = () => {
      if (cancelled || hdUpgradeRef.current?.isPromoted()) return;
      clearMetadataWakeTimer();
      evictVideoBlob(activeRawUrl);
      setIsBlobReady(false);

      if (activeRawUrl === hdRawUrl && initialRawUrl && hdRawUrl !== initialRawUrl) {
        hdBootFailed = true;
        setLoadProgress(0);
        setHdLoadProgress(0);
        setIsHdReady(false);
        void attachSourceUrl(initialRawUrl);
        return;
      }

      if (!fallbackAttempted && deviceMode === "mobile" && desktopSrc && activeRawUrl !== desktopSrc) {
        fallbackAttempted = true;
        setLoadProgress(0);
        void attachSourceUrl(desktopSrc);
        return;
      }

      clearRevealTimer();
      setHasVideoError(true);
      releasePrimaryBarrier?.();
      releaseTransientBarrier();
    };

    attachGestureListeners();
    video.addEventListener("loadedmetadata", handleLoadedMetadata);
    video.addEventListener("loadeddata", handleLoadedData);
    video.addEventListener("canplay", handleCanPlay);
    video.addEventListener("seeked", handleSeeked);
    video.addEventListener("error", handleVideoError);

    void (async () => {
      if (!isPrimary) {
        await waitForPrimaryVideoReady();
      }
      if (cancelled) return;
      let bootUrl = primaryBootRawUrl;
      if (
        bootUrl === hdRawUrl &&
        !(isPrimary && isFastNetworkForDirectHd()) &&
        !(await hasVerifiedPersistentVideoBlob(hdRawUrl))
      ) {
        bootUrl = initialRawUrl;
      }
      if (cancelled) return;
      await attachSourceUrl(bootUrl);
    })();

    return () => {
      cancelled = true;
      hdUpgradeRef.current?.destroy();
      hdUpgradeRef.current = null;
      releasePrimaryBarrier?.();
      releaseTransientBarrier();
      activeSubscription?.release();
      activeSubscription = null;
      clearMetadataWakeTimer();
      clearRevealTimer();
      seekCtrl.destroy();
      if (seekCtrlRef.current === seekCtrl) {
        seekCtrlRef.current = null;
      }
      detachGestureListeners();
      video.removeEventListener("loadedmetadata", handleLoadedMetadata);
      video.removeEventListener("loadeddata", handleLoadedData);
      video.removeEventListener("canplay", handleCanPlay);
      video.removeEventListener("seeked", handleSeeked);
      video.removeEventListener("error", handleVideoError);
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [isPrimary, desktopSrc, mobileSrc, hdDesktopSrc, hdMobileSrc, hdDeferMs, deviceMode]);

  // Smooth-damped rAF interpolation driven by passive window scroll events
  useEffect(() => {
    let rafId: number | null = null;
    let lastTimestamp = performance.now();

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const syncProgressAndChapters = (nextProgress: number) => {
      let currentChapter = lastChapterRef.current;
      if (getChapterIndexRef.current) {
        const nextChapter = getChapterIndexRef.current(nextProgress);
        if (nextChapter !== lastChapterRef.current) {
          lastChapterRef.current = nextChapter;
          setActiveChapterIndex(nextChapter);
        }
        currentChapter = nextChapter;
      }

      onProgressFrameRef.current?.(nextProgress, currentChapter);

      const hdUpgrade = hdUpgradeRef.current;
      if (hdUpgrade?.isPromoted()) {
        const hdVideo = hdVideoRef.current;
        if (hdVideo && hdVideo.readyState >= 1 && isValidMediaDuration(hdVideo.duration)) {
          hdSeekCtrlRef.current?.performSeek(nextProgress * hdVideo.duration);
        }
        if (hdUpgrade.isCrossfading()) {
          const video = videoRef.current;
          if (video && video.readyState >= 1 && isValidMediaDuration(video.duration)) {
            seekCtrlRef.current?.performSeek(nextProgress * video.duration);
          }
        }
        return;
      }

      const video = videoRef.current;
      if (video && video.readyState >= 1 && isValidMediaDuration(video.duration)) {
        seekCtrlRef.current?.performSeek(nextProgress * video.duration);
      }
    };

    const tick = (now: number) => {
      const dt = Math.min((now - lastTimestamp) / 1000, 0.05);
      lastTimestamp = now;

      const target = targetProgressRef.current;
      const current = currentProgressRef.current;
      const diff = Math.abs(target - current);

      if (diff >= 0.0004) {
        const damped = smoothDamp(current, target, velocityRef.current, smoothTime, dt);
        currentProgressRef.current = damped;
        syncProgressAndChapters(damped);
        rafId = requestAnimationFrame(tick);
      } else {
        currentProgressRef.current = target;
        velocityRef.current.val = 0;
        syncProgressAndChapters(target);
        rafId = null;
      }
    };

    const handleScroll = () => {
      const section = sectionRef.current;
      if (!section) return;

      targetProgressRef.current = measureSectionProgress(section);
      if (rafId === null) {
        lastTimestamp = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll, { passive: true });

    return () => {
      stopLoop();
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, [smoothTime]);

  return {
    sectionRef,
    videoRef,
    hdVideoRef,
    activeChapterIndex,
    isVideoLoaded,
    isHdReady,
    isBlobReady,
    loadProgress,
    hdLoadProgress,
    isHydrated,
    hasVideoError,
    deviceMode,
    notifyHdTransitionSettled,
  };
}
