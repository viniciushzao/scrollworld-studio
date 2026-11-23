/**
 * OrbitFlow Studio Universal Standalone Web Component & Embed Engine (Legacy ScrollWorld Compat)
 * Version: 2.1.0 (High-Performance 60 FPS Engine - ADR-005 & ADR-006)
 * Features:
 *  - Custom Elements <orbit-flow> and <scroll-world> with Shadow DOM encapsulation
 *  - Full support for 'api-host' attribute for seamless remote embeds & CORS handling
 *  - Memory Sliding Window (Hard limit: max 2 active <video> elements in RAM/DOM)
 *  - Aggressive GPU Texture & VRAM disposal (video.removeAttribute('src'), video.src = '', video.load())
 *  - Direct HTTP 206 Range Requests streaming with on-demand blob caching
 *  - Enhanced Seek Coalescing with fastSeek & queued pending seek (Zero decoder thrashing)
 *  - Boundary Frame Locking (first/last frame poster lock with 0 glitch visual and 0 CLS)
 *  - iOS Safari Priming (Zero black screen on WebKit/Mobile Safari)
 *  - Cubic Linger Easing & 60 FPS RequestAnimationFrame lerp loop
 *  - URL.revokeObjectURL lifecycle management for out-of-view scenes (distance >= 2)
 */

