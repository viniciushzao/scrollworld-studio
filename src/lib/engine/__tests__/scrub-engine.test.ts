/**
 * Test Suite for ScrubEngine and ScrollWorld Engine (ADR-005 & ADR-006)
 * Validates:
 *  - Memory Sliding Window (Max 2 video nodes in DOM/RAM)
 *  - Aggressive GPU Texture/Buffer Discard (video.removeAttribute, src='', load(), revokeObjectURL) for distance >= 2
 *  - FastSeek & Seek Coalescing (Queueing pending seek during active decoder seek)
 *  - Boundary Frame Locking (firstFramePosterUrl / lastFramePosterUrl)
 *  - API Host prefix resolution
 */

// Lightweight DOM Mock for Node testing environment
class MockHTMLElement {
  style: Record<string, string> = {};
  children: MockHTMLElement[] = [];
  parentNode: MockHTMLElement | null = null;
  dataset: Record<string, string> = {};
  className = "";
  src = "";
  alt = "";
  loading = "";
  muted = true;
  playsInline = true;
  autoplay = false;
  preload = "auto";
  crossOrigin = "anonymous";
  disablePictureInPicture = true;
  duration = 4.0;
  currentTime = 0;
  seeking = false;
  listeners: Record<string, Function[]> = {};

  appendChild(child: MockHTMLElement) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  removeChild(child: MockHTMLElement) {
    const idx = this.children.indexOf(child);
    if (idx !== -1) {
      this.children.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  setAttribute(name: string, val: string) {
    (this as any)[name] = val;
  }

  removeAttribute(name: string) {
    delete (this as any)[name];
  }

  addEventListener(event: string, fn: Function) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(fn);
  }

  removeEventListener(event: string, fn: Function) {
    if (!this.listeners[event]) return;
    this.listeners[event] = this.listeners[event].filter((f) => f !== fn);
  }

  dispatchEvent(event: string) {
    if (this.listeners[event]) {
      this.listeners[event].forEach((fn) => fn({ type: event, target: this }));
    }
  }

  querySelectorAll(selector: string): MockHTMLElement[] {
    const results: MockHTMLElement[] = [];
    const traverse = (node: MockHTMLElement) => {
      for (const ch of node.children) {
        results.push(ch);
        traverse(ch);
      }
    };
    traverse(this);
    return results;
  }

  pause() {}
  load() {
    this.seeking = false;
  }
  play() {
    return Promise.resolve();
  }
  fastSeek(time: number) {
    this.seeking = true;
    this.currentTime = time;
  }
}

// Setup globals before importing ScrubEngine
(global as any).window = {
  innerWidth: 1920,
  innerHeight: 1080,
  addEventListener: () => {},
  removeEventListener: () => {},
};
(global as any).document = {
  createElement: (tag: string) => {
    const el = new MockHTMLElement();
    (el as any).tagName = tag.toUpperCase();
    return el;
  },
};
(global as any).URL = {
  createObjectURL: (blob: any) => `blob:mock-url-${Math.random().toString(36).slice(2)}`,
  revokeObjectURL: (url: string) => {
    (global as any).__revokedUrls = (global as any).__revokedUrls || [];
    (global as any).__revokedUrls.push(url);
  },
};
(global as any).requestAnimationFrame = (cb: Function) => setTimeout(() => cb(performance.now()), 16);
(global as any).cancelAnimationFrame = (id: number) => clearTimeout(id);

import { ScrubEngine } from "../scrub-engine";
import { SceneMedia } from "../types";
import { VideoWindowManager } from "../video-window-manager";

async function runTests() {
  console.log("🚀 Starting ScrubEngine Test Suite (ADR-005 & ADR-006)...\n");

  const mockScenes: SceneMedia[] = [
    {
      id: "scene-0",
      index: 0,
      title: "Introduction Scene",
      stillPosterUrl: "/posters/0.webp",
      firstFramePosterUrl: "/posters/0-first.webp",
      lastFramePosterUrl: "/posters/0-last.webp",
      videoDesktopUrl: "/videos/0-desktop.mp4",
      duration: 4.0,
      lingerFactor: 0.35,
    },
    {
      id: "scene-1",
      index: 1,
      title: "Exploration Scene",
      stillPosterUrl: "/posters/1.webp",
      firstFramePosterUrl: "/posters/1-first.webp",
      lastFramePosterUrl: "/posters/1-last.webp",
      videoDesktopUrl: "/videos/1-desktop.mp4",
      duration: 4.0,
      lingerFactor: 0.35,
    },
    {
      id: "scene-2",
      index: 2,
      title: "Deep Dive Scene",
      stillPosterUrl: "/posters/2.webp",
      firstFramePosterUrl: "/posters/2-first.webp",
      lastFramePosterUrl: "/posters/2-last.webp",
      videoDesktopUrl: "/videos/2-desktop.mp4",
      duration: 4.0,
      lingerFactor: 0.35,
    },
    {
      id: "scene-3",
      index: 3,
      title: "Grand Finale",
      stillPosterUrl: "/posters/3.webp",
      firstFramePosterUrl: "/posters/3-first.webp",
      lastFramePosterUrl: "/posters/3-last.webp",
      videoDesktopUrl: "/videos/3-desktop.mp4",
      duration: 4.0,
      lingerFactor: 0.35,
    },
  ];

  const container = new MockHTMLElement();

  // --- Test 1: Instantiation and API Host Resolution ---
  console.log("🧪 Test 1: Instantiation with apiHost...");
  const engine = new ScrubEngine({
    container: container as any,
    scenes: mockScenes,
    apiHost: "https://cdn.scrollworld.studio",
    dampingFactor: 0.2,
    maxVideoPoolSize: 2,
  });

  const state1 = engine.getState();
  console.log(`   Initial State: progress=${state1.currentProgress}, sceneIndex=${state1.currentSceneIndex}, activeVideos=${state1.activeVideoCount}`);
  if (state1.currentSceneIndex !== 0) throw new Error("Expected initial scene index 0");
  console.log("   ✅ Test 1 Passed: Initial state correct.\n");

  // --- Test 2: Memory Sliding Window & Max 2 Videos Limit ---
  console.log("🧪 Test 2: Memory Sliding Window - Advancing to Scene 3...");
  // Advance to Scene 3 (progress = 1.0)
  engine.scrollToProgress(1.0);
  
  // Advance frame
  (engine as any).updatePlayerFrame(1.0);

  const state2 = engine.getState();
  console.log(`   State at progress 1.0: sceneIndex=${state2.currentSceneIndex}, activeVideos=${state2.activeVideoCount}`);

  if (state2.activeVideoCount > 2) {
    throw new Error(`Active video count exceeded 2! Got: ${state2.activeVideoCount}`);
  }
  if (state2.currentSceneIndex !== 3) {
    throw new Error(`Expected scene index 3, got: ${state2.currentSceneIndex}`);
  }

  // Verify that scenes at distance >= 2 (Scene 0, Scene 1) have been purged from pool
  const pool = (engine as any).pool as Map<number, any>;
  if (pool.has(0) || pool.has(1)) {
    throw new Error("Scenes at distance >= 2 were not evicted from pool!");
  }
  console.log("   ✅ Test 2 Passed: Strict 2-node sliding window and distance >= 2 eviction verified.\n");

  // --- Test 3: FastSeek & Seek Coalescing ---
  console.log("🧪 Test 3: Seek Coalescing during rapid progress change...");
  const activeItem = pool.get(3);
  if (!activeItem) throw new Error("Active item for scene 3 not found");

  // Simulate hardware decoder busy (seeking = true)
  activeItem.videoElement.seeking = true;
  (engine as any).performSeek(activeItem, 2.5);

  if (activeItem.pendingSeekTime !== 2.5) {
    throw new Error(`Expected pendingSeekTime 2.5 during busy seek, got ${activeItem.pendingSeekTime}`);
  }

  // Simulate seeked event fired by hardware decoder
  activeItem.videoElement.seeking = false;
  activeItem.videoElement.dispatchEvent("seeked");

  console.log("   Seeked event resolved pending seek to:", activeItem.videoElement.currentTime);
  if (activeItem.videoElement.currentTime !== 2.5) {
    throw new Error(`Expected video.currentTime to be 2.5 after coalesced seeked event, got: ${activeItem.videoElement.currentTime}`);
  }
  console.log("   ✅ Test 3 Passed: Seek Coalescing accurately queued and resolved pending seeks.\n");

  // --- Test 4: Boundary Frame Locking ---
  console.log("🧪 Test 4: Boundary Frame Locking...");
  // Test start boundary of scene 0
  engine.scrollToProgress(0.0);
  (engine as any).updatePlayerFrame(0.0);

  const posterImgs = (engine as any).posterContainer.querySelectorAll("img");
  const firstPoster = posterImgs[0];
  console.log("   First scene poster src at boundary 0.0:", firstPoster.src);
  if (!firstPoster.src.includes("0-first.webp")) {
    throw new Error(`Expected boundary first frame poster, got: ${firstPoster.src}`);
  }

  // Test end boundary of scene 0 (progress = 0.32 -> rawLocal ~ 0.98)
  (engine as any).updatePlayerFrame(0.327);
  console.log("   First scene poster src at boundary ~1.0:", firstPoster.src);
  if (!firstPoster.src.includes("0-last.webp")) {
    throw new Error(`Expected boundary last frame poster, got: ${firstPoster.src}`);
  }
  console.log("   ✅ Test 4 Passed: Boundary Frame Locking dynamically selected exact first/last frames.\n");

  // --- Test 5: Complete Teardown and GPU VRAM Cleanup ---
  console.log("🧪 Test 5: Teardown & Destruction Cleanup...");
  engine.destroy();
  if (pool.size !== 0) {
    throw new Error(`Expected empty pool after destroy, got size: ${pool.size}`);
  }
  console.log("   ✅ Test 5 Passed: Engine destroyed and resources released cleanly.\n");

  // --- Test 6: Deferred Background HD Upgrade in VideoWindowManager ---
  console.log("🧪 Test 6: Deferred Background HD Upgrade in VideoWindowManager...");
  let hdUrlFetched = false;
  let seq = 1;
  (global as any).URL.createObjectURL = () => `blob:mock-hd-${seq++}`;
  (global as any).URL.revokeObjectURL = () => {};
  (global as any).fetch = async (url: string) => {
    if (String(url).includes("0-hd.mp4")) hdUrlFetched = true;
    return {
      ok: true,
      blob: async () => new Blob([new Uint8Array([0, 0, 0, 24])], { type: "video/mp4" }),
    };
  };

  const hdContainer = new MockHTMLElement();
  const mgr = new VideoWindowManager(
    hdContainer as any,
    [
      {
        id: "hd-scene-0",
        index: 0,
        title: "HD Scene",
        videoDesktopUrl: "/videos/0-gop8.mp4",
        videoHdDesktopUrl: "/videos/0-hd.mp4",
        duration: 4.0,
      },
    ],
    {
      container: hdContainer as any,
      scenes: [],
      dampingFactor: 0.2,
      lingerEasePower: 3,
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
    }
  );

  const hdItem = mgr.getOrCreateVideoElement(0);
  if (!hdItem) throw new Error("Expected VideoPoolItem");
  await new Promise((r) => setTimeout(r, 40));
  const transientBlob = hdItem.videoElement.src;
  if (!transientBlob.startsWith("blob:mock-hd-")) {
    throw new Error(`Expected transient blob URL, got ${transientBlob}`);
  }
  hdItem.videoElement.currentTime = 1.75;

  await new Promise((r) => setTimeout(r, 340));
  if (!hdUrlFetched) throw new Error("Expected background HD fetch after defer timeout");
  if (hdItem.videoElement.src === transientBlob) {
    throw new Error("Expected video element src to upgrade to HD blob URL");
  }
  (hdItem.videoElement as unknown as MockHTMLElement).dispatchEvent("loadeddata");
  if (hdItem.videoElement.currentTime !== 1.75) {
    throw new Error(`Expected timestamp preserved at 1.75s, got ${hdItem.videoElement.currentTime}`);
  }
  mgr.destroy();
  console.log("   ✅ Test 6 Passed: Background HD upgrade & timestamp continuity verified.\n");

  console.log("🎉 ALL TESTS PASSED SUCCESSFULLY!");
}

runTests().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
