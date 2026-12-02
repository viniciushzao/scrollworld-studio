/**
 * Behavioral Test Suite for Landing Video Preloader, Memory Lifecycle & Safari Seek Controller
 * Covers Findings #1-#6, #10-#11, #16:
 *  - blobCache reference counting & URL.revokeObjectURL cleanup
 *  - AbortController cancellation & listener detach on mid-flight resize/unmount
 *  - Non-OK HTTP status & invalid MIME/empty blob isolation (no cache poisoning)
 *  - Resettable primary-first deferral barrier beyond 1500ms
 *  - warmUpVideoDecoder readyState/seeking guard
 *  - Seek lock respect > 120ms, 350ms watchdog flush, reversal stale-pending clear & Infinity duration guard
 */

import assert from "node:assert/strict";

// Ensure minimal browser globals exist BEFORE importing client modules
const revokedUrls: string[] = [];
let nextBlobSeq = 1;
(globalThis as unknown as Record<string, unknown>).window = globalThis;
(globalThis as unknown as Record<string, unknown>).URL = class MockURL extends URL {
  static createObjectURL(_blob: Blob): string {
    return `blob:mock://video-${nextBlobSeq++}`;
  }
  static revokeObjectURL(url: string): void {
    revokedUrls.push(url);
  }
};

import {
  beginPrimaryVideoLoad,
  beginTransientVideoLoad,
  evictVideoBlob,
  hasVerifiedPersistentVideoBlob,
  getCachedVideoBlobUrl,
  isSaveDataEnabled,
  isVideoCachedPersisted,
  preloadVideoBlob,
  releaseVideoBlob,
  resetPreloadStateForTesting,
  subscribePreloadVideoBlob,
  waitForAllTransientVideosReady,
  waitForPrimaryVideoReady,
  warmUpVideoDecoder,
} from "../landing-preload";
import { startHdBackgroundUpgrade } from "../hd-upgrade-controller";
import {
  createScrubSeekController,
  isValidMediaDuration,
} from "../scrub-seek-controller";

function createFakeVideo(overrides: Partial<{
  readyState: number;
  duration: number;
  currentTime: number;
  seeking: boolean;
}> = {}) {
  const listeners: Record<string, Array<() => void>> = {};
  let playCalls = 0;
  let pauseCalls = 0;
  let loadCalls = 0;
  const assignedTimes: number[] = [];

  const video = {
    readyState: overrides.readyState ?? 4,
    duration: overrides.duration ?? 4.0,
    seeking: overrides.seeking ?? false,
    muted: true,
    playsInline: true,
    autoplay: false,
    src: "",
    currentSrc: "",
    _currentTime: overrides.currentTime ?? 0,
    get currentTime() {
      return this._currentTime;
    },
    set currentTime(val: number) {
      assignedTimes.push(val);
      this._currentTime = val;
    },
    addEventListener(ev: string, cb: () => void) {
      listeners[ev] = listeners[ev] || [];
      listeners[ev].push(cb);
    },
    removeEventListener(ev: string, cb: () => void) {
      if (!listeners[ev]) return;
      listeners[ev] = listeners[ev].filter((fn) => fn !== cb);
    },
    dispatchEvent(ev: string) {
      for (const cb of [...(listeners[ev] || [])]) {
        cb();
      }
    },
    load() {
      loadCalls++;
      this.currentSrc = this.src;
    },
    removeAttribute(attr: string) {
      if (attr === "src") {
        this.src = "";
        this.currentSrc = "";
      }
    },
    async play() {
      playCalls++;
    },
    pause() {
      pauseCalls++;
    },
    getMetrics() {
      return { playCalls, pauseCalls, loadCalls, assignedTimes };
    },
  };

  return video;
}

