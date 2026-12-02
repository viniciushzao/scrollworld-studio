/**
 * Dedicated client-side preloader and ref-counted ObjectURL registry
 * for ScrollWorld Scrubbing Engine.
 *
 * Manages:
 * - Ref-counted Blob cache (`blobCache`) with automatic `URL.revokeObjectURL` cleanup
 * - Deduplicated in-flight downloads with `AbortController` cancellation
 * - HTTP status, empty-body, and MIME validation to prevent cache poisoning
 * - Resettable primary-first bandwidth barrier across responsive breakpoint changes
 * - Safe GPU decoder warm-up guarded by `readyState >= 2` and `!seeking`
 */

export interface PreloadResult {
  objectUrl: string;
  isBlob: boolean;
}

export interface PreloadOptions {
  priority?: "high" | "low";
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export interface PreloadSubscription {
  promise: Promise<PreloadResult>;
  release: () => void;
}

interface CachedBlobEntry {
  objectUrl: string;
  refCount: number;
}

interface PendingSubscriber {
  id: number;
  onProgress?: (percent: number) => void;
  cleanupSignal?: () => void;
  released: boolean;
  settled: boolean;
  settledObjectUrl: string | null;
  resolve: (result: PreloadResult) => void;
}

interface PendingEntry {
  abortController: AbortController;
  subscribers: Map<number, PendingSubscriber>;
}

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

interface ResettableBarrier {
  begin: () => () => void;
  markReady: () => void;
  wait: (timeoutMs?: number) => Promise<void>;
  reset: () => void;
}

const DEFAULT_PRIMARY_TIMEOUT_MS = 8000;
const PERSISTENT_VIDEO_CACHE_NAME = "scrollworld-video-cache-v4";
const PERSISTENT_VIDEO_STORAGE_PREFIX = "sw_video_cached_v4:";

const blobCache = new Map<string, CachedBlobEntry>();
const pendingFetches = new Map<string, PendingEntry>();
const persistentCacheKeys = new Set<string>();

let nextSubscriberId = 1;

function createResettableBarrier(initialReady: boolean): ResettableBarrier {
  let activeCount = 0;
  let ready = initialReady;
  let waiters: Array<() => void> = [];

  const flushWaiters = () => {
    const pending = waiters;
    waiters = [];
    for (const resolve of pending) {
      resolve();
    }
  };

  return {
    begin() {
      activeCount += 1;
      ready = false;

      let finished = false;
      return () => {
        if (finished) return;
        finished = true;
        activeCount = Math.max(0, activeCount - 1);
        if (activeCount === 0) {
          ready = true;
          flushWaiters();
        }
      };
    },
    markReady() {
      activeCount = 0;
      ready = true;
      flushWaiters();
    },
    wait(timeoutMs = DEFAULT_PRIMARY_TIMEOUT_MS) {
      if (typeof window === "undefined") {
        return Promise.resolve();
      }
      if (ready && activeCount === 0) {
        return Promise.resolve();
      }

      return new Promise<void>((resolve) => {
        let settled = false;
        let timerId: ReturnType<typeof setTimeout> | null = null;

        const finish = () => {
          if (settled) return;
          settled = true;
          if (timerId !== null) {
            clearTimeout(timerId);
          }
          waiters = waiters.filter((fn) => fn !== finish);
          resolve();
        };

        waiters.push(finish);
        timerId = setTimeout(finish, timeoutMs);
      });
    },
    reset() {
      activeCount = 0;
      ready = initialReady;
      waiters = [];
    },
  };
}

const primaryBarrier = createResettableBarrier(false);
const transientBarrier = createResettableBarrier(true);

function safeRevokeObjectUrl(objectUrl: string): void {
  try {
    if (
      typeof URL !== "undefined" &&
      typeof URL.revokeObjectURL === "function" &&
      objectUrl.startsWith("blob:")
    ) {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    // Ignore browser cleanup edge cases during teardown
  }
}

function isValidVideoContentType(contentType: string | null): boolean {
  if (!contentType) return true;
  const mime = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!mime) return true;
  return (
    mime.startsWith("video/") ||
    mime === "application/octet-stream" ||
    mime === "binary/octet-stream"
  );
}

/**
 * Returns true when browser Data Saver or ultra-slow 2G hints against background HD fetches.
 */
export function isSaveDataEnabled(): boolean {
  if (typeof navigator === "undefined") return false;
  const navWithConn = navigator as Navigator & { connection?: NetworkInformationLike };
  const conn = navWithConn.connection;
  if (!conn) return false;
  return conn.saveData === true || conn.effectiveType === "slow-2g";
}

/**
 * Returns true when network conditions support booting primary showcase video directly in HD.
 */
export function isFastNetworkForDirectHd(): boolean {
  if (isSaveDataEnabled()) return false;
  if (typeof navigator === "undefined") return true;
  const navWithConn = navigator as Navigator & { connection?: NetworkInformationLike };
  const effectiveType = navWithConn.connection?.effectiveType;
  return !effectiveType || effectiveType === "4g";
}

/**
 * Registers an active primary video load (Hero / S26) and resets the barrier
 * so secondary stages defer bandwidth until the current primary finishes.
 */
export function beginPrimaryVideoLoad(): () => void {
  return primaryBarrier.begin();
}

/**
 * Marks primary media ready (backwards-compatible barrier release).
 */
export function markPrimaryVideoReady(): void {
  primaryBarrier.markReady();
}

/**
 * Resolves once active primary video loads finish (or timeoutMs elapses).
 */
export function waitForPrimaryVideoReady(
  timeoutMs = DEFAULT_PRIMARY_TIMEOUT_MS
): Promise<void> {
  return primaryBarrier.wait(timeoutMs);
}

/**
 * Registers an active transient stage download so background HD upgrades defer
 * until every initial fast-load stage completes.
 */
export function beginTransientVideoLoad(): () => void {
  return transientBarrier.begin();
}

/**
 * Resolves once all registered transient loads complete (or timeoutMs elapses).
 */
export function waitForAllTransientVideosReady(
  timeoutMs = DEFAULT_PRIMARY_TIMEOUT_MS
): Promise<void> {
  return transientBarrier.wait(timeoutMs);
}

/**
 * Peeks the cached Blob URL without altering reference counts.
 */
export function getCachedVideoBlobUrl(rawUrl: string): PreloadResult | null {
  const cached = blobCache.get(rawUrl);
  if (!cached) return null;
  return { objectUrl: cached.objectUrl, isBlob: true };
}

/**
 * Acquires a reference to an already-cached Blob URL.
 */
export function retainVideoBlob(rawUrl: string): PreloadResult | null {
  const cached = blobCache.get(rawUrl);
  if (!cached) return null;
  cached.refCount += 1;
  return { objectUrl: cached.objectUrl, isBlob: true };
}

/**
 * Decrements reference count and revokes the ObjectURL once unused.
 */
export function releaseVideoBlob(rawUrl: string): void {
  const cached = blobCache.get(rawUrl);
  if (!cached) return;
  cached.refCount = Math.max(0, cached.refCount - 1);
  if (cached.refCount === 0) {
    blobCache.delete(rawUrl);
    safeRevokeObjectUrl(cached.objectUrl);
  }
}

function getPersistentStorageKey(rawUrl: string): string {
  return `${PERSISTENT_VIDEO_STORAGE_PREFIX}${rawUrl}`;
}

function getLocalStorageSafe(): Storage | null {
  try {
    if (
      typeof localStorage !== "undefined" &&
      typeof localStorage.getItem === "function" &&
      typeof localStorage.setItem === "function" &&
      typeof localStorage.removeItem === "function"
    ) {
      return localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted iframes or Node runtimes
  }
  return null;
}

function markPersistentCacheKey(rawUrl: string): void {
  if (!rawUrl) return;
  persistentCacheKeys.add(rawUrl);
  try {
    getLocalStorageSafe()?.setItem(getPersistentStorageKey(rawUrl), "1");
  } catch {
    // Ignore quota or private-mode restrictions
  }
}

function unmarkPersistentCacheKey(rawUrl: string): void {
  if (!rawUrl) return;
  persistentCacheKeys.delete(rawUrl);
  try {
    getLocalStorageSafe()?.removeItem(getPersistentStorageKey(rawUrl));
  } catch {
    // Ignore storage removal errors
  }
}

function clearAllPersistentCacheKeys(): void {
  const inMemoryKeys = Array.from(persistentCacheKeys);
  persistentCacheKeys.clear();
  try {
    const storage = getLocalStorageSafe();
    if (!storage) return;
    for (const rawUrl of inMemoryKeys) {
      storage.removeItem(getPersistentStorageKey(rawUrl));
    }
    const matchingKeys: string[] = [];
    if (typeof storage.key === "function" && typeof storage.length === "number") {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key && key.startsWith(PERSISTENT_VIDEO_STORAGE_PREFIX)) {
          matchingKeys.push(key);
        }
      }
      for (const key of matchingKeys) {
        storage.removeItem(key);
      }
    }
  } catch {
    // Ignore storage iteration errors
  }
}

