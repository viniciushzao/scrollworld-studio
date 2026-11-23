import type { LandingTranslations } from "../i18n/types-landing";
import { enLanding } from "../i18n/locales/en/landing";

export interface S26AssetUrls {
  engineScriptUrl: string;
  desktopVideoUrl: string;
  mobileVideoUrl: string;
  posterUrl: string;
}

export interface S26DownloadAsset {
  id: string;
  label: string;
  filename: string;
  href: string;
  meta: string;
}

export interface S26CodeSnippets {
  webComponent: string;
  reactNext: string;
  shopifyWebflow: string;
  standaloneHtml: string;
  apiIntegration: string;
}

export type S26CodeSnippetLabels = LandingTranslations["s26Showcase"]["codeSnippets"];
export type S26DownloadAssetLabels = LandingTranslations["s26Showcase"]["downloads"]["assets"];

const DEFAULT_SNIPPET_LABELS: S26CodeSnippetLabels = enLanding.s26Showcase.codeSnippets;
export const DEFAULT_PUBLIC_ORIGIN = "https://scrollworld.studio";
export const STARTER_KIT_ZIP_HREF = "/downloads/scrollworld-galaxy-s26-starter-kit.zip";
export const STARTER_KIT_ZIP_FILENAME = "scrollworld-galaxy-s26-starter-kit.zip";

const ASSET_FILES = [
  { key: "desktopMp4", id: "desktop-mp4", filename: "samsung_s26_desktop_gop8.mp4", href: "/generated/samsung_s26_desktop_gop8.mp4" },
  { key: "mobileMp4", id: "mobile-mp4", filename: "samsung_s26_mobile_gop4.mp4", href: "/generated/samsung_s26_mobile_gop4.mp4" },
  { key: "posterPng", id: "poster-png", filename: "samsung_s26_scene1_start.png", href: "/generated/samsung_s26_scene1_start.png" },
  { key: "engineJs", id: "engine-js", filename: "scroll-world.js", href: "/embed/scroll-world.js" },
] as const;

export function getS26MediaAssets(
  assetLabels: S26DownloadAssetLabels = enLanding.s26Showcase.downloads.assets
): S26DownloadAsset[] {
  return ASSET_FILES.map((item) => ({
    id: item.id,
    label: assetLabels[item.key].label,
    filename: item.filename,
    href: item.href,
    meta: assetLabels[item.key].meta,
  }));
}

export const S26_MEDIA_ASSETS: S26DownloadAsset[] = getS26MediaAssets();

export function resolveUrlsForOrigin(origin: string): S26AssetUrls {
  const cleanOrigin = (origin || DEFAULT_PUBLIC_ORIGIN).replace(/\/+$/, "");
  return {
    engineScriptUrl: `${cleanOrigin}/embed/scroll-world.js`,
    desktopVideoUrl: `${cleanOrigin}/generated/samsung_s26_desktop_gop8.mp4`,
    mobileVideoUrl: `${cleanOrigin}/generated/samsung_s26_mobile_gop4.mp4`,
    posterUrl: `${cleanOrigin}/generated/samsung_s26_scene1_start.png`,
  };
}

export function buildWebComponentSnippet(
  urls: S26AssetUrls,
  labels: S26CodeSnippetLabels = DEFAULT_SNIPPET_LABELS
): string {
  const scenesJson = JSON.stringify(
    [
      {
        id: "scene-1",
        title: "Galaxy S26 Ultra",
        subtitle: labels.sceneSubtitle,
        description: labels.sceneDesc,
        videoDesktopUrl: urls.desktopVideoUrl,
        videoMobileUrl: urls.mobileVideoUrl,
        stillPosterUrl: urls.posterUrl,
        firstFramePosterUrl: urls.posterUrl,
        duration: 4.04,
      },
    ],
    null,
    2
  );
  return `<!-- ${labels.webComponentComment1} -->
<script src="${urls.engineScriptUrl}"></script>

<!-- ${labels.webComponentComment2} -->
<scroll-world
  world-id="galaxy-s26-ultra"
  mode="auto"
  damping="0.18"
  linger="0.35"
  prefer-blob="true"
  show-progress="true"
  show-overlay="true"
  video-desktop="${urls.desktopVideoUrl}"
  video-mobile="${urls.mobileVideoUrl}"
  poster="${urls.posterUrl}"
  style="width: 100%; height: 100vh; display: block;"
>
  <script type="application/json">
${scenesJson}
  </script>
</scroll-world>`;
}

