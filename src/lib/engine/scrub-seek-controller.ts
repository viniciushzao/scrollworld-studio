/**
 * Finite-state seek lock controller for HTML5 scroll-scrubbing.
 *
 * Designed specifically for Safari/iOS WebKit hardware decoders:
 * - Honors `video.seeking` without interrupting decodes > 120ms
 * - Clears stale queued seek coordinates when scroll reverses onto current frame
 * - Recovers via configurable watchdog timer if WebKit drops `seeked` events
 * - Rejects `Infinity`, `NaN`, and non-positive media durations before seeking
 */

const DEFAULT_WATCHDOG_MS = 350;
const DEFAULT_MIN_DELTA_SECONDS = 0.002;
const MAX_SEEKING_EXTENSIONS = 3;

export interface ScrubSeekControllerOptions {
  now?: () => number;
  seekWatchdogMs?: number;
  seekMinDeltaSeconds?: number;
}

export interface ScrubSeekController {
  performSeek: (time: number) => void;
  handleSeeked: () => void;
  handleCanPlay: () => void;
  resetLock: () => void;
  getPendingSeekTime: () => number | null;
  isLockActive: () => boolean;
  destroy: () => void;
}

/**
 * Validates that a media duration is finite and strictly greater than zero.
 */
export function isValidMediaDuration(duration: number): boolean {
  return Number.isFinite(duration) && duration > 0;
}

/**
 * Creates a seek state machine bound to a specific HTMLVideoElement.
 */
export function createScrubSeekController(
  video: HTMLVideoElement,
  options?: ScrubSeekControllerOptions
): ScrubSeekController {
  const seekWatchdogMs = options?.seekWatchdogMs ?? DEFAULT_WATCHDOG_MS;
  const minDeltaSeconds = options?.seekMinDeltaSeconds ?? DEFAULT_MIN_DELTA_SECONDS;

  let seekLock = false;
  let pendingSeekTime: number | null = null;
  let watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  let seekingExtensions = 0;
  let destroyed = false;

  const clearWatchdog = () => {
    if (watchdogTimer !== null) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
  };

  const commitSeek = (targetTime: number) => {
    if (destroyed || video.readyState < 1 || !isValidMediaDuration(video.duration)) {
      return;
    }

    const clamped = Math.max(0, Math.min(targetTime, video.duration));
    if (Math.abs(clamped - video.currentTime) < minDeltaSeconds) {
      return;
    }

    seekLock = true;
    seekingExtensions = 0;
    clearWatchdog();
    watchdogTimer = setTimeout(onWatchdogTimeout, seekWatchdogMs);

    try {
      video.currentTime = clamped;
    } catch {
      seekLock = false;
      clearWatchdog();
    }
  };

  const flushPending = () => {
    if (destroyed || pendingSeekTime === null) return;
    const next = pendingSeekTime;
    pendingSeekTime = null;
    commitSeek(next);
  };

  const onWatchdogTimeout = () => {
    watchdogTimer = null;
    if (destroyed) return;

    // Wait briefly if WebKit reports hardware decoder still mid-frame
    if (video.seeking && seekingExtensions < MAX_SEEKING_EXTENSIONS) {
      seekingExtensions += 1;
      watchdogTimer = setTimeout(onWatchdogTimeout, seekWatchdogMs);
      return;
    }

    seekLock = false;
    seekingExtensions = 0;
    flushPending();
  };

  const performSeek = (time: number) => {
    if (
      destroyed ||
      !Number.isFinite(time) ||
      video.readyState < 1 ||
      !isValidMediaDuration(video.duration)
    ) {
      return;
    }

    const clamped = Math.max(0, Math.min(time, video.duration));

    // Reversal onto currently displayed frame cancels any stale opposite-direction queue
    if (Math.abs(clamped - video.currentTime) < minDeltaSeconds) {
      pendingSeekTime = null;
      return;
    }

    if (seekLock || video.seeking) {
      pendingSeekTime = clamped;
      if (watchdogTimer === null) {
        seekingExtensions = 0;
        watchdogTimer = setTimeout(onWatchdogTimeout, seekWatchdogMs);
      }
      return;
    }

    pendingSeekTime = null;
    commitSeek(clamped);
  };

  const handleSeeked = () => {
    if (destroyed || video.seeking) return;
    clearWatchdog();
    seekLock = false;
    seekingExtensions = 0;
    flushPending();
  };

  const handleCanPlay = () => {
    if (destroyed || video.seeking) return;
    if (seekLock) {
      clearWatchdog();
      seekLock = false;
      seekingExtensions = 0;
      flushPending();
    }
  };

  const resetLock = () => {
    clearWatchdog();
    seekLock = false;
    pendingSeekTime = null;
    seekingExtensions = 0;
  };

  const destroy = () => {
    destroyed = true;
    resetLock();
  };

  return {
    performSeek,
    handleSeeked,
    handleCanPlay,
    resetLock,
    getPendingSeekTime: () => pendingSeekTime,
    isLockActive: () => seekLock,
    destroy,
  };
}
