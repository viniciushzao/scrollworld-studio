/**
 * Test Suite for public/embed/scroll-world.js (ADR-005 & ADR-006)
 * Validates:
 *  - Global ScrollWorld.mount & ScrollWorldEngine
 *  - Custom Element <scroll-world> with api-host, project-id, src resolution
 *  - Sliding Window memory eviction (distance >= 2)
 */

import * as fs from "fs";
import * as path from "path";

// Setup DOM mocks
class MockHTMLElement {
  style: Record<string, string> = {};
  children: MockHTMLElement[] = [];
  parentNode: MockHTMLElement | null = null;
  dataset: Record<string, string> = {};
  className = "";
  classList = {
    add: (cls: string) => { this.className += ` ${cls}`; },
    remove: (cls: string) => { this.className = this.className.replace(cls, "").trim(); },
    contains: (cls: string) => this.className.includes(cls),
  };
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
  attributes: Record<string, string> = {};

  attachShadow(opts: any) {
    const shadow = new MockHTMLElement();
    (shadow as any).mode = opts.mode;
    (shadow as any).host = this;
    return shadow;
  }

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
    this.attributes[name] = val;
    (this as any)[name] = val;
  }

  getAttribute(name: string) {
    return this.attributes[name] || null;
  }

  hasAttribute(name: string) {
    return name in this.attributes;
  }

  removeAttribute(name: string) {
    delete this.attributes[name];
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

  querySelector(selector: string): MockHTMLElement | null {
    const results = this.querySelectorAll(selector);
    return results[0] || null;
  }

  querySelectorAll(selector: string): MockHTMLElement[] {
    const results: MockHTMLElement[] = [];
    const traverse = (node: MockHTMLElement) => {
      for (const ch of node.children) {
        let matches = true;
        if (selector === 'script[type="application/json"]') {
          matches = (ch as any).tagName === "SCRIPT" && ch.getAttribute("type") === "application/json";
        } else if (selector.startsWith(".")) {
          matches = ch.classList.contains(selector.slice(1));
        } else if (/^[a-zA-Z0-9_-]+$/.test(selector)) {
          matches = (ch as any).tagName === selector.toUpperCase();
        }
        if (matches) results.push(ch);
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

const customElementsRegistry: Record<string, any> = {};

(global as any).window = {
  innerWidth: 1920,
  innerHeight: 1080,
  addEventListener: () => {},
  removeEventListener: () => {},
};

(global as any).document = {
  nodeType: 9,
  createElement: (tag: string) => {
    const el = new MockHTMLElement();
    (el as any).tagName = tag.toUpperCase();
    return el;
  },
  querySelector: () => new MockHTMLElement(),
};

(global as any).HTMLElement = MockHTMLElement;
(global as any).customElements = {
  get: (name: string) => customElementsRegistry[name],
  define: (name: string, cls: any) => {
    customElementsRegistry[name] = cls;
  },
};

(global as any).URL = {
  createObjectURL: () => `blob:embed-test-${Math.random().toString(36).slice(2)}`,
  revokeObjectURL: () => {},
};
(global as any).requestAnimationFrame = (cb: Function) => setTimeout(() => cb(performance.now()), 16);
(global as any).cancelAnimationFrame = (id: number) => clearTimeout(id);

async function runEmbedTests() {
  console.log("🚀 Starting scroll-world.js Embed Test Suite...\n");

  const embedScriptPath = path.resolve(process.cwd(), "public/embed/scroll-world.js");
  const embedCode = fs.readFileSync(embedScriptPath, "utf-8");

  // Execute scroll-world.js in global context
  eval(embedCode);

  const ScrollWorld = (global as any).window.ScrollWorld;
  if (!ScrollWorld) throw new Error("ScrollWorld global not registered!");
  console.log(`   ScrollWorld version: ${ScrollWorld.version}`);

  const mockScenes = [
    { id: "s0", title: "Scene 0", stillPosterUrl: "/s0.jpg", firstFramePosterUrl: "/s0-first.jpg", lastFramePosterUrl: "/s0-last.jpg", videoDesktopUrl: "/s0.mp4", duration: 4 },
    { id: "s1", title: "Scene 1", stillPosterUrl: "/s1.jpg", firstFramePosterUrl: "/s1-first.jpg", lastFramePosterUrl: "/s1-last.jpg", videoDesktopUrl: "/s1.mp4", duration: 4 },
    { id: "s2", title: "Scene 2", stillPosterUrl: "/s2.jpg", firstFramePosterUrl: "/s2-first.jpg", lastFramePosterUrl: "/s2-last.jpg", videoDesktopUrl: "/s2.mp4", duration: 4 },
  ];

  // Test 1: Mount with apiHost
  console.log("🧪 Test 1: ScrollWorld.mount with apiHost and Sliding Window...");
  const rootEl = new MockHTMLElement();
  const player = ScrollWorld.mount(rootEl, {
    scenes: mockScenes,
    apiHost: "https://mycdn.example.com",
    maxVideoPoolSize: 2,
  });

  const state1 = player.getState();
  console.log(`   Initial active videos in pool: ${state1.activeVideoCount}`);

  // Test 2: Progress to scene 2 and verify sliding window eviction
  player.scrollTo(1.0);
  player.updateFrame(1.0);

  const state2 = player.getState();
  console.log(`   State after jump to end: activeScene=${state2.currentSceneIndex}, activeVideos=${state2.activeVideoCount}`);
  if (state2.activeVideoCount > 2) throw new Error("Sliding window exceeded 2 videos in public/embed/scroll-world.js");
  if (player.pool[0]) throw new Error("Scene 0 was not evicted when at distance 2 in embed engine!");

  console.log("   ✅ Test 1 & 2 Passed: Embed engine sliding window and eviction verified.\n");
  player.destroy();

  // Test 3: Custom Element definition and api-host
  console.log("🧪 Test 3: <scroll-world> Custom Element registration and api-host support...");
  const ScrollWorldElement = customElementsRegistry["scroll-world"];
  if (!ScrollWorldElement) throw new Error("<scroll-world> custom element was not defined!");

  const el = new ScrollWorldElement();
  el.setAttribute("api-host", "https://api.myproject.com");
  el.setAttribute("project-id", "project-abc");

  console.log("   Observed attributes on <scroll-world>:", ScrollWorldElement.observedAttributes);
  if (!ScrollWorldElement.observedAttributes.includes("api-host")) {
    throw new Error("'api-host' is missing from <scroll-world> observedAttributes!");
  }
  el.disconnectedCallback();
  console.log("   ✅ Test 3 Passed: Custom Element <scroll-world> supports 'api-host' attribute.\n");

  // Test 4: Direct video attribute support on <scroll-world>
  console.log("🧪 Test 4: <scroll-world> Direct video attributes parsing (ADR-006)...");
  const directEl = new ScrollWorldElement();
  directEl.setAttribute("video-desktop", "/generated/samsung_s26_desktop_gop8.mp4");
  directEl.setAttribute("video-mobile", "/generated/samsung_s26_mobile_gop4.mp4");
  directEl.setAttribute("poster", "/generated/samsung_s26_scene1_start.png");
  directEl.setAttribute("damping", "0.18");
  directEl.connectedCallback();

  if (!directEl.scenes || directEl.scenes.length !== 1) {
    throw new Error("<scroll-world> did not parse direct video attributes into scene!");
  }
  if (directEl.scenes[0].videoDesktopUrl !== "/generated/samsung_s26_desktop_gop8.mp4") {
    throw new Error("<scroll-world> videoDesktopUrl mismatch!");
  }
  directEl.disconnectedCallback();
  console.log("   ✅ Test 4 Passed: Direct video attributes initialized into scene.\n");

  console.log("🎉 ALL EMBED TESTS PASSED SUCCESSFULLY!");
  process.exit(0);
}

runEmbedTests().catch((err) => {
  console.error("❌ Embed test failed:", err);
  process.exit(1);
});