function renderReactStageMarkup(loadedVar: string, heading: string, status: string): string {
  return `  return (
    <section ref={sectionRef} className="relative h-[380vh] bg-black text-white">
      <div className="sticky top-0 h-[100dvh] w-full overflow-hidden flex items-center justify-center">
        <img src={POSTER_SRC} alt="" aria-hidden="true" className={\`absolute inset-0 w-full h-full object-cover object-center pointer-events-none transition-opacity duration-300 \${${loadedVar} ? "opacity-0" : "opacity-100"}\`} />
        <video ref={videoRef} poster={POSTER_SRC} muted playsInline preload="auto" crossOrigin="anonymous" className={\`relative z-[1] w-full h-full object-cover object-center pointer-events-none transition-opacity duration-300 \${${loadedVar} ? "opacity-100" : "opacity-0"}\`} />
        <div className="relative z-20 text-center px-6 pointer-events-none">
          <h1 className="text-4xl md:text-6xl font-extrabold">${heading}</h1>
          <p className="mt-3 text-xs font-mono text-zinc-300">${status}</p>
        </div>
      </div>
    </section>
  );`;
}

export function buildReactNextComponent(
  urls: Pick<S26AssetUrls, "desktopVideoUrl" | "mobileVideoUrl" | "posterUrl">,
  mode: "standalone" | "starter-kit" = "standalone",
  labels: S26CodeSnippetLabels = DEFAULT_SNIPPET_LABELS
): string {
  const mediaConsts = `const VIDEO_DESKTOP_SRC = "${urls.desktopVideoUrl}";
const VIDEO_MOBILE_SRC = "${urls.mobileVideoUrl}";
const POSTER_SRC = "${urls.posterUrl}";`;

  if (mode === "starter-kit") {
    const jsx = renderReactStageMarkup(
      "isVideoLoaded",
      `${labels.sceneProgressLabel} {activeChapterIndex + 1}`,
      `{isVideoLoaded ? "${labels.scrollPrompt}" : \`${labels.loadingStream} (\${Math.round(loadProgress)}%)...\`}`
    );
    return `"use client";

import React from "react";
// ${labels.reactStarterComment}
import { useScrollScrubVideo } from "@/lib/engine/use-scroll-scrub-video";

${mediaConsts}

export function GalaxyS26ScrollShowcase() {
  const { sectionRef, videoRef, activeChapterIndex, isVideoLoaded, loadProgress } = useScrollScrubVideo({
    desktopSrc: VIDEO_DESKTOP_SRC,
    mobileSrc: VIDEO_MOBILE_SRC,
    isPrimary: true,
    smoothTime: 0.22,
    getChapterIndex: (p) => (p < 0.25 ? 0 : p < 0.6 ? 1 : 2),
  });

${jsx}
}`;
  }

  const standaloneJsx = renderReactStageMarkup("isLoaded", "Galaxy S26 Ultra", labels.scrollPrompt);
  return `"use client";

// ${labels.reactInlineComment}
import React, { useEffect, useRef, useState } from "react";

${mediaConsts}

export function GalaxyS26ScrollShowcase() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const video = videoRef.current, section = sectionRef.current;
    if (!video || !section) return;
    const targetUrl = window.innerWidth < 768 ? VIDEO_MOBILE_SRC : VIDEO_DESKTOP_SRC;
    let objectUrl: string | null = null, cancelled = false, target = 0, current = 0, velocity = 0, rafId = 0;
    video.muted = true; video.playsInline = true;
    fetch(targetUrl, { mode: "cors", cache: "force-cache" })
      .then((res) => res.blob())
      .then((blob) => { if (!cancelled) { objectUrl = URL.createObjectURL(blob); video.src = objectUrl; video.load(); } })
      .catch(() => { if (!cancelled) video.src = targetUrl; });
    const onLoadedData = () => { if (!cancelled && video.readyState >= 2) setIsLoaded(true); };
    const onScroll = () => {
      const max = section.offsetHeight - window.innerHeight;
      if (max > 0) target = Math.max(0, Math.min(1, -section.getBoundingClientRect().top / max));
    };
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.045, (now - last) / 1000); last = now;
      const omega = 2 / 0.22, x = omega * dt, exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
      const change = current - target, temp = (velocity + omega * change) * dt;
      velocity = (velocity - omega * temp) * exp; current = target + (change + temp) * exp;
      if (video.readyState >= 2 && video.duration && Math.abs(video.currentTime - current * video.duration) > 0.004) {
        video.currentTime = current * video.duration;
      }
      rafId = requestAnimationFrame(tick);
    };
    video.addEventListener("loadeddata", onLoadedData);
    window.addEventListener("scroll", onScroll, { passive: true });
    rafId = requestAnimationFrame(tick);
    return () => {
      cancelled = true; cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll); video.removeEventListener("loadeddata", onLoadedData);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, []);

${standaloneJsx}
}`;
}

