"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Code2, Camera, Cpu, FileArchive } from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { Button } from "@/components/ui/button";
import { interpolateTranslation, useTranslation } from "@/lib/i18n/context";
import { useScrollScrubVideo } from "@/lib/engine/use-scroll-scrub-video";
import { ScrubMediaLayers } from "./ScrubMediaLayers";
import { STARTER_KIT_ZIP_FILENAME, STARTER_KIT_ZIP_HREF } from "@/lib/showcase/s26-code-snippets";

const VIDEO_DESKTOP_SRC = "/generated/samsung_s26_desktop_gop8.mp4?v=hd60-v3";
const VIDEO_MOBILE_SRC = "/generated/samsung_s26_mobile_gop4.mp4?v=hd60-v3";
const VIDEO_HD_DESKTOP_SRC = "/generated/samsung_s26_desktop_hd.mp4?v=hd60-v3";
const VIDEO_HD_MOBILE_SRC = "/generated/samsung_s26_mobile_hd.mp4?v=hd60-v3";
const POSTER_SRC = "/generated/samsung_s26_scene1_start.png";

function getHeroChapter(progress: number): number {
  if (progress < 0.22) return 0;
  if (progress < 0.55) return 1;
  if (progress < 0.82) return 2;
  return 3;
}

export function HeroScrubStage() {
  const { dict } = useTranslation();
  const h = dict.hero;
  const {
    sectionRef: scrollSectionRef,
    videoRef,
    hdVideoRef,
    activeChapterIndex,
    isVideoLoaded,
    isHdReady,
    loadProgress,
    isHydrated,
    hasVideoError,
    notifyHdTransitionSettled,
  } = useScrollScrubVideo({
    desktopSrc: VIDEO_DESKTOP_SRC,
    mobileSrc: VIDEO_MOBILE_SRC,
    hdDesktopSrc: VIDEO_HD_DESKTOP_SRC,
    hdMobileSrc: VIDEO_HD_MOBILE_SRC,
    hdDeferMs: 150,
    isPrimary: true,
    smoothTime: 0.22,
    getChapterIndex: getHeroChapter,
  });

  const sceneTransitionClass = isHydrated
    ? "transition-[opacity,transform] duration-700 will-change-[opacity,transform]"
    : "";

  const scrollToCode = () => {
    document.getElementById("code-embed-section")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <section
      ref={scrollSectionRef}
      data-scrub-tier={isHdReady ? "hd" : "transient"}
      className="relative h-[380vh] bg-black"
    >
      <div className="sticky top-14 h-[calc(100dvh-3.5rem)] w-full overflow-hidden flex items-center justify-center bg-black">
        <ScrubMediaLayers
          posterSrc={POSTER_SRC}
          videoRef={videoRef}
          hdVideoRef={hdVideoRef}
          isVideoLoaded={isVideoLoaded}
          isHdReady={isHdReady}
          hasVideoError={hasVideoError}
          mediaClassName="object-cover object-center"
          onHdTransitionSettled={notifyHdTransitionSettled}
        />

        <div className="absolute inset-0 z-10 pointer-events-none bg-gradient-to-t from-black via-transparent to-black/60" />
        <div className="absolute inset-0 z-10 pointer-events-none bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(0,0,0,0.72)_100%)]" />

        {/* Scene 0 (0% - 21%) */}
        <div
          aria-hidden={activeChapterIndex !== 0}
          inert={activeChapterIndex !== 0}
          className={`absolute inset-0 z-20 flex flex-col justify-center items-center text-center p-4 sm:p-6 ${sceneTransitionClass} pointer-events-none ${activeChapterIndex === 0 ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-12"}`}
        >
          <h1 className="text-3xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight text-white leading-[1.06] max-w-5xl">
            {h.chapter0TitleStart} <br />
            <span className="bg-gradient-to-r from-[#2997ff] via-[#00f3ff] to-[#e2e2e8] bg-clip-text text-transparent">
              {h.chapter0TitleHighlight}
            </span>
          </h1>
          <p className="text-xs sm:text-lg text-zinc-300 max-w-2xl mx-auto font-normal leading-relaxed mt-4 text-shadow-sm">
            {h.chapter0Subtitle}
          </p>
          <div
            className={`flex flex-col sm:flex-row items-center justify-center gap-3 pt-6 w-full max-w-3xl mx-auto ${
              activeChapterIndex === 0 ? "pointer-events-auto" : "pointer-events-none"
            }`}
          >
            <Link
              href="/studio"
              className="apple-button-primary group w-full sm:w-auto h-12 flex items-center justify-center gap-2.5 text-xs sm:text-sm px-6 shadow-2xl shadow-[#00f3ff]/20 cursor-pointer whitespace-nowrap active:scale-[0.98] transition-transform"
            >
              <span>{h.ctaCreateWorld}</span>
              <span className="w-6 h-6 shrink-0 rounded-full bg-black/15 dark:bg-black/20 flex items-center justify-center group-hover:translate-x-1 transition-transform">
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </Link>
            <button
              type="button"
              onClick={scrollToCode}
              className="w-full sm:w-auto h-12 flex items-center justify-center gap-2 text-xs sm:text-sm px-6 cursor-pointer whitespace-nowrap rounded-full border border-white/30 bg-black/50 hover:bg-black/65 text-white font-medium backdrop-blur-2xl active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f3ff] focus-visible:ring-offset-2 focus-visible:ring-offset-black"
            >
              <Code2 className="h-4 w-4 text-[#2997ff] shrink-0" />
              <span>{h.ctaCopyExampleCode}</span>
            </button>
          </div>
          <div
            className={`pt-3 flex justify-center w-full max-w-3xl mx-auto ${
              activeChapterIndex === 0 ? "pointer-events-auto" : "pointer-events-none"
            }`}
          >
            <a
              href={STARTER_KIT_ZIP_HREF}
              download={STARTER_KIT_ZIP_FILENAME}
              className="w-full sm:w-auto h-11 inline-flex items-center justify-center gap-2 rounded-full border border-emerald-400/45 bg-emerald-950/65 hover:bg-emerald-900/75 px-6 text-xs sm:text-sm font-medium text-white whitespace-nowrap backdrop-blur-2xl transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
            >
              <FileArchive className="h-4 w-4 text-emerald-300 shrink-0" />
              <span>{h.ctaDownloadStarterKit}</span>
            </a>
          </div>
          <div className="mt-5 min-h-[2.25rem] flex items-center justify-center gap-2 px-2 text-center text-[11px] sm:text-xs font-mono text-zinc-400 leading-snug">
            {hasVideoError ? (
              <span>{h.statusCompatibility}</span>
            ) : isVideoLoaded ? (
              <span className="inline-flex items-center justify-center gap-2 max-w-[290px] sm:max-w-none">
                <span className="animate-bounce shrink-0">↓</span>
                <span>{h.statusReady}</span>
              </span>
            ) : (
              <>
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#2997ff] animate-pulse" />
                <span>{interpolateTranslation(h.statusPreparing, { progress: Math.round(loadProgress) })}</span>
              </>
            )}
          </div>
        </div>

        {/* Scene 1 (22% - 54%) */}
        <div
          aria-hidden={activeChapterIndex !== 1}
          inert={activeChapterIndex !== 1}
          className={`absolute inset-0 z-20 flex flex-col justify-center items-center text-center p-4 sm:p-6 ${sceneTransitionClass} pointer-events-none ${activeChapterIndex === 1 ? "opacity-100 translate-y-0" : activeChapterIndex < 1 ? "opacity-0 translate-y-12" : "opacity-0 -translate-y-12"}`}
        >
          <div className="p-1 rounded-full bg-white/5 border border-white/10 backdrop-blur-xl mb-4">
            <div className="px-3.5 sm:px-4 py-1.5 rounded-full bg-white/10 text-xs text-zinc-200 flex items-center gap-2">
              <OrbitFlowIcon size={14} />
              <span className="font-mono">{h.chapter1Badge}</span>
            </div>
          </div>
          <h2 className="text-2xl sm:text-5xl md:text-6xl font-extrabold tracking-tight text-white max-w-4xl leading-[1.08]">
            {h.chapter1TitleStart} <br />
            <span className="bg-gradient-to-r from-zinc-100 via-zinc-300 to-zinc-500 bg-clip-text text-transparent">{h.chapter1TitleSub}</span>
          </h2>
          <p className="text-xs sm:text-base text-zinc-300 max-w-2xl mt-4 leading-relaxed">
            {h.chapter1Desc}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-[11px] font-mono">
            <span className="px-3.5 py-1 rounded-full bg-white/10 text-zinc-200 border border-white/10 backdrop-blur-xl">{h.chapter1Tag1}</span>
            <span className="px-3.5 py-1 rounded-full bg-white/10 text-zinc-200 border border-white/10 backdrop-blur-xl">{h.chapter1Tag2}</span>
            <span className="px-3.5 py-1 rounded-full bg-[#2997ff]/20 text-[#00f3ff] border border-[#00f3ff]/35 backdrop-blur-xl">{h.chapter1Tag3}</span>
          </div>
        </div>

        {/* Scene 2 (55% - 81%) */}
        <div
          aria-hidden={activeChapterIndex !== 2}
          inert={activeChapterIndex !== 2}
          className={`absolute inset-0 z-20 flex flex-col justify-end md:justify-center items-start p-4 pb-16 sm:p-6 sm:pb-16 md:p-16 ${sceneTransitionClass} pointer-events-none ${activeChapterIndex === 2 ? "opacity-100 translate-y-0" : activeChapterIndex < 2 ? "opacity-0 translate-y-12" : "opacity-0 -translate-y-12"}`}
        >
          <div
            className={`p-1.5 rounded-[2rem] bg-white/5 border border-white/10 backdrop-blur-2xl max-w-full sm:max-w-lg shadow-2xl ${
              activeChapterIndex === 2 ? "pointer-events-auto" : "pointer-events-none"
            }`}
          >
            <div className="p-5 sm:p-6 md:p-7 rounded-[calc(2rem-0.375rem)] bg-black/80 border border-white/10 space-y-3.5">
              <div className="flex items-center gap-2 text-[#2997ff] text-xs font-mono uppercase tracking-wider">
                <Camera className="h-4 w-4" />
                <span>{h.chapter2Badge}</span>
              </div>
              <h3 className="text-xl sm:text-3xl font-bold text-white tracking-tight leading-snug">{h.chapter2Title}</h3>
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                {h.chapter2Desc}
              </p>
              <div className="pt-2 flex flex-wrap gap-2 text-[11px] font-mono">
                <span className="px-3 py-1 rounded-full bg-white/10 text-zinc-200 border border-white/10">{h.chapter2Tag1}</span>
                <span className="px-3 py-1 rounded-full bg-white/10 text-zinc-200 border border-white/10">{h.chapter2Tag2}</span>
                <span className="px-3 py-1 rounded-full bg-[#2997ff]/20 text-[#00f3ff] border border-[#00f3ff]/35">{h.chapter2Tag3}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Scene 3 (82% - 100%) */}
        <div
          aria-hidden={activeChapterIndex !== 3}
          inert={activeChapterIndex !== 3}
          className={`absolute inset-0 z-20 flex flex-col justify-center items-center text-center p-4 sm:p-6 ${sceneTransitionClass} pointer-events-none ${activeChapterIndex === 3 ? "opacity-100 translate-y-0" : "opacity-0 translate-y-12"}`}
        >
          <div className="max-w-2xl space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#2997ff]/15 border border-[#00f3ff]/35 px-3.5 sm:px-4 py-1.5 text-xs text-[#00f3ff] font-mono">
              <Cpu className="h-3.5 w-3.5" />
              <span>{h.chapter3Badge}</span>
            </div>
            <h2 className="text-2xl sm:text-5xl font-extrabold text-white tracking-tight leading-tight">
              {h.chapter3TitleStart} <br />
              <span className="bg-gradient-to-r from-[#2997ff] via-[#00f3ff] to-[#e2e2e8] bg-clip-text text-transparent">
                {h.chapter3TitleHighlight}
              </span>
            </h2>
            <p className="text-xs sm:text-base text-zinc-300 leading-relaxed max-w-xl mx-auto">
              {h.chapter3Desc}
            </p>
            <div
              className={`pt-4 flex flex-col sm:flex-row sm:flex-wrap items-center justify-center gap-3 w-full max-w-3xl mx-auto ${
                activeChapterIndex === 3 ? "pointer-events-auto" : "pointer-events-none"
              }`}
            >
              <Button
                asChild
                variant="applePrimary"
                size="lg"
                className="w-full sm:w-auto h-12 px-6 sm:px-7 rounded-full shadow-xl shadow-[#00f3ff]/20 gap-2 cursor-pointer text-xs sm:text-sm whitespace-nowrap"
              >
                <Link href="/studio">
                  <OrbitFlowIcon size={16} />
                  <span>{h.ctaCreateWorld}</span>
                </Link>
              </Button>
              <button
                type="button"
                onClick={scrollToCode}
                className="w-full sm:w-auto h-12 inline-flex items-center justify-center rounded-full border border-white/30 bg-black/50 hover:bg-black/65 text-white font-medium backdrop-blur-xl px-6 gap-2 cursor-pointer text-xs sm:text-sm whitespace-nowrap transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f3ff] focus-visible:ring-offset-2 focus-visible:ring-offset-black"
              >
                <Code2 className="h-4 w-4 text-[#2997ff] shrink-0" />
                <span>{h.ctaViewEmbedCode}</span>
              </button>
              <a
                href={STARTER_KIT_ZIP_HREF}
                download={STARTER_KIT_ZIP_FILENAME}
                className="w-full sm:w-auto h-12 inline-flex items-center justify-center rounded-full border border-emerald-400/45 bg-emerald-950/65 hover:bg-emerald-900/75 text-white font-medium backdrop-blur-xl px-6 gap-2 cursor-pointer text-xs sm:text-sm whitespace-nowrap transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
              >
                <FileArchive className="h-4 w-4 text-emerald-300 shrink-0" />
                <span>{h.ctaDownloadStarterKitShort}</span>
              </a>
            </div>
          </div>
        </div>

        <div className="absolute bottom-0 inset-x-0 z-10 h-28 bg-gradient-to-b from-transparent to-black pointer-events-none" />
      </div>
    </section>
  );
}