async function openPersistentVideoCache(): Promise<Cache | null> {
  try {
    if (typeof caches !== "undefined" && typeof caches.open === "function") {
      return await caches.open(PERSISTENT_VIDEO_CACHE_NAME);
    }
  } catch {
    // Cache Storage unavailable in insecure origins or restricted browsers
  }
  return null;
}

async function deleteBlobFromPersistentCache(rawUrl: string): Promise<void> {
  unmarkPersistentCacheKey(rawUrl);
  const cache = await openPersistentVideoCache();
  if (!cache) return;
  try {
    await cache.delete(rawUrl);
  } catch {
    // Ignore cache deletion failures
  }
}

/**
 * Returns true when a video URL exists in memory or persistent browser cache.
 */
export function isVideoCachedPersisted(rawUrl: string): boolean {
  if (!rawUrl) return false;
  if (blobCache.has(rawUrl) || persistentCacheKeys.has(rawUrl)) {
    return true;
  }
  try {
    return getLocalStorageSafe()?.getItem(getPersistentStorageKey(rawUrl)) === "1";
  } catch {
    return false;
  }
}

/**
 * Verifies asynchronously that a persisted blob still exists in Cache Storage,
 * clearing stale localStorage markers if the browser evicted the entry.
 */
export async function hasVerifiedPersistentVideoBlob(rawUrl: string): Promise<boolean> {
  if (!rawUrl) return false;
  if (blobCache.has(rawUrl)) return true;
  const cache = await openPersistentVideoCache();
  if (!cache) return false;
  try {
    const match = await cache.match(rawUrl);
    if (match) {
      markPersistentCacheKey(rawUrl);
      return true;
    }
    unmarkPersistentCacheKey(rawUrl);
    return false;
  } catch {
    return false;
  }
}