export function buildShopifyWebflowSnippet(
  urls: S26AssetUrls,
  labels: S26CodeSnippetLabels = DEFAULT_SNIPPET_LABELS
): string {
  return `<!-- SHOPIFY LIQUID / WEBFLOW EMBED (Scroll-Driven + RAM Blob Preload) -->
<div id="sw-s26-track" style="position:relative;height:380vh;background:#000;color:#fff;">
  <div style="position:sticky;top:0;width:100%;height:100dvh;overflow:hidden;display:flex;align-items:center;justify-content:center;">
    <img id="sw-s26-poster" src="${urls.posterUrl}" alt="" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;transition:opacity .3s;" />
    <video id="sw-s26-video" poster="${urls.posterUrl}" muted playsinline preload="auto" crossorigin="anonymous" style="position:relative;z-index:1;width:100%;height:100%;object-fit:cover;pointer-events:none;opacity:0;transition:opacity .3s;"></video>
    <div style="position:relative;z-index:20;text-align:center;pointer-events:none;font-family:-apple-system,sans-serif;padding:24px;">
      <h2 style="font-size:clamp(28px,5vw,56px);font-weight:800;margin:0;">Galaxy S26 Ultra.</h2>
      <p id="sw-s26-status" style="margin-top:12px;font-family:monospace;font-size:12px;color:#d4d4d8;">${labels.preparing60fps}</p>
    </div>
  </div>
</div>
<script>
(function () {
  var track = document.getElementById("sw-s26-track"), video = document.getElementById("sw-s26-video"), poster = document.getElementById("sw-s26-poster"), status = document.getElementById("sw-s26-status");
  if (!track || !video) return;
  var src = window.innerWidth < 768 ? "${urls.mobileVideoUrl}" : "${urls.desktopVideoUrl}";
  video.muted = true; video.playsInline = true;
  fetch(src, { mode: "cors", cache: "force-cache" }).then(function (r) { return r.blob(); }).then(function (b) { video.src = URL.createObjectURL(b); video.load(); }).catch(function () { video.src = src; });
  video.addEventListener("loadeddata", function () {
    if (video.readyState < 2) return;
    video.style.opacity = "1"; if (poster) poster.style.opacity = "0"; if (status) status.textContent = "${labels.scrollPrompt}";
  });
  var target = 0, current = 0, vel = 0, last = performance.now();
  window.addEventListener("scroll", function () { var max = track.offsetHeight - window.innerHeight; if (max > 0) target = Math.max(0, Math.min(1, -track.getBoundingClientRect().top / max)); }, { passive: true });
  function loop(now) {
    var dt = Math.min(0.045, (now - last) / 1000); last = now;
    var w = 2 / 0.22, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), ch = current - target, tmp = (vel + w * ch) * dt;
    vel = (vel - w * tmp) * e; current = target + (ch + tmp) * e;
    if (video.readyState >= 2 && video.duration && !video.seeking) { var t = current * video.duration; if (Math.abs(video.currentTime - t) > 0.004) video.currentTime = t; }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
</script>`;
}

