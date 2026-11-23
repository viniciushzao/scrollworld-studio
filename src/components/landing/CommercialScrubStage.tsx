"use client";

import React from "react";
import Link from "next/link";
import { Code2, Zap, Rocket, FileArchive } from "lucide-react";
import { Button } from "@/components/ui/button";
import { interpolateTranslation, useTranslation } from "@/lib/i18n/context";
import { useScrollScrubVideo } from "@/lib/engine/use-scroll-scrub-video";
import { ScrubMediaLayers } from "./ScrubMediaLayers";
import { STARTER_KIT_ZIP_FILENAME, STARTER_KIT_ZIP_HREF } from "@/lib/showcase/s26-code-snippets";
import { getCommercialScenes } from "./commercial-data";

const VIDEO_DESKTOP_SRC = "/generated/commercial/videos/commercial_full_desktop_gop8.mp4?v=hd60-v3";
const VIDEO_MOBILE_SRC = "/generated/commercial/videos/commercial_full_mobile_gop4.mp4?v=hd60-v3";
const VIDEO_HD_DESKTOP_SRC = "/generated/commercial/videos/commercial_full_desktop_hd.mp4?v=hd60-v3";
const VIDEO_HD_MOBILE_SRC = "/generated/commercial/videos/commercial_full_mobile_hd.mp4?v=hd60-v3";
const POSTER_SRC = "/generated/commercial/stills/commercial_poster_frame0.jpg";

function getCommercialSceneIndex(progress: number): number {
  if (progress >= 0.75) return 3;
  if (progress >= 0.5) return 2;
  if (progress >= 0.25) return 1;
  return 0;
}