/**
 * Stores a validated video Blob in persistent Cache Storage and sets its reload marker.
 */
export async function persistVideoBlob(rawUrl: string, blob: Blob): Promise<void> {
  if (!rawUrl || !blob || blob.size <= 0) return;
  markPersistentCacheKey(rawUrl);
  const cache = await openPersistentVideoCache();
  if (!cache) return;
  try {
    const mimeType = blob.type || "video/mp4";
    const cachedResponse = new Response(blob, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(blob.size),
      },
    });
    await cache.put(rawUrl, cachedResponse);
  } catch {
    // Ignore storage quota overflow; RAM ObjectURL still plays cleanly
  }
}

/**
 * Immediately evicts and revokes a cached Blob URL (e.g., on media decode error).
 */
export function evictVideoBlob(rawUrl: string): void {
  void deleteBlobFromPersistentCache(rawUrl);
  const cached = blobCache.get(rawUrl);
  if (!cached) return;
  blobCache.delete(rawUrl);
  safeRevokeObjectUrl(cached.objectUrl);
}

function isEntryInactive(entry: PendingEntry): boolean {
  return entry.abortController.signal.aborted || entry.subscribers.size === 0;
}

async function readValidatedVideoResponse(
  response: Response,
  shouldAbort: () => boolean,
  onProgress?: (pct: number) => void
): Promise<Blob | null> {
  if (!response.ok) {
    return null;
  }

  const contentType = response.headers ? response.headers.get("content-type") : null;
  if (!isValidVideoContentType(contentType)) {
    return null;
  }

  const mimeType = contentType?.split(";")[0]?.trim() || "video/mp4";
  const contentLengthHeader = response.headers ? response.headers.get("content-length") : null;
  const totalBytes = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : 0;

  if (!onProgress || !response.body) {
    const blob = await response.blob();
    if (blob.size <= 0 || !isValidVideoContentType(blob.type) || shouldAbort()) {
      return null;
    }
    return blob;
  }

  const reader = response.body.getReader();
  const chunks: BlobPart[] = [];
  let received = 0;
  let lastReportedPct = -1;

  try {
    while (true) {
      if (shouldAbort()) {
        await reader.cancel().catch(() => undefined);
        return null;
      }

      const { done, value } = await reader.read();
      if (done) break;

      if (value && value.byteLength > 0) {
        chunks.push(value.slice());
        received += value.byteLength;

        if (totalBytes > 0) {
          const pct = Math.min(99, Math.round((received / totalBytes) * 100));
          if (pct >= lastReportedPct + 5 || pct === 99) {
            lastReportedPct = pct;
            onProgress(pct);
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (received <= 0 || shouldAbort()) {
    return null;
  }

  return new Blob(chunks, { type: mimeType });
}

async function readResponseForEntry(
  response: Response,
  entry: PendingEntry
): Promise<Blob | null> {
  const hasProgressListener = Array.from(entry.subscribers.values()).some(
    (sub) => !sub.released && typeof sub.onProgress === "function"
  );
  const notifyProgress = hasProgressListener
    ? (pct: number) => {
        for (const sub of entry.subscribers.values()) {
          sub.onProgress?.(pct);
        }
      }
    : undefined;
  return readValidatedVideoResponse(response, () => isEntryInactive(entry), notifyProgress);
}

/**
 * Reads and validates a cached video Blob from persistent Cache Storage when available.
 */
export async function readPersistentVideoBlob(
  rawUrl: string,
  entry?: PendingEntry
): Promise<Blob | null> {
  const cache = await openPersistentVideoCache();
  if (!cache || (entry && isEntryInactive(entry))) {
    return null;
  }
  try {
    const cachedResponse = await cache.match(rawUrl);
    if (!cachedResponse) {
      return null;
    }
    const blob = entry
      ? await readResponseForEntry(cachedResponse, entry)
      : await readValidatedVideoResponse(cachedResponse, () => false);
    if (!blob) {
      void cache.delete(rawUrl).catch(() => undefined);
      unmarkPersistentCacheKey(rawUrl);
      return null;
    }
    markPersistentCacheKey(rawUrl);
    return blob;
  } catch {
    return null;
  }
}

function startSharedFetch(rawUrl: string, priority: "high" | "low", entry: PendingEntry): void {
  const fetchOptions: RequestInit & { priority?: "high" | "low" } = {
    cache: "force-cache",
    mode: "cors",
    signal: entry.abortController.signal,
    priority,
  };

  const canReadPersistentCache =
    typeof caches !== "undefined" &&
    typeof caches.open === "function" &&
    isVideoCachedPersisted(rawUrl);

  void (async () => {
    let resolvedResult: PreloadResult = { objectUrl: rawUrl, isBlob: false };

    try {
      let blob: Blob | null = null;
      let cameFromPersistentCache = false;

      if (canReadPersistentCache) {
        blob = await readPersistentVideoBlob(rawUrl, entry);
        cameFromPersistentCache = blob !== null;
      }

      if (!blob && !isEntryInactive(entry)) {
        const response = await fetch(rawUrl, fetchOptions);
        blob = await readResponseForEntry(response, entry);
      }

      if (blob && blob.size > 0 && !cameFromPersistentCache && !entry.abortController.signal.aborted) {
        await persistVideoBlob(rawUrl, blob);
      }

      const activeSubs = Array.from(entry.subscribers.values()).filter((sub) => !sub.released);
      if (blob && blob.size > 0 && activeSubs.length > 0 && !entry.abortController.signal.aborted) {
        const objectUrl = URL.createObjectURL(blob);
        blobCache.set(rawUrl, {
          objectUrl,
          refCount: activeSubs.length,
        });
        resolvedResult = { objectUrl, isBlob: true };
      }
    } catch {
      resolvedResult = { objectUrl: rawUrl, isBlob: false };
    }

    if (pendingFetches.get(rawUrl) === entry) {
      pendingFetches.delete(rawUrl);
    }

    const remainingSubs = Array.from(entry.subscribers.values());
    entry.subscribers.clear();

    for (const sub of remainingSubs) {
      sub.cleanupSignal?.();
      sub.onProgress = undefined;
      if (sub.released || sub.settled) continue;

      sub.settled = true;
      if (resolvedResult.isBlob) {
        const cached = blobCache.get(rawUrl);
        if (cached && cached.objectUrl === resolvedResult.objectUrl) {
          sub.settledObjectUrl = resolvedResult.objectUrl;
          sub.resolve(resolvedResult);
          continue;
        }
      }
      sub.resolve({ objectUrl: rawUrl, isBlob: false });
    }
  })();
}

/**
 * Subscribes to a deduplicated video Blob preload with automatic ref-counting
 * and abort-on-unsubscribe when no active consumers remain.
 */
export function subscribePreloadVideoBlob(
  rawUrl: string,
  options?: PreloadOptions
): PreloadSubscription {
  if (typeof window === "undefined" || !rawUrl || options?.signal?.aborted) {
    return {
      promise: Promise.resolve({ objectUrl: rawUrl, isBlob: false }),
      release: () => undefined,
    };
  }

  const cached = retainVideoBlob(rawUrl);
  if (cached) {
    options?.onProgress?.(100);
    let released = false;
    return {
      promise: Promise.resolve(cached),
      release: () => {
        if (released) return;
        released = true;
        if (blobCache.get(rawUrl)?.objectUrl === cached.objectUrl) {
          releaseVideoBlob(rawUrl);
        }
      },
    };
  }

  let entry = pendingFetches.get(rawUrl);
  let isNewEntry = false;
  if (!entry) {
    entry = {
      abortController: new AbortController(),
      subscribers: new Map(),
    };
    pendingFetches.set(rawUrl, entry);
    isNewEntry = true;
  }

  const activeEntry = entry;
  const subscriberId = nextSubscriberId++;
  let subscriber!: PendingSubscriber;

  const release = () => {
    if (subscriber.released) return;
    subscriber.released = true;
    subscriber.onProgress = undefined;
    subscriber.cleanupSignal?.();

    if (subscriber.settled) {
      if (subscriber.settledObjectUrl !== null) {
        const currentCache = blobCache.get(rawUrl);
        if (currentCache && currentCache.objectUrl === subscriber.settledObjectUrl) {
          releaseVideoBlob(rawUrl);
        }
      }
      return;
    }

    subscriber.settled = true;
    activeEntry.subscribers.delete(subscriberId);
    if (activeEntry.subscribers.size === 0) {
      if (pendingFetches.get(rawUrl) === activeEntry) {
        pendingFetches.delete(rawUrl);
      }
      activeEntry.abortController.abort();
    }
    subscriber.resolve({ objectUrl: rawUrl, isBlob: false });
  };

  const promise = new Promise<PreloadResult>((resolve) => {
    subscriber = {
      id: subscriberId,
      onProgress: options?.onProgress,
      released: false,
      settled: false,
      settledObjectUrl: null,
      resolve: (res) => {
        if (res.isBlob && options?.onProgress && !subscriber.released) {
          options.onProgress(100);
        }
        resolve(res);
      },
    };

    if (options?.signal) {
      const onAbort = () => release();
      options.signal.addEventListener("abort", onAbort, { once: true });
      subscriber.cleanupSignal = () => {
        options.signal?.removeEventListener("abort", onAbort);
      };
    }

    activeEntry.subscribers.set(subscriberId, subscriber);
  });

  if (isNewEntry) {
    startSharedFetch(rawUrl, options?.priority ?? "low", activeEntry);
  }

  return { promise, release };
}

/**
 * Convenience preload helper supporting optional AbortSignal.
 * Note: For Blob ref-counting cleanup, prefer `subscribePreloadVideoBlob`.
 */
export async function preloadVideoBlob(
  rawUrl: string,
  options?: PreloadOptions
): Promise<PreloadResult> {
  const sub = subscribePreloadVideoBlob(rawUrl, options);
  const result = await sub.promise;
  return result;
}

/**
 * Unlocks iOS/Safari hardware video decoder pipeline safely.
 * Skips execution if the media element lacks frame data or is mid-seek.
 */
export async function warmUpVideoDecoder(video: HTMLVideoElement): Promise<boolean> {
  if (!video || video.readyState < 2 || video.seeking) {
    return false;
  }

  try {
    video.muted = true;
    video.playsInline = true;
    const playPromise = video.play();
    if (playPromise !== undefined) {
      await playPromise;
    }
    video.pause();
    return true;
  } catch {
    return false;
  }
}

/**
 * Clears all internal caches, barriers, and pending fetches (for test isolation).
 */
export function resetPreloadStateForTesting(): void {
  for (const entry of pendingFetches.values()) {
    entry.abortController.abort();
    for (const sub of entry.subscribers.values()) {
      sub.released = true;
      sub.settled = true;
      sub.onProgress = undefined;
      sub.cleanupSignal?.();
      sub.resolve({ objectUrl: "", isBlob: false });
    }
    entry.subscribers.clear();
  }
  pendingFetches.clear();

  for (const cached of blobCache.values()) {
    safeRevokeObjectUrl(cached.objectUrl);
  }
  blobCache.clear();
  clearAllPersistentCacheKeys();
  try {
    if (typeof caches !== "undefined" && typeof caches.delete === "function") {
      void caches.delete(PERSISTENT_VIDEO_CACHE_NAME).catch(() => undefined);
    }
  } catch {
    // Ignore Cache Storage errors during test reset
  }

  primaryBarrier.reset();
  transientBarrier.reset();
  nextSubscriberId = 1;
}