export function buildStandaloneHtmlDocument(
  urls: Pick<S26AssetUrls, "desktopVideoUrl" | "mobileVideoUrl" | "posterUrl">,
  labels: S26CodeSnippetLabels = DEFAULT_SNIPPET_LABELS,
  lang = "en"
): string {
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Galaxy S26 Ultra - 60 FPS OrbitFlow Studio</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { background: #000; color: #fff; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .stage { position: relative; height: 380vh; }
    .viewport { position: sticky; top: 0; height: 100dvh; width: 100%; overflow: hidden; display: flex; align-items: center; justify-content: center; }
    .poster, video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; transition: opacity .3s ease; }
    .poster { z-index: 0; } video { z-index: 1; opacity: 0; }
    .vignette { position: absolute; inset: 0; z-index: 10; pointer-events: none; background: linear-gradient(to top, #000 0%, transparent 45%, rgba(0,0,0,.6) 100%); }
    .hud { position: relative; z-index: 20; text-align: center; padding: 24px; pointer-events: none; max-width: 720px; }
    .hud h1 { font-size: clamp(2rem, 5vw, 4.25rem); font-weight: 800; line-height: 1.08; }
    .hud p { margin-top: 14px; font-family: monospace; font-size: 13px; color: #d4d4d8; }
  </style>
</head>
<body>
  <section class="stage" id="stage">
    <div class="viewport">
      <img id="poster" class="poster" src="${urls.posterUrl}" alt="" aria-hidden="true" />
      <video id="video" poster="${urls.posterUrl}" muted playsinline preload="auto" crossorigin="anonymous"></video>
      <div class="vignette"></div>
      <div class="hud">
        <h1>Galaxy S26 Ultra.</h1>
        <p id="status">${labels.loadingStream} (0%)...</p>
      </div>
    </div>
  </section>
  <script>
    (function () {
      const stage = document.getElementById("stage"), video = document.getElementById("video"), poster = document.getElementById("poster"), status = document.getElementById("status");
      const videoUrl = window.innerWidth < 768 ? "${urls.mobileVideoUrl}" : "${urls.desktopVideoUrl}";
      video.muted = true; video.playsInline = true;
      fetch(videoUrl, { mode: "cors", cache: "force-cache" }).then((r) => r.blob()).then((blob) => { video.src = URL.createObjectURL(blob); video.load(); }).catch(() => { video.src = videoUrl; });
      video.addEventListener("loadeddata", () => { if (video.readyState < 2) return; video.style.opacity = "1"; poster.style.opacity = "0"; status.textContent = "${labels.scrollPrompt}"; });
      let target = 0, current = 0, velocity = 0, last = performance.now();
      window.addEventListener("scroll", () => { const max = stage.offsetHeight - window.innerHeight; if (max > 0) target = Math.max(0, Math.min(1, -stage.getBoundingClientRect().top / max)); }, { passive: true });
      function tick(now) {
        const dt = Math.max(0.001, Math.min(0.045, (now - last) / 1000)); last = now;
        const omega = 2 / 0.22, x = omega * dt, exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), change = current - target, temp = (velocity + omega * change) * dt;
        velocity = (velocity - omega * temp) * exp; current = target + (change + temp) * exp;
        if (video.readyState >= 2 && video.duration && !video.seeking) {
          const nextTime = Math.max(0, Math.min(video.duration - 0.001, current * video.duration));
          if (Math.abs(video.currentTime - nextTime) > 0.004) video.currentTime = nextTime;
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    })();
  </script>
</body>
</html>`;
}

export function buildS26CodeSnippets(
  origin: string,
  labels: S26CodeSnippetLabels = DEFAULT_SNIPPET_LABELS,
  lang = "en"
): S26CodeSnippets {
  const urls = resolveUrlsForOrigin(origin);
  const cleanOrigin = (origin || DEFAULT_PUBLIC_ORIGIN).replace(/\/+$/, "");
  return {
    webComponent: buildWebComponentSnippet(urls, labels),
    reactNext: buildReactNextComponent(urls, "standalone", labels),
    shopifyWebflow: buildShopifyWebflowSnippet(urls, labels),
    standaloneHtml: buildStandaloneHtmlDocument(urls, labels, lang),
    apiIntegration: `// ${labels.apiComment}
const res = await fetch("${cleanOrigin}/api/projects", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    title: "Galaxy S26 Ultra Showcase",
    prompt: "${labels.apiPrompt}",
    aspectRatio: "16:9",
  }),
});`,
  };
}