async function runTests(): Promise<void> {
  console.log("Running Landing Preload & Seek Controller Tests...\n");

  // -------------------------------------------------------------------------
  // 1. Ref-counted blobCache & URL.revokeObjectURL on release
  // -------------------------------------------------------------------------
  resetPreloadStateForTesting();
  revokedUrls.length = 0;
  const mp4Bytes = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);

  (globalThis as unknown as Record<string, unknown>).fetch = async () =>
    new Response(mp4Bytes, {
      status: 200,
      headers: { "Content-Type": "video/mp4", "Content-Length": String(mp4Bytes.byteLength) },
    });

  const subA = subscribePreloadVideoBlob("/generated/desktop.mp4");
  const subB = subscribePreloadVideoBlob("/generated/desktop.mp4");
  const [resA, resB] = await Promise.all([subA.promise, subB.promise]);
  assert.equal(resA.isBlob, true);
  assert.equal(resA.objectUrl, resB.objectUrl, "Duplicate concurrent fetch shares single ObjectURL");

  subA.release();
  assert.equal(revokedUrls.length, 0, "ObjectURL remains active while 1 subscriber holds reference");
  subB.release();
  assert.deepEqual(revokedUrls, [resA.objectUrl], "ObjectURL revoked once last subscriber releases");
  assert.equal(getCachedVideoBlobUrl("/generated/desktop.mp4"), null, "blobCache deletes revoked URL");
  console.log("  PASS: [1] blobCache reference counting & URL.revokeObjectURL");

  // -------------------------------------------------------------------------
  // 2. AbortController cancellation & listener detach during mid-flight resize
  // -------------------------------------------------------------------------
  resetPreloadStateForTesting();
  revokedUrls.length = 0;
  let aborted = false;
  let resolveSlowFetch!: (res: Response) => void;

  (globalThis as unknown as Record<string, unknown>).fetch = (
    _url: RequestInfo | URL,
    init?: RequestInit
  ) =>
    new Promise<Response>((resolve, reject) => {
      resolveSlowFetch = resolve;
      init?.signal?.addEventListener("abort", () => {
        aborted = true;
        reject(new DOMException("Aborted", "AbortError"));
      });
    });

  const progressUpdates: number[] = [];
  const slowSub = subscribePreloadVideoBlob("/generated/mobile.mp4", {
    onProgress: (pct) => progressUpdates.push(pct),
  });
  slowSub.release();
  const abortRes = await slowSub.promise;
  assert.equal(aborted, true, "Unsubscribing last listener aborts in-flight fetch");
  assert.equal(abortRes.isBlob, false, "Aborted fetch returns non-blob fallback");
  assert.equal(progressUpdates.includes(100), false, "Detached listener does not receive 100% completion");
  assert.equal(getCachedVideoBlobUrl("/generated/mobile.mp4"), null, "Aborted download is not cached");
  assert.equal(revokedUrls.length, 0);
  void resolveSlowFetch;
  console.log("  PASS: [2] In-flight fetch AbortController & listener detach");

  // -------------------------------------------------------------------------
  // 3. HTTP 503 & invalid text/html responses never poison blobCache
  // -------------------------------------------------------------------------
  resetPreloadStateForTesting();
  let callCount = 0;
  (globalThis as unknown as Record<string, unknown>).fetch = async () => {
    callCount++;
    if (callCount === 1) {
      return new Response("Service Unavailable", { status: 503 });
    }
    if (callCount === 2) {
      return new Response("<html>Login</html>", {
        status: 200,
        headers: { "Content-Type": "text/html" },
      });
    }
    return new Response(mp4Bytes, {
      status: 200,
      headers: { "Content-Type": "video/mp4" },
    });
  };

  const errPct: number[] = [];
  const fail503 = await preloadVideoBlob("/generated/retry.mp4", {
    onProgress: (pct) => errPct.push(pct),
  });
  assert.equal(fail503.isBlob, false);
  assert.equal(errPct.includes(100), false, "Failed HTTP response does not report 100% progress");
  assert.equal(getCachedVideoBlobUrl("/generated/retry.mp4"), null, "503 response not cached");

  const failHtml = await preloadVideoBlob("/generated/retry.mp4");
  assert.equal(failHtml.isBlob, false, "text/html 200 response rejected as non-video");
  assert.equal(getCachedVideoBlobUrl("/generated/retry.mp4"), null, "HTML proxy page not cached");

  const recovered = await subscribePreloadVideoBlob("/generated/retry.mp4").promise;
  assert.equal(recovered.isBlob, true, "Subsequent retry fetches valid video cleanly");
  evictVideoBlob("/generated/retry.mp4");
  assert.equal(getCachedVideoBlobUrl("/generated/retry.mp4"), null, "evictVideoBlob clears cache");
  releaseVideoBlob("/generated/retry.mp4");
  console.log("  PASS: [3] HTTP error/HTML rejection & evictVideoBlob recovery");

  // -------------------------------------------------------------------------
  // 4. Resettable primary barrier beyond 1500ms across resize cycles
  // -------------------------------------------------------------------------
  resetPreloadStateForTesting();
  const finishDesktopPrimary = beginPrimaryVideoLoad();
  let secondaryResolved = false;
  const waiter1 = waitForPrimaryVideoReady(5000).then(() => {
    secondaryResolved = true;
  });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(secondaryResolved, false, "Secondary waits while active primary load runs");
  finishDesktopPrimary();
  await waiter1;
  assert.equal(secondaryResolved, true, "Secondary releases immediately once active primary finishes");

  // Reset cycle on breakpoint switch (desktop -> mobile)
  const finishMobilePrimary = beginPrimaryVideoLoad();
  let secondaryMobileResolved = false;
  const waiter2 = waitForPrimaryVideoReady(5000).then(() => {
    secondaryMobileResolved = true;
  });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(secondaryMobileResolved, false, "Barrier resets for uncached mobile primary load");
  finishMobilePrimary();
  await waiter2;
  assert.equal(secondaryMobileResolved, true);
  console.log("  PASS: [4] Resettable primary-first deferral barrier");

  // -------------------------------------------------------------------------
  // 5. warmUpVideoDecoder readyState/seeking guards
  // -------------------------------------------------------------------------
  const notReadyVideo = createFakeVideo({ readyState: 1 });
  const warmUnready = await warmUpVideoDecoder(notReadyVideo as unknown as HTMLVideoElement);
  assert.equal(warmUnready, false, "warmUpVideoDecoder skips when readyState < 2");
  assert.equal(notReadyVideo.getMetrics().playCalls, 0);

  const seekingVideo = createFakeVideo({ readyState: 4, seeking: true });
  const warmSeeking = await warmUpVideoDecoder(seekingVideo as unknown as HTMLVideoElement);
  assert.equal(warmSeeking, false, "warmUpVideoDecoder skips while video is seeking");
  assert.equal(seekingVideo.getMetrics().playCalls, 0);

  const readyVideo = createFakeVideo({ readyState: 4, seeking: false });
  const warmOk = await warmUpVideoDecoder(readyVideo as unknown as HTMLVideoElement);
  assert.equal(warmOk, true);
  assert.equal(readyVideo.getMetrics().playCalls, 1);
  assert.equal(readyVideo.getMetrics().pauseCalls, 1);
  console.log("  PASS: [5] warmUpVideoDecoder readyState >= 2 & !seeking guards");

  // -------------------------------------------------------------------------
  // 6. Seek controller: >120ms Safari lock, 350ms watchdog, reversal stale clear & Infinity
  // -------------------------------------------------------------------------
  assert.equal(isValidMediaDuration(Infinity), false);
  assert.equal(isValidMediaDuration(NaN), false);
  assert.equal(isValidMediaDuration(0), false);
  assert.equal(isValidMediaDuration(4.04), true);

  let fakeNow = 1000;
  const video = createFakeVideo({ readyState: 4, duration: 4.0, currentTime: 0 });
  const controller = createScrubSeekController(video as unknown as HTMLVideoElement, {
    now: () => fakeNow,
    seekWatchdogMs: 80,
  });

  // Start first seek at t=1.5
  controller.performSeek(1.5);
  assert.deepEqual(video.getMetrics().assignedTimes, [1.5]);

  // Simulate Safari taking 180ms (> 120ms) with video.seeking still true
  video.seeking = true;
  fakeNow = 1180;
  controller.performSeek(2.4);
  assert.deepEqual(
    video.getMetrics().assignedTimes,
    [1.5],
    "Does NOT overwrite video.currentTime past 120ms while video.seeking is true"
  );

  // Reverse scroll back onto 1.5005s (< 0.002s delta from currentTime=1.5)
  controller.performSeek(1.5005);
  // Now active seek finishes -> must NOT jump back to stale 2.4s!
  video.seeking = false;
  controller.handleSeeked();
  assert.deepEqual(
    video.getMetrics().assignedTimes,
    [1.5],
    "Reversing onto active currentTime clears stale pendingSeekTime"
  );

  // Verify watchdog flushes pending seek if WebKit drops seeked event
  controller.performSeek(3.2);
  video.seeking = true;
  controller.performSeek(3.6);
  video.seeking = false; // even if seeked event was dropped by WebKit
  await new Promise((r) => setTimeout(r, 110));
  const times = video.getMetrics().assignedTimes;
  assert.equal(times[times.length - 1], 3.6, "Watchdog clears stuck lock and flushes queued seek");

  // Verify Infinity duration guard
  const infVideo = createFakeVideo({ readyState: 4, duration: Infinity, currentTime: 0 });
  const infCtrl = createScrubSeekController(infVideo as unknown as HTMLVideoElement);
  infCtrl.performSeek(0 * infVideo.duration);
  assert.deepEqual(infVideo.getMetrics().assignedTimes, [], "Infinity duration never assigns NaN");

  controller.destroy();
  infCtrl.destroy();
  console.log("  PASS: [6] Seek lock > 120ms, watchdog flush, stale-pending clear & Infinity guard");

  // -------------------------------------------------------------------------
  // 7. All-transient completion barrier & Save-Data detection
  // -------------------------------------------------------------------------
  resetPreloadStateForTesting();
  const finishHeroTransient = beginTransientVideoLoad();
  const finishCommTransient = beginTransientVideoLoad();
  let hdAllowed = false;
  const hdBarrierPromise = waitForAllTransientVideosReady(5000).then(() => {
    hdAllowed = true;
  });

  finishHeroTransient();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(hdAllowed, false, "HD barrier stays blocked while secondary transient is loading");

  finishCommTransient();
  await hdBarrierPromise;
  assert.equal(hdAllowed, true, "HD barrier unlocks once ALL transient stages complete");

  const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { connection: { saveData: true, effectiveType: "4g" } },
  });
  assert.equal(isSaveDataEnabled(), true, "Detects navigator.connection.saveData === true");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { connection: { saveData: false, effectiveType: "4g" } },
  });
  assert.equal(isSaveDataEnabled(), false, "Permits background HD upgrade on normal 4g");
  if (origNavDesc) {
    Object.defineProperty(globalThis, "navigator", origNavDesc);
  } else {
    delete (globalThis as unknown as Record<string, unknown>).navigator;
  }
  console.log("  PASS: [7] All-transient HD barrier & Save-Data guard");

  // -------------------------------------------------------------------------
  // 8. Fluid HD background upgrade: defers behind transient, seek-syncs before reveal, settles cleanly
  // -------------------------------------------------------------------------
  resetPreloadStateForTesting();
  revokedUrls.length = 0;

  let hdFetchStarted = false;
  (globalThis as unknown as Record<string, unknown>).fetch = async (url: RequestInfo | URL) => {
    const u = String(url);
    if (u.includes("hd-master")) {
      hdFetchStarted = true;
    }
    return new Response(mp4Bytes, {
      status: 200,
      headers: { "Content-Type": "video/mp4", "Content-Length": String(mp4Bytes.byteLength) },
    });
  };

  const holdTransient = beginTransientVideoLoad();
  const transientVid = createFakeVideo({ readyState: 4, duration: 4.04, currentTime: 2.02 });
  const hdVid = createFakeVideo({ readyState: 0, duration: 4.04, currentTime: 0 });
  const transientCtrl = createScrubSeekController(transientVid as unknown as HTMLVideoElement);
  const hdSeekCtrlRef: { current: ReturnType<typeof createScrubSeekController> | null } = {
    current: null,
  };

  let currentProgress = 0.5;
  let promoted = false;
  let settled = false;
  let maxHdPct = 0;

  const upgradeHandle = startHdBackgroundUpgrade({
    transientVideo: transientVid as unknown as HTMLVideoElement,
    hdVideo: hdVid as unknown as HTMLVideoElement,
    hdRawUrl: "/generated/hd-master.mp4",
    initialRawUrl: "/generated/transient.mp4",
    deferMs: 10,
    getProgress: () => currentProgress,
    transientSeekCtrl: transientCtrl,
    hdSeekCtrlRef,
    onProgress: (pct) => {
      maxHdPct = Math.max(maxHdPct, pct);
    },
    onPromoted: () => {
      promoted = true;
    },
    onCrossfadeSettled: () => {
      settled = true;
    },
  });

  await new Promise((r) => setTimeout(r, 30));
  assert.equal(hdFetchStarted, false, "HD download MUST NOT start while transient load is active");
  assert.equal(promoted, false);

  holdTransient();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(hdFetchStarted, true, "HD download begins automatically once transient barrier releases");
  assert.equal(maxHdPct, 100);
  assert.ok(hdVid.src.startsWith("blob:mock://video-"), "Standby HD video receives Blob ObjectURL");
  assert.equal(promoted, false, "Standby HD video stays hidden until decoded & seek-synced");

  hdVid.readyState = 4;
  hdVid.dispatchEvent("loadeddata");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(
    hdVid.getMetrics().assignedTimes[0],
    0.5 * 4.04,
    "Standby HD video seeks to exact active scroll timestamp before reveal"
  );
  assert.equal(promoted, false, "Waits for seeked before fading in over transient layer");

  hdVid.seeking = false;
  hdVid.dispatchEvent("seeked");
  assert.equal(promoted, true, "Promotes HD layer immediately once target frame seeked completes");
  assert.equal(upgradeHandle.isPromoted(), true);
  assert.equal(upgradeHandle.isCrossfading(), true);

  upgradeHandle.notifyTransitionSettled();
  assert.equal(settled, true, "Crossfade settle callback fires once opacity transition finishes");
  assert.equal(upgradeHandle.isCrossfading(), false);

  // Mid-session HTTP failure on HD URL must fail silently without promoting
  resetPreloadStateForTesting();
  (globalThis as unknown as Record<string, unknown>).fetch = async () =>
    new Response("Not Found", { status: 404 });
  const failHdVid = createFakeVideo({ readyState: 0, duration: 4.0 });
  let failPromoted = false;
  const failHandle = startHdBackgroundUpgrade({
    transientVideo: transientVid as unknown as HTMLVideoElement,
    hdVideo: failHdVid as unknown as HTMLVideoElement,
    hdRawUrl: "/generated/missing-hd.mp4",
    initialRawUrl: "/generated/transient.mp4",
    deferMs: 5,
    getProgress: () => 0.25,
    transientSeekCtrl: transientCtrl,
    hdSeekCtrlRef: { current: null },
    onPromoted: () => {
      failPromoted = true;
    },
  });
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(failPromoted, false, "Failed HD download never promotes or disturbs active transient playback");
  failHandle.destroy();
  upgradeHandle.destroy();
  transientCtrl.destroy();
  console.log("  PASS: [8] Fluid HD background upgrade scheduling, pre-reveal sync & graceful failure");

  // -------------------------------------------------------------------------
  // 9. Breakpoint switch / unmount aborts in-flight HD download & revokes ObjectURL
  // -------------------------------------------------------------------------
  resetPreloadStateForTesting();
  revokedUrls.length = 0;
  let hdAborted = false;
  (globalThis as unknown as Record<string, unknown>).fetch = (
    _url: RequestInfo | URL,
    init?: RequestInit
  ) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        hdAborted = true;
        reject(new DOMException("Aborted", "AbortError"));
      });
    });

  const resizeHdVid = createFakeVideo({ readyState: 0, duration: 4.0 });
  const resizeCtrl = createScrubSeekController(transientVid as unknown as HTMLVideoElement);
  const resizeHandle = startHdBackgroundUpgrade({
    transientVideo: transientVid as unknown as HTMLVideoElement,
    hdVideo: resizeHdVid as unknown as HTMLVideoElement,
    hdRawUrl: "/generated/hd-slow.mp4",
    initialRawUrl: "/generated/transient.mp4",
    deferMs: 5,
    getProgress: () => 0,
    transientSeekCtrl: resizeCtrl,
    hdSeekCtrlRef: { current: null },
    onPromoted: () => undefined,
  });

  await new Promise((r) => setTimeout(r, 30));
  resizeHandle.destroy();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(hdAborted, true, "Destroying HD coordinator during resize/unmount aborts slow HD fetch");
  resizeCtrl.destroy();
  console.log("  PASS: [9] HD coordinator abort & cleanup on breakpoint switch / unmount");

  // -------------------------------------------------------------------------
  // 10. Zero-allocation response.blob() fast path & throttled onProgress
  // -------------------------------------------------------------------------
  resetPreloadStateForTesting();
  revokedUrls.length = 0;
  let readerCalledWithoutProgress = false;
  (globalThis as unknown as Record<string, unknown>).fetch = async () => {
    const res = new Response(mp4Bytes, {
      status: 200,
      headers: { "Content-Type": "video/mp4", "Content-Length": String(mp4Bytes.byteLength) },
    });
    const origBody = res.body;
    Object.defineProperty(res, "body", {
      get() {
        if (!origBody) return null;
        return new Proxy(origBody, {
          get(target, prop) {
            if (prop === "getReader") {
              readerCalledWithoutProgress = true;
            }
            const val = Reflect.get(target, prop, target);
            return typeof val === "function" ? val.bind(target) : val;
          },
        });
      },
    });
    return res;
  };

  const silentSub = subscribePreloadVideoBlob("/generated/hd-silent.mp4");
  const silentRes = await silentSub.promise;
  assert.equal(silentRes.isBlob, true, "Zero-progress fetch still resolves a valid Blob ObjectURL");
  assert.equal(readerCalledWithoutProgress, false, "Uses response.blob() fast path when no onProgress listener exists");
  silentSub.release();

  resetPreloadStateForTesting();
  const manyChunkStream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < 40; i++) {
        controller.enqueue(new Uint8Array(10));
      }
      controller.close();
    },
  });
  (globalThis as unknown as Record<string, unknown>).fetch = async () =>
    new Response(manyChunkStream, {
      status: 200,
      headers: { "Content-Type": "video/mp4", "Content-Length": "400" },
    });

  const throttledPcts: number[] = [];
  const pctSub = subscribePreloadVideoBlob("/generated/transient-progress.mp4", {
    onProgress: (pct) => throttledPcts.push(pct),
  });
  const pctRes = await pctSub.promise;
  assert.equal(pctRes.isBlob, true);
  assert.equal(throttledPcts[throttledPcts.length - 1], 100);
  assert.ok(
    throttledPcts.length < 30,
    `Progress listener is throttled instead of firing 40+ times (got ${throttledPcts.length})`
  );
  pctSub.release();
  console.log("  PASS: [10] Native response.blob() fast path & throttled onProgress notifications");

  // -------------------------------------------------------------------------
  // 11. Stale cached release() guard after evictVideoBlob
  // -------------------------------------------------------------------------
  resetPreloadStateForTesting();
  revokedUrls.length = 0;
  (globalThis as unknown as Record<string, unknown>).fetch = async () =>
    new Response(mp4Bytes, {
      status: 200,
      headers: { "Content-Type": "video/mp4", "Content-Length": String(mp4Bytes.byteLength) },
    });

  const subInitial = subscribePreloadVideoBlob("/generated/evict-guard.mp4");
  const resInitial = await subInitial.promise;
  const staleCachedSub = subscribePreloadVideoBlob("/generated/evict-guard.mp4");
  await staleCachedSub.promise;
  subInitial.release();

  evictVideoBlob("/generated/evict-guard.mp4");
  const replacementSub = subscribePreloadVideoBlob("/generated/evict-guard.mp4");
  const replacementRes = await replacementSub.promise;
  assert.notEqual(replacementRes.objectUrl, resInitial.objectUrl);

  staleCachedSub.release();
  assert.equal(
    revokedUrls.includes(replacementRes.objectUrl),
    false,
    "Stale cached release() MUST NOT revoke replacement ObjectURL after eviction"
  );
  assert.equal(
    getCachedVideoBlobUrl("/generated/evict-guard.mp4")?.objectUrl,
    replacementRes.objectUrl
  );
  replacementSub.release();
  assert.equal(revokedUrls.includes(replacementRes.objectUrl), true);
  console.log("  PASS: [11] Cached release() guards against revoking replacement ObjectURL");

  // -------------------------------------------------------------------------
  // 12. HD preload="auto", resync before promotion & post-promotion demotion
  // -------------------------------------------------------------------------
  resetPreloadStateForTesting();
  revokedUrls.length = 0;
  (globalThis as unknown as Record<string, unknown>).fetch = async () =>
    new Response(mp4Bytes, {
      status: 200,
      headers: { "Content-Type": "video/mp4", "Content-Length": String(mp4Bytes.byteLength) },
    });

  const hdSyncVid = Object.assign(
    createFakeVideo({ readyState: 0, duration: 4.0, currentTime: 0 }),
    { preload: "metadata" }
  );
  const syncTransientVid = createFakeVideo({ readyState: 4, duration: 4.0, currentTime: 1.0 });
  const syncHdSeekCtrlRef: { current: ReturnType<typeof createScrubSeekController> | null } = {
    current: null,
  };
  let syncProgress = 0.25;
  let resyncPromoted = false;
  let demotedCount = 0;

  const syncHandle = startHdBackgroundUpgrade({
    transientVideo: syncTransientVid as unknown as HTMLVideoElement,
    hdVideo: hdSyncVid as unknown as HTMLVideoElement & { preload: string },
    hdRawUrl: "/generated/hd-resync.mp4",
    initialRawUrl: "/generated/transient.mp4",
    deferMs: 5,
    getProgress: () => syncProgress,
    hdSeekCtrlRef: syncHdSeekCtrlRef,
    onPromoted: () => {
      resyncPromoted = true;
    },
    onDemoted: () => {
      demotedCount += 1;
    },
  });

  await new Promise((r) => setTimeout(r, 30));
  assert.equal(hdSyncVid.preload, "auto", "Sets hdVideo.preload='auto' before loading on iOS WebKit");

  hdSyncVid.readyState = 4;
  hdSyncVid.dispatchEvent("loadeddata");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(hdSyncVid.getMetrics().assignedTimes[0], 1.0);
  assert.equal(resyncPromoted, false);

  // User scrolls further while initial HD seek is in flight
  syncProgress = 0.6;
  hdSyncVid.seeking = false;
  hdSyncVid.dispatchEvent("seeked");
  assert.equal(
    resyncPromoted,
    false,
    "Defers promotion until resync seek completes when progress drifted > 60ms"
  );
  assert.equal(hdSyncVid.getMetrics().assignedTimes[1], 2.4);

  hdSyncVid.seeking = false;
  hdSyncVid.dispatchEvent("seeked");
  assert.equal(resyncPromoted, true, "Promotes HD video once resync seek settles");
  assert.equal(syncHandle.isDecoderWarmed(), true);

  hdSyncVid.dispatchEvent("error");
  assert.equal(demotedCount, 1, "Notifies caller via onDemoted when promoted HD video errors");
  assert.equal(syncHandle.isPromoted(), false, "Clears promoted state after HD decode error");
  assert.equal(hdSyncVid.src, "");
  syncHandle.destroy();
  console.log("  PASS: [12] HD preload='auto', resync-before-promote & post-promotion onDemoted");

  // -------------------------------------------------------------------------
  // 13. Primary HD bypasses secondary transient barrier & HAVE_METADATA wake-up
  // -------------------------------------------------------------------------
  resetPreloadStateForTesting();
  const seenPriorities: Record<string, string | undefined> = {};
  (globalThis as unknown as Record<string, unknown>).fetch = async (
    url: RequestInfo | URL,
    init?: RequestInit & { priority?: string }
  ) => {
    seenPriorities[String(url)] = init?.priority;
    return new Response(mp4Bytes, {
      status: 200,
      headers: { "Content-Type": "video/mp4", "Content-Length": String(mp4Bytes.byteLength) },
    });
  };

  const holdPrimary = beginPrimaryVideoLoad();
  const holdSecondaryTransient = beginTransientVideoLoad();
  holdPrimary(); // Primary transient finished while secondary transient still active

  const metaHdVid = createFakeVideo({ readyState: 0, duration: 4.0, currentTime: 0 });
  const metaTransientVid = createFakeVideo({ readyState: 4, duration: 4.0, currentTime: 0 });
  let metaPromoted = false;

  const metaHandle = startHdBackgroundUpgrade({
    transientVideo: metaTransientVid as unknown as HTMLVideoElement,
    hdVideo: metaHdVid as unknown as HTMLVideoElement,
    hdRawUrl: "/generated/primary-hd.mp4",
    initialRawUrl: "/generated/primary-transient.mp4",
    deferMs: 5,
    isPrimary: true,
    getProgress: () => 0,
    hdSeekCtrlRef: { current: null },
    onPromoted: () => {
      metaPromoted = true;
    },
  });

  await new Promise((r) => setTimeout(r, 35));
  assert.equal(
    seenPriorities["/generated/primary-hd.mp4"],
    "high",
    "Primary HD starts immediately with high priority even while secondary transient runs"
  );
  assert.ok(metaHdVid.src.startsWith("blob:mock://video-"));

  // Simulate opacity-0 browser stalling in HAVE_METADATA (readyState === 1)
  metaHdVid.readyState = 1;
  metaHdVid.dispatchEvent("loadedmetadata");
  await new Promise((r) => setTimeout(r, 85));
  assert.ok(
    metaHdVid.getMetrics().assignedTimes.length >= 1,
    "HAVE_METADATA wake timer seeks hdVideo to force decoder out of readyState === 1"
  );
  assert.equal(metaPromoted, false);

  metaHdVid.readyState = 4;
  metaHdVid.seeking = false;
  metaHdVid.dispatchEvent("seeked");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(metaPromoted, true, "Promotes HD video cleanly once wake seek settles");
  assert.equal(metaHandle.isDecoderWarmed(), true);

  holdSecondaryTransient();
  metaHandle.destroy();
  console.log("  PASS: [13] Primary HD priority bypass & HAVE_METADATA wake-up promotion");

  // -------------------------------------------------------------------------
  // 14. Persistent Cache Storage & localStorage marker survive RAM release & evict cleanly
  // -------------------------------------------------------------------------
  const origLocalStorageDesc = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const origCachesDesc = Object.getOwnPropertyDescriptor(globalThis, "caches");
  const mockStorageMap = new Map<string, string>();
  const mockCacheBuckets = new Map<string, Map<string, Response>>();

  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      get length() {
        return mockStorageMap.size;
      },
      key(index: number) {
        return Array.from(mockStorageMap.keys())[index] ?? null;
      },
      getItem(key: string) {
        return mockStorageMap.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        mockStorageMap.set(key, String(value));
      },
      removeItem(key: string) {
        mockStorageMap.delete(key);
      },
    },
  });

  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: {
      async open(name: string) {
        let bucket = mockCacheBuckets.get(name);
        if (!bucket) {
          bucket = new Map<string, Response>();
          mockCacheBuckets.set(name, bucket);
        }
        return {
          async match(req: RequestInfo | URL) {
            const found = bucket!.get(String(req));
            return found ? found.clone() : undefined;
          },
          async put(req: RequestInfo | URL, res: Response) {
            bucket!.set(String(req), res.clone());
          },
          async delete(req: RequestInfo | URL) {
            return bucket!.delete(String(req));
          },
        };
      },
      async delete(name: string) {
        return mockCacheBuckets.delete(name);
      },
    },
  });

  try {
    resetPreloadStateForTesting();
    let networkFetches = 0;
    const seenCacheModes: Array<RequestCache | undefined> = [];
    (globalThis as unknown as Record<string, unknown>).fetch = async (
      _url: RequestInfo | URL,
      init?: RequestInit
    ) => {
      networkFetches += 1;
      seenCacheModes.push(init?.cache);
      return new Response(mp4Bytes, {
        status: 200,
        headers: { "Content-Type": "video/mp4", "Content-Length": String(mp4Bytes.byteLength) },
      });
    };

    mockStorageMap.set("sw_video_cached_v4:/generated/cold-reload.mp4", "1");
    assert.equal(
      isVideoCachedPersisted("/generated/cold-reload.mp4"),
      true,
      "Detects pre-existing localStorage marker when RAM Sets are empty after reload"
    );

    const hdPersistedUrl = "/generated/hd-persisted.mp4?v=hd60-v3";
    const firstSub = subscribePreloadVideoBlob(hdPersistedUrl);
    const firstRes = await firstSub.promise;
    assert.equal(firstRes.isBlob, true);
    assert.equal(networkFetches, 1);
    assert.equal(seenCacheModes[0], "force-cache", "Uses force-cache to avoid reload revalidation");
    assert.equal(isVideoCachedPersisted(hdPersistedUrl), true);

    // Release RAM ObjectURL to simulate fresh page reload with empty RAM cache
    firstSub.release();
    assert.equal(getCachedVideoBlobUrl(hdPersistedUrl), null, "RAM blobCache cleared on release");
    assert.equal(isVideoCachedPersisted(hdPersistedUrl), true, "Persisted marker remains set across reload");

    const reloadPcts: number[] = [];
    const reloadSub = subscribePreloadVideoBlob(hdPersistedUrl, {
      onProgress: (pct) => reloadPcts.push(pct),
    });
    const reloadRes = await reloadSub.promise;
    assert.equal(reloadRes.isBlob, true);
    assert.equal(reloadPcts[reloadPcts.length - 1], 100);
    assert.equal(
      networkFetches,
      1,
      "Reload reads cached HD video from Cache Storage with zero network fetches"
    );
    reloadSub.release();

    // Evicting removes both localStorage marker and Cache Storage entry
    evictVideoBlob(hdPersistedUrl);
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(isVideoCachedPersisted(hdPersistedUrl), false);

    const postEvictSub = subscribePreloadVideoBlob(hdPersistedUrl);
    const postEvictRes = await postEvictSub.promise;
    assert.equal(postEvictRes.isBlob, true);
    assert.equal(networkFetches, 2, "Re-fetches cleanly from network after evictVideoBlob");
    postEvictSub.release();

    resetPreloadStateForTesting();
    console.log("  PASS: [14] Persistent Cache Storage hit on reload, force-cache & eviction cleanup\n");

    // [15] Stale localStorage marker without Cache Storage blob clears cleanly
    const staleUrl = "/generated/stale-evicted-hd.mp4";
    (globalThis as unknown as { localStorage: Storage }).localStorage.setItem(
      `sw_video_cached_v4:${staleUrl}`,
      "1"
    );
    assert.equal(isVideoCachedPersisted(staleUrl), true);
    const verified = await hasVerifiedPersistentVideoBlob(staleUrl);
    assert.equal(verified, false, "Detects evicted Cache Storage entry");
    assert.equal(isVideoCachedPersisted(staleUrl), false, "Clears stale localStorage marker");
    console.log("  PASS: [15] Stale persistent cache marker verification & cleanup\n");
  } finally {
    if (origLocalStorageDesc) {
      Object.defineProperty(globalThis, "localStorage", origLocalStorageDesc);
    } else {
      delete (globalThis as unknown as Record<string, unknown>).localStorage;
    }
    if (origCachesDesc) {
      Object.defineProperty(globalThis, "caches", origCachesDesc);
    } else {
      delete (globalThis as unknown as Record<string, unknown>).caches;
    }
  }
}

runTests().catch((err) => {
  console.error("Test failure:", err);
  process.exit(1);
});