(function (window, document) {
  'use strict';

  // --- Utility Functions ---
  function clamp(val, min, max) {
    return Math.min(Math.max(val, min), max);
  }

  function lerp(a, b, f) {
    return a + (b - a) * f;
  }

  function applyLingerEase(t, lingerFactor) {
    var k = clamp(lingerFactor !== undefined ? lingerFactor : 0.35, 0, 0.95);
    return t - (k / (2 * Math.PI)) * Math.sin(2 * Math.PI * t);
  }

  // --- Shadow DOM Stylesheet ---
  var SHADOW_STYLES = `
    :host {
      display: block;
      position: relative;
      width: 100%;
      height: 100%;
      min-height: 100vh;
      overflow: hidden;
      background-color: #000000;
      box-sizing: border-box;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #ffffff;
      user-select: none;
      -webkit-user-select: none;
      touch-action: none;
    }

    :host *, :host *::before, :host *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    .sw-root {
      position: relative;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background-color: #000000;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    /* Mobile Framed Container */
    :host([mode="mobile"]) .sw-root,
    .sw-root.is-mobile-frame {
      max-width: 420px;
      aspect-ratio: 9 / 16;
      height: 90vh;
      max-height: 840px;
      border-radius: 40px;
      border: 5px solid rgba(255, 255, 255, 0.15);
      box-shadow: 0 0 50px rgba(6, 182, 212, 0.2), 0 25px 50px -12px rgba(0, 0, 0, 0.8);
      margin: auto;
    }

    /* Layer 1: Boundary Frame Posters */
    .sw-posters-layer {
      position: absolute;
      inset: 0;
      z-index: 1;
      pointer-events: none;
      overflow: hidden;
    }

    .sw-poster-img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      opacity: 0;
      transition: opacity 0.22s cubic-bezier(0.16, 1, 0.3, 1);
      will-change: opacity;
    }

    .sw-poster-img.active {
      opacity: 1;
    }

    /* Layer 2: Video Pool (Max 2 DOM nodes) */
    .sw-videos-layer {
      position: absolute;
      inset: 0;
      z-index: 2;
      pointer-events: none;
      overflow: hidden;
    }

    .sw-video-element {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      opacity: 0;
      transition: opacity 0.2s ease-out;
      will-change: opacity, transform;
      background-color: transparent;
    }

    .sw-video-element.is-visible {
      opacity: 1;
    }

    /* Layer 3: Text & Overlays */
    .sw-overlay-layer {
      position: absolute;
      inset: 0;
      z-index: 3;
      pointer-events: none;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: clamp(16px, 4vw, 36px);
    }

    .sw-header-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      width: 100%;
    }

    .sw-scene-badge {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: rgba(0, 0, 0, 0.65);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1px solid rgba(255, 255, 255, 0.15);
      padding: 6px 14px;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #ffffff;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
    }

    .sw-badge-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #06b6d4;
      box-shadow: 0 0 10px #06b6d4;
      animation: sw-pulse 2s infinite;
    }

    @keyframes sw-pulse {
      0%, 100% { transform: scale(1); opacity: 1; }
      50% { transform: scale(1.25); opacity: 0.7; }
    }

    .sw-progress-badge {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 11px;
      color: #67e8f9;
      background: rgba(0, 0, 0, 0.65);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1px solid rgba(255, 255, 255, 0.15);
      padding: 5px 12px;
      border-radius: 9999px;
      font-weight: 600;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
    }

    /* Content Card */
    .sw-content-card {
      max-width: 540px;
      background: rgba(0, 0, 0, 0.75);
      backdrop-filter: blur(24px);
      -webkit-backdrop-filter: blur(24px);
      border: 1px solid rgba(255, 255, 255, 0.14);
      border-radius: 24px;
      padding: clamp(18px, 3.2vw, 28px);
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.6);
      transition: opacity 0.25s ease-out, transform 0.25s ease-out;
    }

    .sw-subtitle {
      color: #22d3ee;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      margin-bottom: 6px;
      font-family: ui-monospace, monospace;
    }

    .sw-title {
      font-size: clamp(20px, 3.5vw, 30px);
      font-weight: 800;
      line-height: 1.15;
      letter-spacing: -0.02em;
      margin-bottom: 8px;
      color: #ffffff;
      text-shadow: 0 2px 12px rgba(0, 0, 0, 0.8);
    }

    .sw-desc {
      font-size: clamp(12px, 1.8vw, 14px);
      color: rgba(255, 255, 255, 0.82);
      line-height: 1.55;
      margin-bottom: 12px;
    }

    .sw-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .sw-tag {
      font-size: 10px;
      font-weight: 600;
      background: rgba(255, 255, 255, 0.1);
      border: 1px solid rgba(255, 255, 255, 0.12);
      padding: 3px 8px;
      border-radius: 6px;
      color: rgba(255, 255, 255, 0.9);
    }

    .sw-cta-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-top: 10px;
      padding: 8px 16px;
      background: #06b6d4;
      color: #000000;
      font-weight: 700;
      font-size: 12px;
      border-radius: 9999px;
      text-decoration: none;
      pointer-events: auto;
      cursor: pointer;
      box-shadow: 0 4px 14px rgba(6, 182, 212, 0.4);
      transition: transform 0.15s ease, background 0.15s ease;
    }

    .sw-cta-btn:hover {
      background: #22d3ee;
      transform: translateY(-1px);
    }

    /* Bottom Progress Bar */
    .sw-progress-track {
      position: absolute;
      bottom: 0;
      left: 0;
      right: 0;
      height: 3px;
      background: rgba(255, 255, 255, 0.12);
      z-index: 10;
    }

    .sw-progress-fill {
      height: 100%;
      background: linear-gradient(90deg, #06b6d4, #3b82f6);
      width: 0%;
      transition: width 0.04s linear;
    }

    /* Telemetry HUD */
    .sw-telemetry-hud {
      position: absolute;
      top: 16px;
      left: 16px;
      z-index: 20;
      background: rgba(0, 0, 0, 0.85);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid rgba(6, 182, 212, 0.3);
      border-radius: 12px;
      padding: 10px 14px;
      font-family: ui-monospace, SFMono-Regular, monospace;
      font-size: 10px;
      color: #94a3b8;
      line-height: 1.6;
      pointer-events: none;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
    }

    .sw-telemetry-title {
      color: #00f3ff;
      font-weight: 700;
      margin-bottom: 4px;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .sw-loading-spinner {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      font-size: 12px;
      color: #00f3ff;
      font-family: ui-monospace, monospace;
    }
  `;

  // --- ScrollWorld Engine Core ---
  function ScrollWorldEngine(container, options) {
    this.container = typeof container === 'string' ? document.querySelector(container) : container;
    if (!this.container) throw new Error('ScrollWorld: Container element not found');

    this.options = Object.assign({
      scenes: [],
      dampingFactor: 0.18,
      lingerFactor: 0.35,
      maxVideoPoolSize: 2, // ADR-005 & ADR-006: Hard maximum 2 videos in RAM/DOM
      mode: 'desktop',
      preferBlobStreaming: false,
      apiHost: '',
      useStickyTrack: false,
      preventWheel: true,
      showOverlay: true,
      showProgress: true,
      debug: false,
      onProgress: null,
      onSceneChange: null,
      onFpsUpdate: null,
    }, options || {});

    this.scenes = this.options.scenes || [];
    this.pool = {}; // sceneIndex -> { sceneIndex, videoElement, rawUrl, blobUrl, objectUrl, isAttached, isLoaded, isSeeking, pendingSeekTime, lastUsedTimestamp }
    this.blobCache = {}; // rawUrl -> objectUrl
    this.fetchingBlobs = {}; // rawUrl -> Promise<string>

    this.currentProgress = 0;
    this.targetProgress = 0;
    this.currentSceneIndex = 0;
    this.localSceneProgress = 0;
    this.isPrimed = false;
    this.isDestroyed = false;
    this._initialFrameRendered = false;
    this.rafId = null;

    // Telemetry & FPS tracking
    this.frameCount = 0;
    this.lastFpsUpdate = performance.now();
    this.currentFps = 60;
    this.isSeekingActive = false;

    // Gesture & Pointer drag state
    this.isDragging = false;
    this.dragStartY = 0;

    this.boundHandlers = {};
    this.initDOM();
    this.setupTouchPriming();
    this.setupInteractions();
    if (!this.scenes.length && this.options.projectId) {
      this._fetchRemoteProject(this.options.projectId);
    } else {
      this.preloadInitialMedia();
    }
    this.startLoop();
  }

  ScrollWorldEngine.prototype.normalizeScenes = function (rawScenes) {
    if (!Array.isArray(rawScenes)) return [];
    return rawScenes.map(function (s, idx) {
      var videoDesktop = s.videoDesktopUrl || s.clipDesktop || s.videoUrl || '';
      var videoMobile = s.videoMobileUrl || s.clipMobile || '';

      if (!videoDesktop && Array.isArray(s.videoClips) && s.videoClips.length > 0) {
        var diveClip = null;
        for (var i = 0; i < s.videoClips.length; i++) {
          var c = s.videoClips[i];
          if (c && c.type === 'DIVE' && c.status === 'READY') {
            diveClip = c;
            break;
          }
        }
        if (!diveClip) diveClip = s.videoClips[0];
        if (diveClip && diveClip.url) {
          videoDesktop = diveClip.url;
          if (diveClip.aspectRatio === '9:16' || (diveClip.resolution && diveClip.resolution.indexOf('720x1280') !== -1)) {
            videoMobile = diveClip.url;
          }
        }
      }

      var connectorClipUrl = s.connectorVideoUrl;
      if (!connectorClipUrl && Array.isArray(s.videoClips)) {
        for (var j = 0; j < s.videoClips.length; j++) {
          if (s.videoClips[j] && s.videoClips[j].type === 'CONNECTOR' && s.videoClips[j].url) {
            connectorClipUrl = s.videoClips[j].url;
            break;
          }
        }
      }

      var ctaText = s.ctaText !== undefined ? s.ctaText : (s.cta ? s.cta.text : undefined);
      var ctaUrl = s.ctaUrl !== undefined ? s.ctaUrl : (s.cta ? s.cta.url : undefined);

      return Object.assign({}, s, {
        id: s.id || ('scene-' + idx),
        index: s.order !== undefined ? s.order : (s.index !== undefined ? s.index : idx),
        title: s.title || ('Scene ' + (idx + 1)),
        subtitle: s.subtitle || '',
        description: s.description || '',
        stillPosterUrl: s.stillPosterUrl || s.stillUrl || s.knockoutUrl || '',
        stillUrl: s.stillUrl || s.stillPosterUrl || s.knockoutUrl || '',
        firstFramePosterUrl: s.firstFramePosterUrl || s.stillPosterUrl || s.stillUrl || '',
        lastFramePosterUrl: s.lastFramePosterUrl || s.stillPosterUrl || s.stillUrl || '',
        connectorVideoUrl: connectorClipUrl,
        videoDesktopUrl: videoDesktop,
        videoMobileUrl: videoMobile || videoDesktop,
        lingerFactor: s.lingerFactor !== undefined && s.lingerFactor !== null ? s.lingerFactor : 0.35,
        ctaText: ctaText,
        ctaUrl: ctaUrl,
        cta: ctaText ? { text: ctaText, url: ctaUrl || '#' } : s.cta,
      });
    });
  };

  ScrollWorldEngine.prototype._fetchRemoteProject = function (projectIdOrUrl) {
    if (!projectIdOrUrl) return Promise.resolve([]);
    var self = this;
    var url = '';
    if (/^https?:\/\//i.test(projectIdOrUrl) || projectIdOrUrl.indexOf('/') === 0) {
      url = this.resolveUrl(projectIdOrUrl);
    } else {
      var base = this.options.apiHost ? this.options.apiHost.replace(/\/+$/, '') : '';
      url = (base ? base : '') + '/api/projects/' + encodeURIComponent(projectIdOrUrl);
    }

    return fetch(url, { mode: 'cors' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (json) {
        var data = json.data || json;
        self.scenes = self.normalizeScenes(data.scenes || []);
        self.renderPosters();
        self.renderOverlayStructure();
        self.preloadInitialMedia();
        self._initialFrameRendered = false;
        self.updateFrame(self.currentProgress);
        return self.scenes;
      })
      .catch(function (err) {
        console.error('[ScrollWorld] Failed to load remote project from ' + url + ':', err);
        return [];
      });
  };

  /**
   * Resolves URLs with apiHost if configured
   */
  ScrollWorldEngine.prototype.resolveUrl = function (url) {
    if (!url) return '';
    if (/^https?:\/\//i.test(url) || url.indexOf('blob:') === 0 || url.indexOf('data:') === 0) {
      return url;
    }
    if (this.options.apiHost) {
      var base = this.options.apiHost.replace(/\/+$/, '');
      var path = url.replace(/^\/+/, '');
      return base + '/' + path;
    }
    return url;
  };

  ScrollWorldEngine.prototype.resolveVideoUrl = function (scene) {
    if (!scene) return '';
    var isMobile = this.options.mode === 'mobile' || (this.options.mode === 'auto' && window.innerWidth < 768);
    var raw = isMobile && (scene.videoMobileUrl || scene.clipMobile)
      ? (scene.videoMobileUrl || scene.clipMobile)
      : (scene.videoDesktopUrl || scene.clipDesktop || scene.videoUrl || '');
    return this.resolveUrl(raw);
  };

  ScrollWorldEngine.prototype.resolvePosterUrl = function (scene, type) {
    if (!scene) return '';
    var isMobile = this.options.mode === 'mobile' || (this.options.mode === 'auto' && window.innerWidth < 768);
    var raw = '';

    if (type === 'first') {
      raw = scene.firstFramePosterUrl || scene.stillPosterUrl || scene.stillUrl || (isMobile ? scene.stillMobile || scene.stillDesktop : scene.stillDesktop || scene.stillMobile) || '';
    } else if (type === 'last') {
      raw = scene.lastFramePosterUrl || scene.stillPosterUrl || scene.stillUrl || (isMobile ? scene.stillMobile || scene.stillDesktop : scene.stillDesktop || scene.stillMobile) || '';
    } else {
      raw = scene.stillPosterUrl || scene.stillUrl || (isMobile ? scene.stillMobile || scene.stillDesktop : scene.stillDesktop || scene.stillMobile) || '';
    }

    return this.resolveUrl(raw);
  };

  ScrollWorldEngine.prototype.initDOM = function () {
    var styleTarget = this.container.host || this.container;
    // If container is not ShadowRoot, apply host-like styles
    if (this.container.nodeType === 1 && !this.container.shadowRoot) {
      styleTarget.style.position = 'relative';
      styleTarget.style.overflow = 'hidden';
      styleTarget.style.userSelect = 'none';
      styleTarget.style.backgroundColor = '#000000';
    }

    // Root wrapper
    this.root = document.createElement('div');
    this.root.className = 'sw-root' + (this.options.mode === 'mobile' ? ' is-mobile-frame' : '');

    // Layer 1: Boundary Frame Posters
    this.posterLayer = document.createElement('div');
    this.posterLayer.className = 'sw-posters-layer';

    // Layer 2: Video Pool (Sliding Window, max 2 nodes)
    this.videoLayer = document.createElement('div');
    this.videoLayer.className = 'sw-videos-layer';

    // Layer 3: Overlay Layer
    this.overlayLayer = document.createElement('div');
    this.overlayLayer.className = 'sw-overlay-layer';
    if (!this.options.showOverlay) {
      this.overlayLayer.style.display = 'none';
    }

    // Progress Bar Track
    this.progressTrack = document.createElement('div');
    this.progressTrack.className = 'sw-progress-track';
    this.progressFill = document.createElement('div');
    this.progressFill.className = 'sw-progress-fill';
    this.progressTrack.appendChild(this.progressFill);
    if (!this.options.showProgress) {
      this.progressTrack.style.display = 'none';
    }

    // Telemetry HUD
    this.telemetryHud = document.createElement('div');
    this.telemetryHud.className = 'sw-telemetry-hud';
    this.telemetryHud.style.display = this.options.debug ? 'block' : 'none';

    this.root.appendChild(this.posterLayer);
    this.root.appendChild(this.videoLayer);
    this.root.appendChild(this.overlayLayer);
    this.root.appendChild(this.progressTrack);
    this.root.appendChild(this.telemetryHud);

    this.container.appendChild(this.root);

    this.renderPosters();
    this.renderOverlayStructure();
  };

  ScrollWorldEngine.prototype.renderPosters = function () {
    this.posterLayer.innerHTML = '';
    this.posterElements = [];
    var self = this;
    this.scenes.forEach(function (sc, idx) {
      var posterUrl = self.resolvePosterUrl(sc, 'still');
      if (posterUrl) {
        var img = document.createElement('img');
        img.className = 'sw-poster-img' + (idx === 0 ? ' active' : '');
        img.src = posterUrl;
        img.alt = sc.title || 'Scene Poster';
        img.dataset.sceneIndex = idx.toString();
        img.loading = idx === 0 ? 'eager' : 'lazy';
        self.posterLayer.appendChild(img);
        self.posterElements.push(img);
      }
    });
  };

  ScrollWorldEngine.prototype.renderOverlayStructure = function () {
    this.overlayLayer.innerHTML = `
      <div class="sw-header-bar">
        <div class="sw-scene-badge">
          <span class="sw-badge-dot"></span>
          <span id="sw-badge-text">SCENE 1 OF ${Math.max(1, this.scenes.length)}</span>
        </div>
        <div class="sw-progress-badge" id="sw-progress-text">0% SCROLL</div>
      </div>

      <div class="sw-content-card" id="sw-content-card">
        <div class="sw-subtitle" id="sw-subtitle"></div>
        <h2 class="sw-title" id="sw-title"></h2>
        <p class="sw-desc" id="sw-desc"></p>
        <div class="sw-tags" id="sw-tags"></div>
        <a class="sw-cta-btn" id="sw-cta-btn" style="display: none;" target="_blank" rel="noopener noreferrer"></a>
      </div>
    `;
    this.updateOverlayContent();
  };

  ScrollWorldEngine.prototype.setupDOM = ScrollWorldEngine.prototype.initDOM;

  ScrollWorldEngine.prototype.sanitizeCtaUrl = function (url) {
    if (!url || typeof url !== 'string') return '#';
    var trimmed = url.trim();
    if (trimmed.indexOf('//') === 0) return '#';
    if (trimmed.indexOf('/') === 0 || trimmed.indexOf('#') === 0) return trimmed;
    try {
      var parsed = new URL(trimmed, 'https://scrollworld.local');
      var proto = parsed.protocol.toLowerCase();
      if (proto === 'https:' || proto === 'http:' || proto === 'mailto:' || proto === 'tel:') {
        return trimmed;
      }
    } catch (e) {}
    if (/^(https?|mailto|tel):/i.test(trimmed)) {
      return trimmed;
    }
    return '#';
  };

  ScrollWorldEngine.prototype.updateOverlayContent = function () {
    if (!this.options.showOverlay) return;

    var sc = this.scenes[this.currentSceneIndex];
    if (!sc) return;

    var badgeText = this.overlayLayer.querySelector('#sw-badge-text');
    var progressText = this.overlayLayer.querySelector('#sw-progress-text');
    var sub = this.overlayLayer.querySelector('#sw-subtitle');
    var title = this.overlayLayer.querySelector('#sw-title');
    var desc = this.overlayLayer.querySelector('#sw-desc');
    var tagsContainer = this.overlayLayer.querySelector('#sw-tags');
    var ctaBtn = this.overlayLayer.querySelector('#sw-cta-btn');
    var card = this.overlayLayer.querySelector('#sw-content-card');

    if (badgeText) {
      badgeText.textContent = 'SCENE ' + (this.currentSceneIndex + 1) + ' OF ' + this.scenes.length;
    }
    if (progressText) {
      progressText.textContent = Math.round(this.currentProgress * 100) + '% SCROLL';
    }
    if (sub) {
      sub.textContent = sc.subtitle || '';
      sub.style.display = sc.subtitle ? 'block' : 'none';
    }
    if (title) {
      title.textContent = sc.title || '';
    }
    if (desc) {
      desc.textContent = sc.description || '';
      desc.style.display = sc.description ? 'block' : 'none';
    }

    if (tagsContainer) {
      tagsContainer.innerHTML = '';
      var tags = sc.tags || [];
      if (tags.length > 0) {
        tags.forEach(function (t) {
          var span = document.createElement('span');
          span.className = 'sw-tag';
          span.textContent = t;
          tagsContainer.appendChild(span);
        });
        tagsContainer.style.display = 'flex';
      } else {
        tagsContainer.style.display = 'none';
      }
    }

    if (ctaBtn) {
      var cta = sc.cta || (sc.ctaText ? { text: sc.ctaText, url: sc.ctaUrl } : null);
      if (cta && cta.text) {
        ctaBtn.textContent = cta.text;
        ctaBtn.href = this.sanitizeCtaUrl(cta.url);
        ctaBtn.style.display = 'inline-flex';
      } else {
        ctaBtn.style.display = 'none';
      }
    }

    // Smooth opacity curve centered around local progress
    var opacity = Math.max(0, 1 - Math.pow(Math.abs(this.localSceneProgress - 0.5) * 2.2, 2));
    if (card) {
      card.style.opacity = opacity.toString();
    }
  };

  ScrollWorldEngine.prototype.updateTelemetryHud = function () {
    if (!this.options.debug || !this.telemetryHud) return;

    var activeVideosCount = 0;
    var keys = Object.keys(this.pool);
    for (var i = 0; i < keys.length; i++) {
      if (this.pool[keys[i]].isAttached) activeVideosCount++;
    }

    this.telemetryHud.innerHTML = `
      <div class="sw-telemetry-title">⚡ ORBITFLOW TELEMETRY</div>
      <div>FPS: <strong style="color:#10b981;">${this.currentFps}</strong></div>
      <div>Progress: <strong style="color:#ffffff;">${(this.currentProgress * 100).toFixed(1)}%</strong></div>
      <div>Active Scene: <strong style="color:#06b6d4;">${this.currentSceneIndex + 1}/${this.scenes.length}</strong></div>
      <div>Decoder Seeking: <strong style="color:${this.isSeekingActive ? '#f59e0b' : '#10b981'};">${this.isSeekingActive ? 'TRUE' : 'FALSE'}</strong></div>
      <div>Video Nodes (RAM): <strong style="color:#ffffff;">${activeVideosCount} / ${this.options.maxVideoPoolSize}</strong></div>
      <div>Blob Cache: <strong style="color:#ffffff;">${Object.keys(this.blobCache).length} Blobs</strong></div>
    `;
  };

  ScrollWorldEngine.prototype.preloadInitialMedia = function () {
    if (!this.scenes.length) return;
    this.getVideoItem(0);
    if (this.scenes.length > 1) {
      this.getVideoItem(1);
    }
  };

  /**
   * HTTP 206 Partial Content & In-Memory Blob Loader
   */
  ScrollWorldEngine.prototype.fetchBlob = function (rawUrl) {
    if (!rawUrl) return Promise.resolve(rawUrl);
    if (this.blobCache[rawUrl]) return Promise.resolve(this.blobCache[rawUrl]);
    if (this.fetchingBlobs[rawUrl]) return this.fetchingBlobs[rawUrl];

    var self = this;
    var fetchPromise = fetch(rawUrl, { mode: 'cors' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.blob();
      })
      .then(function (blob) {
        var objectUrl = URL.createObjectURL(blob);
        self.blobCache[rawUrl] = objectUrl;
        delete self.fetchingBlobs[rawUrl];
        return objectUrl;
      })
      .catch(function () {
        // Fallback directly to raw URL for native HTTP 206 streaming
        self.blobCache[rawUrl] = rawUrl;
        delete self.fetchingBlobs[rawUrl];
        return rawUrl;
      });

    this.fetchingBlobs[rawUrl] = fetchPromise;
    return fetchPromise;
  };

  /**
   * Aggressive Video & VRAM Eviction (ADR-005 & ADR-006):
   * When distance >= 2 from the active scene, purges DOM nodes, GPU decoder textures,
   * calls video.load(), and revokes blob Object URLs to prevent WebKit Jetsam OOM crashes.
   */
  ScrollWorldEngine.prototype.evictDistantVideos = function (activeSceneIndex) {
    var poolKeys = Object.keys(this.pool);

    // 1. Purge all scenes with distance >= 2
    for (var i = 0; i < poolKeys.length; i++) {
      var key = poolKeys[i];
      var item = this.pool[key];
      if (item) {
        var distance = Math.abs(item.sceneIndex - activeSceneIndex);
        if (distance >= 2) {
          this.destroyVideoItem(item);
          delete this.pool[key];
        }
      }
    }

    // 2. Enforce hard maximum limit of maxVideoPoolSize (2)
    var attached = [];
    var currentKeys = Object.keys(this.pool);
    for (var j = 0; j < currentKeys.length; j++) {
      var it = this.pool[currentKeys[j]];
      if (it && it.isAttached) {
        attached.push(it);
      }
    }

    if (attached.length > this.options.maxVideoPoolSize) {
      attached.sort(function (a, b) {
        return Math.abs(b.sceneIndex - activeSceneIndex) - Math.abs(a.sceneIndex - activeSceneIndex);
      });

      while (attached.length > this.options.maxVideoPoolSize) {
        var toEvict = attached.shift();
        if (toEvict && toEvict.sceneIndex !== activeSceneIndex) {
          this.destroyVideoItem(toEvict);
          delete this.pool[toEvict.sceneIndex];
        }
      }
    }
  };

  /**
   * Executes aggressive hardware decoder cleanup on a single video item
   */
  ScrollWorldEngine.prototype.destroyVideoItem = function (item) {
    try {
      if (item.videoElement.parentNode) {
        item.videoElement.parentNode.removeChild(item.videoElement);
      }
      item.isAttached = false;
      item.videoElement.classList.remove('is-visible');
      if (item.settleTimer) {
        clearTimeout(item.settleTimer);
        item.settleTimer = null;
      }

      // GPU & Decoder texture release (iOS Safari & Chrome Mobile)
      item.videoElement.pause();
      item.videoElement.removeAttribute('src');
      item.videoElement.src = '';
      item.videoElement.load();

      // Revoke Object URLs
      if (item.objectUrl && item.objectUrl.indexOf('blob:') === 0) {
        URL.revokeObjectURL(item.objectUrl);
        item.objectUrl = null;
      }
      if (item.rawUrl && this.blobCache[item.rawUrl]) {
        var cached = this.blobCache[item.rawUrl];
        if (cached && cached.indexOf('blob:') === 0) {
          URL.revokeObjectURL(cached);
        }
        delete this.blobCache[item.rawUrl];
      }

      item.isLoaded = false;
      item.isSeeking = false;
      item.pendingSeekTime = null;
    } catch (e) {}
  };

  /**
   * FastSeek with Seek Coalescing to prevent decoder stalling
   */
  ScrollWorldEngine.prototype.performSeek = function (item, targetTime) {
    var v = item.videoElement;

    if (v.seeking) {
      item.pendingSeekTime = targetTime;
      return;
    }

    item.pendingSeekTime = null;
    item.isSeeking = true;
    this.isSeekingActive = true;

    if (item.settleTimer) {
      clearTimeout(item.settleTimer);
      item.settleTimer = null;
    }

    try {
      if ('fastSeek' in v && typeof v.fastSeek === 'function') {
        v.fastSeek(targetTime);
        item.settleTimer = setTimeout(function () {
          try {
            if (!item.isSeeking && !v.seeking && Math.abs(v.currentTime - targetTime) > 0.01) {
              v.currentTime = targetTime;
            }
          } catch (e) {}
        }, 80);
      } else {
        v.currentTime = targetTime;
      }
    } catch (e) {}
  };

  /**
   * Retrieves or instantiates video element inside the sliding window
   */
  ScrollWorldEngine.prototype.getVideoItem = function (index) {
    if (index < 0 || index >= this.scenes.length) return null;
    var sc = this.scenes[index];
    if (!sc) return null;

    var rawUrl = this.resolveVideoUrl(sc);
    if (!rawUrl) return null;

    var item = this.pool[index];
    var self = this;

    if (!item) {
      var video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.autoplay = false;
      video.preload = 'metadata';
      video.crossOrigin = 'anonymous';
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.setAttribute('muted', '');
      video.setAttribute('tabindex', '-1');
      video.disablePictureInPicture = true;
      video.className = 'sw-video-element';

      item = {
        sceneIndex: index,
        videoElement: video,
        rawUrl: rawUrl,
        blobUrl: rawUrl,
        objectUrl: null,
        isAttached: false,
        isLoaded: false,
        isSeeking: false,
        pendingSeekTime: null,
        lastUsedTimestamp: performance.now(),
      };

      // Decoder state & Seek Coalescing event listeners
      video.addEventListener('seeking', function () {
        item.isSeeking = true;
        self.isSeekingActive = true;
      });

      video.addEventListener('seeked', function () {
        item.isSeeking = false;
        var keys = Object.keys(self.pool);
        self.isSeekingActive = keys.some(function (k) { return self.pool[k].isSeeking; });

        // Coalesced pending seek execution
        if (item.pendingSeekTime !== null) {
          var next = item.pendingSeekTime;
          item.pendingSeekTime = null;
          if (Math.abs(video.currentTime - next) > 0.015) {
            self.performSeek(item, next);
          }
        }

        if (item.isLoaded) {
          video.classList.add('is-visible');
        }
      });

      video.addEventListener('loadeddata', function () {
        item.isLoaded = true;
        if (!item.isSeeking) {
          video.classList.add('is-visible');
        }
      });

      video.addEventListener('canplay', function () {
        item.isLoaded = true;
        if (!item.isSeeking) {
          video.classList.add('is-visible');
        }
      });

      video.addEventListener('error', function () {
        item.isLoaded = false;
        item.isSeeking = false;
        var keys = Object.keys(self.pool);
        self.isSeekingActive = keys.some(function (k) { return self.pool[k].isSeeking; });
        video.classList.remove('is-visible');
      });

      this.pool[index] = item;
    }

    item.lastUsedTimestamp = performance.now();

    // Attach to DOM if not already attached
    if (!item.isAttached) {
      this.evictDistantVideos(index);
      this.videoLayer.appendChild(item.videoElement);
      item.isAttached = true;

      if (this.options.preferBlobStreaming) {
        var cachedUrl = this.blobCache[rawUrl];
        if (cachedUrl) {
          item.objectUrl = cachedUrl;
          if (item.videoElement.src !== cachedUrl) {
            item.videoElement.src = cachedUrl;
            item.videoElement.load();
          }
        } else {
          this.fetchBlob(rawUrl).then(function (url) {
            if (url && item.videoElement && item.isAttached) {
              item.objectUrl = url;
              if (item.videoElement.src !== url) {
                item.videoElement.src = url;
                item.videoElement.load();
              }
            }
          });
        }
      } else {
        // Direct HTTP 206 Range requests streaming
        if (item.videoElement.src !== rawUrl) {
          item.videoElement.src = rawUrl;
          item.videoElement.load();
        }
      }
    }

    return item;
  };

  /**
   * iOS Safari Priming (Zero Black Screen)
   */
  ScrollWorldEngine.prototype.setupTouchPriming = function () {
    var self = this;
    function primeHandler() {
      if (self.isPrimed) return;
      self.isPrimed = true;

      var item = self.getVideoItem(self.currentSceneIndex);
      if (item && item.videoElement) {
        var p = item.videoElement.play();
        if (p !== undefined) {
          p.then(function () {
            item.videoElement.pause();
          }).catch(function () {});
        }
      }

      window.removeEventListener('touchstart', primeHandler, true);
      window.removeEventListener('pointerdown', primeHandler, true);
      window.removeEventListener('wheel', primeHandler, true);
    }

    this.boundHandlers.prime = primeHandler;
    window.addEventListener('touchstart', primeHandler, { capture: true, passive: true });
    window.addEventListener('pointerdown', primeHandler, { capture: true, passive: true });
    window.addEventListener('wheel', primeHandler, { capture: true, passive: true });
  };

  ScrollWorldEngine.prototype.setupInteractions = function () {
    var self = this;

    // 1. Full-Page Sticky Track Mode
    if (this.options.useStickyTrack) {
      var trackHeightVh = Math.max(200, this.scenes.length * 120);
      var track = document.createElement('div');
      track.className = 'scrollworld-sticky-track';
      track.style.height = trackHeightVh + 'vh';
      track.style.position = 'relative';
      this.stickyTrack = track;

      if (this.container.parentNode) {
        this.container.parentNode.insertBefore(track, this.container);
        track.appendChild(this.container);
      }

      var styleTarget = this.container.host || this.container;
      styleTarget.style.position = 'sticky';
      styleTarget.style.top = '0px';
      styleTarget.style.height = '100vh';

      var onScroll = function () {
        var rect = track.getBoundingClientRect();
        var trackTop = -rect.top;
        var maxScroll = rect.height - window.innerHeight;
        if (maxScroll <= 0) return;
        self.targetProgress = clamp(trackTop / maxScroll, 0, 1);
        self.ensureLoop();
      };

      this.boundHandlers.scroll = onScroll;
      window.addEventListener('scroll', onScroll, { passive: true });
      return;
    }

    // 2. Container Wheel Interaction
    var onWheel = function (e) {
      if (self.options.preventWheel) {
        e.preventDefault();
      }
      var delta = e.deltaY * 0.00085;
      self.scrollBy(delta);
    };
    this.boundHandlers.wheel = onWheel;
    this.container.addEventListener('wheel', onWheel, { passive: !self.options.preventWheel });

    // 3. Pointer Drag Interaction (SEC-020 Multi-touch Isolation & PointerCapture)
    self.activePointerId = null;

    var onPointerDown = function (e) {
      if (self.activePointerId !== null) return;
      self.activePointerId = e.pointerId;
      if (e.target && typeof e.target.setPointerCapture === 'function') {
        try { e.target.setPointerCapture(e.pointerId); } catch (err) {}
      }
      self.isDragging = true;
      self.dragStartY = e.clientY;
      if (!self.isPrimed && self.boundHandlers.prime) {
        self.boundHandlers.prime();
      }
    };

    var onPointerMove = function (e) {
      if (!self.isDragging || (e.pointerId !== undefined && e.pointerId !== self.activePointerId)) return;
      var deltaY = e.clientY - self.dragStartY;
      self.dragStartY = e.clientY;
      self.scrollBy(-deltaY * 0.0022);
    };

    var onPointerUp = function (e) {
      if (e && e.pointerId !== undefined && self.activePointerId !== null && e.pointerId !== self.activePointerId) return;
      if (e && e.target && typeof e.target.releasePointerCapture === 'function' && self.activePointerId !== null) {
        try { e.target.releasePointerCapture(self.activePointerId); } catch (err) {}
      }
      self.activePointerId = null;
      self.isDragging = false;
    };

    this.boundHandlers.pDown = onPointerDown;
    this.boundHandlers.pMove = onPointerMove;
    this.boundHandlers.pUp = onPointerUp;

    this.container.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
  };

  ScrollWorldEngine.prototype.ensureLoop = function () {
    if (this.isDestroyed || this.rafId !== null) return;
    this.startLoop();
  };

  ScrollWorldEngine.prototype.scrollBy = function (delta) {
    this.targetProgress = clamp(this.targetProgress + delta, 0, 1);
    this.ensureLoop();
  };

  ScrollWorldEngine.prototype.scrollTo = function (progress) {
    this.targetProgress = clamp(progress, 0, 1);
    this.ensureLoop();
  };

  ScrollWorldEngine.prototype.next = function () {
    if (!this.scenes.length) return;
    var step = 1 / Math.max(1, this.scenes.length - 1);
    this.scrollTo(this.targetProgress + step);
  };

  ScrollWorldEngine.prototype.prev = function () {
    if (!this.scenes.length) return;
    var step = 1 / Math.max(1, this.scenes.length - 1);
    this.scrollTo(this.targetProgress - step);
  };

  ScrollWorldEngine.prototype.startLoop = function () {
    var self = this;

    function renderLoop(now) {
      if (self.isDestroyed) {
        self.rafId = null;
        return;
      }

      // Calculate FPS
      self.frameCount++;
      if (now - self.lastFpsUpdate >= 1000) {
        self.currentFps = Math.round((self.frameCount * 1000) / (now - self.lastFpsUpdate));
        self.frameCount = 0;
        self.lastFpsUpdate = now;
        if (typeof self.options.onFpsUpdate === 'function') {
          self.options.onFpsUpdate(self.currentFps);
        }
      }

      // Smooth Lerp Damping & Stationary Idle Throttling
      var diff = self.targetProgress - self.currentProgress;
      if (Math.abs(diff) > 0.00004 || !self._initialFrameRendered) {
        if (Math.abs(diff) > 0.00004) {
          self.currentProgress = lerp(self.currentProgress, self.targetProgress, self.options.dampingFactor);
        } else {
          self.currentProgress = self.targetProgress;
        }
        self._initialFrameRendered = true;
        self.updateFrame(self.currentProgress);
        self.rafId = requestAnimationFrame(renderLoop);
      } else {
        self.currentProgress = self.targetProgress;
        self.updateFrame(self.currentProgress);
        self.rafId = null;
      }
    }

    this.rafId = requestAnimationFrame(renderLoop);
  };

  /**
   * Main Frame Render & Seek Coalescing & Boundary Frame Locking
   */
  ScrollWorldEngine.prototype.updateFrame = function (progress) {
    if (!this.scenes.length) return;

    var total = this.scenes.length;
    var sceneIdx = 0;
    var rawLocal = 0;

    if (total <= 1) {
      sceneIdx = 0;
      rawLocal = progress;
    } else if (progress >= 1) {
      sceneIdx = total - 1;
      rawLocal = 1.0;
    } else {
      var scaled = progress * (total - 1);
      sceneIdx = Math.min(Math.floor(scaled), total - 1);
      rawLocal = scaled - sceneIdx;
    }

    var prevSceneIndex = this.currentSceneIndex;
    this.currentSceneIndex = sceneIdx;
    var activeScene = this.scenes[this.currentSceneIndex];
    var linger = activeScene.lingerFactor !== undefined && activeScene.lingerFactor !== null
      ? activeScene.lingerFactor
      : this.options.lingerFactor;
    this.localSceneProgress = applyLingerEase(rawLocal, linger);

    // 1. Video Scrubbing with Seek Coalescing
    var videoItem = this.getVideoItem(this.currentSceneIndex);
    if (videoItem && videoItem.videoElement) {
      var v = videoItem.videoElement;
      var duration = v.duration || activeScene.duration || 4.0;
      var targetTime = clamp(this.localSceneProgress * duration, 0, duration);

      if (Math.abs(v.currentTime - targetTime) > 0.015) {
        this.performSeek(videoItem, targetTime);
      }
    }

    // 2. Pre-warm ONLY single adjacent scene inside sliding window (Strict limit: max 2 nodes)
    var isMovingForward = this.targetProgress >= this.currentProgress || this.localSceneProgress >= 0.5;
    if (isMovingForward && this.currentSceneIndex + 1 < total) {
      this.getVideoItem(this.currentSceneIndex + 1);
    } else if (!isMovingForward && this.currentSceneIndex - 1 >= 0) {
      this.getVideoItem(this.currentSceneIndex - 1);
    }

    // 3. Boundary Frame Locking: Crossfade Posters
    var imgs = this.posterElements || this.posterLayer.querySelectorAll('.sw-poster-img');
    for (var i = 0; i < imgs.length; i++) {
      if (i === this.currentSceneIndex) {
        // Update boundary frame if first or last frame poster is available
        if (this.localSceneProgress <= 0.02 && activeScene.firstFramePosterUrl) {
          var firstFrameUrl = this.resolveUrl(activeScene.firstFramePosterUrl);
          if (imgs[i].src !== firstFrameUrl) imgs[i].src = firstFrameUrl;
        } else if (this.localSceneProgress >= 0.98 && activeScene.lastFramePosterUrl) {
          var lastFrameUrl = this.resolveUrl(activeScene.lastFramePosterUrl);
          if (imgs[i].src !== lastFrameUrl) imgs[i].src = lastFrameUrl;
        }
        imgs[i].classList.add('active');
      } else {
        imgs[i].classList.remove('active');
      }
    }

    // 4. Progress bar fill
    if (this.progressFill) {
      this.progressFill.style.width = (progress * 100).toFixed(2) + '%';
    }

    // 5. Update UI Overlays & Telemetry
    this.updateOverlayContent();
    this.updateTelemetryHud();

    // 6. External Callbacks
    if (typeof this.options.onProgress === 'function') {
      this.options.onProgress(progress, this.currentSceneIndex, this.localSceneProgress);
    }
    if (prevSceneIndex !== this.currentSceneIndex && typeof this.options.onSceneChange === 'function') {
      this.options.onSceneChange(this.currentSceneIndex, activeScene);
    }
  };

  ScrollWorldEngine.prototype.getState = function () {
    var activeItem = this.pool[this.currentSceneIndex];
    var attachedCount = 0;
    var keys = Object.keys(this.pool);
    for (var i = 0; i < keys.length; i++) {
      if (this.pool[keys[i]].isAttached) attachedCount++;
    }

    return {
      currentProgress: this.currentProgress,
      targetProgress: this.targetProgress,
      currentSceneIndex: this.currentSceneIndex,
      localSceneProgress: this.localSceneProgress,
      fps: this.currentFps,
      isSeeking: activeItem ? activeItem.isSeeking : this.isSeekingActive,
      isPrimed: this.isPrimed,
      activeVideoCount: attachedCount,
      activeVideosInPool: attachedCount,
    };
  };

  ScrollWorldEngine.prototype.prime = function () {
    if (this.boundHandlers.prime) {
      this.boundHandlers.prime();
    }
  };

  /**
   * Complete Destruction and Memory Release
   */
  ScrollWorldEngine.prototype.destroy = function () {
    this.isDestroyed = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    // Detach all listeners
    if (this.boundHandlers.wheel) {
      this.container.removeEventListener('wheel', this.boundHandlers.wheel);
    }
    if (this.boundHandlers.pDown) {
      this.container.removeEventListener('pointerdown', this.boundHandlers.pDown);
    }
    if (this.boundHandlers.pMove) {
      window.removeEventListener('pointermove', this.boundHandlers.pMove);
    }
    if (this.boundHandlers.pUp) {
      window.removeEventListener('pointerup', this.boundHandlers.pUp);
      window.removeEventListener('pointercancel', this.boundHandlers.pUp);
    }
    if (this.boundHandlers.scroll) {
      window.removeEventListener('scroll', this.boundHandlers.scroll);
    }
    if (this.boundHandlers.prime) {
      window.removeEventListener('touchstart', this.boundHandlers.prime, true);
      window.removeEventListener('pointerdown', this.boundHandlers.prime, true);
      window.removeEventListener('wheel', this.boundHandlers.prime, true);
    }

    // Teardown all video elements in pool
    var poolKeys = Object.keys(this.pool);
    for (var i = 0; i < poolKeys.length; i++) {
      var item = this.pool[poolKeys[i]];
      if (item) {
        this.destroyVideoItem(item);
      }
    }
    this.pool = {};

    // Revoke all Blob Object URLs
    var self = this;
    Object.keys(this.blobCache).forEach(function (k) {
      var url = self.blobCache[k];
      if (url && url.indexOf('blob:') === 0) {
        try {
          URL.revokeObjectURL(url);
        } catch (e) {}
      }
    });
    this.blobCache = {};
    this.fetchingBlobs = {};

    // Clean DOM
    if (this.stickyTrack && this.stickyTrack.parentNode) {
      if (this.container && this.container.parentNode === this.stickyTrack) {
        this.stickyTrack.parentNode.insertBefore(this.container, this.stickyTrack);
      }
      this.stickyTrack.parentNode.removeChild(this.stickyTrack);
      this.stickyTrack = null;
    }
    if (this.root && this.root.parentNode) {
      this.root.parentNode.removeChild(this.root);
    }
  };

  // --- Export Global Namespace for Vanilla JS ---
  var OrbitFlowNamespace = {
    version: '2.1.0',
    ScrollWorldEngine: ScrollWorldEngine,
    OrbitFlowEngine: ScrollWorldEngine,
    mount: function (selectorOrElement, options) {
      return new ScrollWorldEngine(selectorOrElement, options);
    }
  };
  window.ScrollWorld = OrbitFlowNamespace;
  window.OrbitFlow = OrbitFlowNamespace;

  // --- Custom Web Components: <orbit-flow> & <scroll-world> with Shadow DOM (ADR-006) ---
  if (typeof customElements !== 'undefined' && !customElements.get('scroll-world')) {
    class ScrollWorldElement extends HTMLElement {
      constructor() {
        super();
        this._shadow = this.attachShadow({ mode: 'open' });
        this._engine = null;
        this._scenes = null;
      }

      static get observedAttributes() {
        return [
          'mode',
          'damping',
          'linger',
          'debug',
          'show-overlay',
          'show-progress',
          'src',
          'project-id',
          'api-host',
          'prefer-blob',
          'use-sticky',
          'video-desktop',
          'video-mobile',
          'poster',
          'world-id',
        ];
      }

      get scenes() {
        return this._scenes;
      }

      set scenes(val) {
        this._scenes = Array.isArray(val) ? val : [];
        if (this.isConnected) {
          this._initEngine();
        }
      }

      connectedCallback() {
        // Inject Shadow DOM styles
        var styleTag = document.createElement('style');
        styleTag.textContent = SHADOW_STYLES;
        this._shadow.appendChild(styleTag);

        // 1. Check for inline JSON script tag
        var scriptTag = this.querySelector('script[type="application/json"]');
        if (scriptTag) {
          try {
            this._scenes = JSON.parse(scriptTag.textContent || '[]');
          } catch (e) {
            console.error('[<scroll-world>] Failed to parse inline JSON scenes:', e);
          }
        }

        // 2. Check for direct video attributes (video-desktop, video-mobile, or src ending in video extension)
        var srcAttr = this.getAttribute('src');
        var isDirectVideo = srcAttr && /\.(mp4|webm|mov|m4v|m3u8)(\?.*)?$/i.test(srcAttr);
        var videoDesktop = this.getAttribute('video-desktop') || (isDirectVideo ? srcAttr : null);
        var videoMobile = this.getAttribute('video-mobile');
        var posterAttr = this.getAttribute('poster') || this.getAttribute('still-poster');

        if (!this._scenes && (videoDesktop || videoMobile)) {
          this._scenes = [{
            id: this.getAttribute('project-id') || this.getAttribute('world-id') || 'scene-1',
            title: this.getAttribute('title') || 'Galaxy S26 Ultra',
            description: this.getAttribute('description') || 'Experiência 60 FPS por OrbitFlow Studio',
            videoDesktopUrl: videoDesktop || '',
            videoMobileUrl: videoMobile || videoDesktop || '',
            stillPosterUrl: posterAttr || '',
            firstFramePosterUrl: posterAttr || '',
            lastFramePosterUrl: this.getAttribute('last-frame-poster') || posterAttr || '',
            duration: parseFloat(this.getAttribute('duration') || '4.0')
          }];
          this._initEngine();
          return;
        }

        // 3. Check for remote JSON manifest src or project-id attributes (with api-host support)
        var projIdAttr = this.getAttribute('project-id');
        var apiHost = this.getAttribute('api-host') || '';

        if (!this._scenes && (srcAttr || projIdAttr)) {
          this._fetchRemoteProject(srcAttr, projIdAttr, apiHost);
          return;
        }

        this._initEngine();
      }

      _fetchRemoteProject(srcAttr, projIdAttr, apiHost) {
        var url = '';
        if (srcAttr) {
          if (/^https?:\/\//i.test(srcAttr)) {
            url = srcAttr;
          } else if (apiHost) {
            url = apiHost.replace(/\/+$/, '') + '/' + srcAttr.replace(/^\/+/, '');
          } else {
            url = srcAttr;
          }
        } else if (projIdAttr) {
          var base = apiHost ? apiHost.replace(/\/+$/, '') : '';
          url = (base ? base : '') + '/api/projects/' + encodeURIComponent(projIdAttr);
        }

        var self = this;

        var loadingDiv = document.createElement('div');
        loadingDiv.className = 'sw-root';
        loadingDiv.innerHTML = '<div class="sw-loading-spinner"><span>●</span> Loading OrbitFlow Experience...</div>';
        this._shadow.appendChild(loadingDiv);

        return fetch(url, { mode: 'cors' })
          .then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
          })
          .then(function (json) {
            if (loadingDiv.parentNode) loadingDiv.parentNode.removeChild(loadingDiv);
            if (!self.isConnected) return;
            var data = json.data || json;
            self._scenes = ScrollWorldEngine.prototype.normalizeScenes(data.scenes || []);
            self._initEngine();
          })
          .catch(function (err) {
            if (loadingDiv.parentNode) loadingDiv.parentNode.removeChild(loadingDiv);
            if (!self.isConnected) return;
            console.error('[<scroll-world>] Failed to load remote scenes from ' + url + ':', err);
          });
      }

      _initEngine() {
        if (!this.isConnected) return;
        if (this._engine) {
          this._engine.destroy();
          this._engine = null;
        }

        var damping = parseFloat(this.getAttribute('damping') || '0.18');
        var linger = parseFloat(this.getAttribute('linger') || '0.35');
        var mode = this.getAttribute('mode') || 'desktop';
        var apiHost = this.getAttribute('api-host') || '';
        var preferBlob = this.hasAttribute('prefer-blob') && this.getAttribute('prefer-blob') !== 'false';
        var useSticky = this.hasAttribute('use-sticky') && this.getAttribute('use-sticky') !== 'false';
        var showOverlay = this.getAttribute('show-overlay') !== 'false';
        var showProgress = this.getAttribute('show-progress') !== 'false';
        var debug = this.hasAttribute('debug') && this.getAttribute('debug') !== 'false';

        this._engine = new ScrollWorldEngine(this._shadow, {
          scenes: this._scenes || [],
          dampingFactor: isNaN(damping) ? 0.18 : damping,
          lingerFactor: isNaN(linger) ? 0.35 : linger,
          mode: mode,
          apiHost: apiHost,
          preferBlobStreaming: preferBlob,
          useStickyTrack: useSticky,
          showOverlay: showOverlay,
          showProgress: showProgress,
          debug: debug,
        });
      }

      disconnectedCallback() {
        if (this._engine) {
          this._engine.destroy();
          this._engine = null;
        }
      }

      attributeChangedCallback(name, oldValue, newValue) {
        if (oldValue === newValue || !this._engine) return;

        if (name === 'mode') {
          this._engine.options.mode = newValue;
          if (this._engine.root) {
            if (newValue === 'mobile') this._engine.root.classList.add('is-mobile-frame');
            else this._engine.root.classList.remove('is-mobile-frame');
          }
        } else if (name === 'api-host') {
          this._engine.options.apiHost = newValue || '';
        } else if (name === 'damping') {
          this._engine.options.dampingFactor = parseFloat(newValue) || 0.18;
        } else if (name === 'linger') {
          this._engine.options.lingerFactor = parseFloat(newValue) || 0.35;
        } else if (name === 'debug') {
          this._engine.options.debug = newValue !== 'false';
          if (this._engine.telemetryHud) {
            this._engine.telemetryHud.style.display = this._engine.options.debug ? 'block' : 'none';
          }
        }
      }

      // Public Web Component API
      scrollTo(progress) {
        if (this._engine) this._engine.scrollTo(progress);
      }

      scrollBy(delta) {
        if (this._engine) this._engine.scrollBy(delta);
      }

      next() {
        if (this._engine) this._engine.next();
      }

      prev() {
        if (this._engine) this._engine.prev();
      }

      prime() {
        if (this._engine) this._engine.prime();
      }

      getState() {
        return this._engine ? this._engine.getState() : null;
      }
    }

    customElements.define('scroll-world', ScrollWorldElement);
    if (!customElements.get('orbit-flow')) {
      class OrbitFlowElement extends ScrollWorldElement {}
      customElements.define('orbit-flow', OrbitFlowElement);
    }
  }

})(typeof window !== 'undefined' ? window : this, typeof document !== 'undefined' ? document : {});