export function CommercialScrubStage() {
  const { dict } = useTranslation();
  const cs = dict.commercialStage;
  const scenes = getCommercialScenes(cs);

  const {
    sectionRef: containerRef,
    videoRef,
    hdVideoRef,
    activeChapterIndex: activeSceneIndex,
    isVideoLoaded,
    isHdReady,
    isHydrated,
    hasVideoError,
    notifyHdTransitionSettled,
  } = useScrollScrubVideo({
    desktopSrc: VIDEO_DESKTOP_SRC,
    mobileSrc: VIDEO_MOBILE_SRC,
    hdDesktopSrc: VIDEO_HD_DESKTOP_SRC,
    hdMobileSrc: VIDEO_HD_MOBILE_SRC,
    hdDeferMs: 750,
    isPrimary: false,
    smoothTime: 0.32,
    getChapterIndex: getCommercialSceneIndex,
  });

  const sceneTransitionClass = isHydrated
    ? "transition-[opacity,transform] duration-700 ease-out will-change-[opacity,transform]"
    : "";

  const scrollToCode = () => {
    const el = document.getElementById("code-embed-section");
    if (el) el.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <section
      ref={containerRef}
      data-scrub-tier={isHdReady ? "hd" : "transient"}
      className="relative w-full h-[550vh] bg-black text-white"
    >
      {/* Sticky Fullscreen Stage */}
      <div className="sticky top-14 h-[calc(100dvh-3.5rem)] w-full overflow-hidden flex items-center justify-center">
        <ScrubMediaLayers
          posterSrc={POSTER_SRC}
          videoRef={videoRef}
          hdVideoRef={hdVideoRef}
          isVideoLoaded={isVideoLoaded}
          isHdReady={isHdReady}
          hasVideoError={hasVideoError}
          mediaClassName="object-cover object-center"
          posterFetchPriority="auto"
          onHdTransitionSettled={notifyHdTransitionSettled}
        />

        {/* Ambient Spatial Vignette & Overlays */}
        <div className="absolute inset-0 z-10 pointer-events-none bg-gradient-to-t from-black via-black/25 to-black/60" />
        <div className="absolute inset-0 z-10 pointer-events-none bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(0,0,0,0.85)_100%)]" />

        {/* Scene HUD Overlays (Apple-Grade Typography & Glassmorphism) */}
        <div className="relative z-30 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 h-full flex flex-col justify-between py-3 sm:py-5 pointer-events-none">
          {/* Top Bar Navigation & Scene Indicator */}
          <div className="flex items-center justify-between w-full pt-1 pb-1">
            <div className="inline-flex items-center gap-2 rounded-full bg-black/60 border border-white/10 px-3 py-1 backdrop-blur-xl text-xs font-mono text-zinc-300 shadow-md">
              <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" />
              <span>
                {interpolateTranslation(cs.sceneCounter, {
                  current: activeSceneIndex + 1,
                  total: scenes.length,
                })}
              </span>
            </div>

            <div className="hidden sm:flex items-center gap-2">
              {scenes.map((_, i) => (
                <div
                  key={i}
                  className={`h-1.5 rounded-full transition-all duration-500 ${
                    i === activeSceneIndex ? "w-8 bg-cyan-400" : "w-2 bg-white/20"
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Dynamic Scene Narrative Cards (Animated on discrete chapter change) */}
          <div className="grid grid-cols-1 grid-rows-1 items-center w-full my-auto py-1">
            {scenes.map((sc, idx) => {
              const isCurrent = idx === activeSceneIndex;
              return (
                <div
                  key={idx}
                  aria-hidden={!isCurrent}
                  inert={!isCurrent}
                  className={`col-start-1 row-start-1 ${sceneTransitionClass} max-w-2xl space-y-2.5 sm:space-y-3 ${
                    isCurrent
                      ? "opacity-100 translate-y-0 pointer-events-auto"
                      : idx < activeSceneIndex
                      ? "opacity-0 -translate-y-6 pointer-events-none"
                      : "opacity-0 translate-y-6 pointer-events-none"
                  }`}
                >
                  <div className="inline-flex items-center gap-2 rounded-full bg-cyan-500/15 border border-cyan-500/30 px-3 py-0.5 text-[11px] sm:text-xs text-cyan-300 font-mono">
                    <Zap className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-cyan-400" />
                    <span>{sc.stepPill}</span>
                  </div>

                  <h3 className="text-xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-white leading-tight">
                    {sc.title} <br />
                    <span className="bg-gradient-to-r from-cyan-400 via-teal-300 to-blue-400 bg-clip-text text-transparent">
                      {sc.titleHighlight}
                    </span>
                  </h3>

                  <p className="text-xs sm:text-sm lg:text-base text-zinc-300 leading-relaxed max-w-xl">
                    {sc.description}
                  </p>

                  {/* Compact Cohesive Metric & Tags Strip */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-black/60 border border-cyan-500/30 backdrop-blur-xl">
                      <span className="text-lg sm:text-xl font-bold font-mono text-cyan-400">
                        {sc.metricValue}
                      </span>
                      <span className="text-[11px] text-zinc-300 max-w-[160px] leading-tight">
                        {sc.metricLabel}
                      </span>
                    </div>

                    <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-mono">
                      {sc.tags.map((tg) => (
                        <span
                          key={tg}
                          className="px-2.5 py-0.5 rounded-full bg-black/55 border border-white/15 text-zinc-200 backdrop-blur-xl"
                        >
                          {tg}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom CTAs */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2.5 border-t border-white/10 w-full">
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto pointer-events-auto">
              <Button
                asChild
                size="sm"
                className="w-full sm:w-auto h-10 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-medium px-5 shadow-lg shadow-cyan-500/25 gap-2 cursor-pointer justify-center text-xs sm:text-sm whitespace-nowrap active:scale-[0.98] transition-transform"
              >
                <Link href="/studio">
                  <Rocket className="h-4 w-4 shrink-0" />
                  <span>{cs.ctaCreateWorld}</span>
                </Link>
              </Button>
              <button
                type="button"
                onClick={scrollToCode}
                className="w-full sm:w-auto inline-flex items-center justify-center rounded-full border border-white/30 bg-black/50 hover:bg-black/65 text-white font-medium backdrop-blur-xl h-10 px-5 gap-2 cursor-pointer text-xs sm:text-sm whitespace-nowrap transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
              >
                <Code2 className="h-4 w-4 text-cyan-400 shrink-0" />
                <span>{cs.ctaViewEmbed}</span>
              </button>
              <a
                href={STARTER_KIT_ZIP_HREF}
                download={STARTER_KIT_ZIP_FILENAME}
                className="w-full sm:w-auto inline-flex items-center justify-center rounded-full border border-emerald-400/45 bg-emerald-950/65 hover:bg-emerald-900/75 text-white font-medium backdrop-blur-xl h-10 px-5 gap-2 cursor-pointer text-xs sm:text-sm whitespace-nowrap transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
              >
                <FileArchive className="h-4 w-4 text-emerald-300 shrink-0" />
                <span>{cs.ctaDownloadKit}</span>
              </a>
            </div>
          </div>
        </div>

        {/* Bottom smooth gradient transition */}
        <div className="absolute bottom-0 inset-x-0 h-28 bg-gradient-to-b from-transparent to-black pointer-events-none z-20" />
      </div>
    </section>
  );
}
