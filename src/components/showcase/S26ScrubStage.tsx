"use client";

import React, { useCallback, useEffect, useRef } from "react";
import { Camera, Cpu, ArrowRight } from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { Button } from "@/components/ui/button";
import { interpolateTranslation, useTranslation } from "@/lib/i18n/context";
import { useScrollScrubVideo } from "@/lib/engine/use-scroll-scrub-video";
import { ScrubMediaLayers } from "@/components/landing/ScrubMediaLayers";

const VIDEO_DESKTOP_SRC = "/generated/samsung_s26_desktop_gop8.mp4?v=hd60-v3";
const VIDEO_MOBILE_SRC = "/generated/samsung_s26_mobile_gop4.mp4?v=hd60-v3";
const VIDEO_HD_DESKTOP_SRC = "/generated/samsung_s26_desktop_hd.mp4?v=hd60-v3";
const VIDEO_HD_MOBILE_SRC = "/generated/samsung_s26_mobile_hd.mp4?v=hd60-v3";
const POSTER_SRC = "/generated/samsung_s26_scene1_start.png";

function getS26SceneIndex(progress: number): number {
  if (progress < 0.35) return 0;
  if (progress < 0.72) return 1;
  return 2;
}

export function S26ScrubStage() {
  const { dict } = useTranslation();
  const st = dict.s26Showcase.stage;
  const progressTextRef = useRef<HTMLSpanElement>(null);
  const sceneTextRef = useRef<HTMLSpanElement>(null);
  const lastProgressRef = useRef(0);
  const lastSceneRef = useRef(0);

  useEffect(() => {
    if (progressTextRef.current) {
      progressTextRef.current.textContent = interpolateTranslation(st.progressSuffix, {
        percent: Math.round(lastProgressRef.current * 100),
      });
    }
    if (sceneTextRef.current) {
      sceneTextRef.current.textContent = st.sceneNames[lastSceneRef.current] ?? st.sceneNames[0];
    }
  }, [st.progressSuffix, st.sceneNames]);

  const handleProgressFrame = useCallback(
    (progress: number, nextScene: number) => {
      lastProgressRef.current = progress;
      lastSceneRef.current = nextScene;
      if (progressTextRef.current) {
        progressTextRef.current.textContent = interpolateTranslation(st.progressSuffix, {
          percent: Math.round(progress * 100),
        });
      }
      if (sceneTextRef.current) {
        sceneTextRef.current.textContent = st.sceneNames[nextScene] ?? st.sceneNames[0];
      }
    },
    [st.progressSuffix, st.sceneNames]
  );

  const {
    sectionRef: scrollSectionRef,
    videoRef,
    hdVideoRef,
    activeChapterIndex: currentSceneIndex,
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
    hdDeferMs: 150,
    isPrimary: true,
    smoothTime: 0.22,
    getChapterIndex: getS26SceneIndex,
    onProgressFrame: handleProgressFrame,
  });

  const sceneTransitionClass = isHydrated
    ? "transition-[opacity,transform] duration-700 will-change-[opacity,transform]"
    : "";

  return (
    <section
      ref={scrollSectionRef}
      data-scrub-tier={isHdReady ? "hd" : "transient"}
      className="relative h-[350vh] bg-black"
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

        {/* Scene 1: Titanium */}
        <div
          aria-hidden={currentSceneIndex !== 0}
          inert={currentSceneIndex !== 0}
          className={`absolute inset-0 z-20 flex flex-col justify-center items-center text-center p-4 sm:p-6 ${sceneTransitionClass} pointer-events-none ${
            currentSceneIndex === 0 ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-8"
          }`}
        >
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 backdrop-blur-xl border border-white/15 px-4 py-1.5 text-xs text-zinc-200 mb-4">
            <OrbitFlowIcon size={14} />
            <span>{st.scene1.badge}</span>
          </div>
          <h1 className="text-4xl sm:text-6xl md:text-7xl font-extrabold tracking-tight text-white max-w-4xl leading-[1.08]">
            {st.scene1.titleStart} <br />
            <span className="bg-gradient-to-r from-zinc-100 via-zinc-300 to-zinc-500 bg-clip-text text-transparent">
              {st.scene1.titleHighlight}
            </span>
          </h1>
          <p className="text-sm sm:text-lg text-zinc-300 max-w-xl mt-4 leading-relaxed">
            {st.scene1.desc}
          </p>
          <div className="mt-8 flex items-center gap-2 text-xs font-mono text-zinc-400">
            <span className="animate-bounce">↓</span> {st.scene1.scrollHint}
          </div>
        </div>

        {/* Scene 2: Camera */}
        <div
          aria-hidden={currentSceneIndex !== 1}
          inert={currentSceneIndex !== 1}
          className={`absolute inset-0 z-20 flex flex-col justify-end md:justify-center items-start p-4 pb-16 sm:p-6 sm:pb-16 md:p-16 ${sceneTransitionClass} pointer-events-none ${
            currentSceneIndex === 1 ? "opacity-100 translate-y-0" : currentSceneIndex < 1 ? "opacity-0 translate-y-8" : "opacity-0 -translate-y-8"
          }`}
        >
          <div
            className={`max-w-lg bg-black/80 backdrop-blur-2xl border border-white/15 rounded-3xl p-6 md:p-8 shadow-2xl space-y-3 ${
              currentSceneIndex === 1 ? "pointer-events-auto" : "pointer-events-none"
            }`}
          >
            <div className="flex items-center gap-2 text-[#2997ff] text-xs font-mono uppercase tracking-wider">
              <Camera className="h-4 w-4" />
              <span>{st.scene2.badge}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              {st.scene2.title}
            </h2>
            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
              {st.scene2.desc}
            </p>
            <div className="pt-2 flex flex-wrap gap-2">
              {st.scene2.tags.map((tag) => (
                <span key={tag} className="px-3 py-1 rounded-full bg-white/10 text-[11px] text-zinc-200 border border-white/10">
                  {tag}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Scene 3: Snapdragon */}
        <div
          aria-hidden={currentSceneIndex !== 2}
          inert={currentSceneIndex !== 2}
          className={`absolute inset-0 z-20 flex flex-col justify-center items-center text-center p-4 sm:p-6 ${sceneTransitionClass} pointer-events-none ${
            currentSceneIndex === 2 ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
          }`}
        >
          <div className="max-w-2xl space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#0071e3]/15 border border-[#0071e3]/30 px-4 py-1.5 text-xs text-[#2997ff] font-mono">
              <Cpu className="h-3.5 w-3.5" />
              <span>{st.scene3.badge}</span>
            </div>
            <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight leading-tight">
              {st.scene3.titleLine1} <br />
              {st.scene3.titleLine2}
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
              {st.scene3.desc}
            </p>
            <div
              className={`pt-4 flex items-center justify-center gap-4 ${
                currentSceneIndex === 2 ? "pointer-events-auto" : "pointer-events-none"
              }`}
            >
              <Button
                variant="applePrimary"
                size="lg"
                onClick={() => document.getElementById("deconstruction")?.scrollIntoView({ behavior: "smooth" })}
                className="px-8 rounded-full shadow-xl shadow-[#0071e3]/25 gap-2 cursor-pointer"
              >
                <span>{st.scene3.ctaButton}</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* Direct DOM Telemetry Status Pill */}
        <div className="absolute top-4 right-4 sm:top-5 sm:right-6 z-20 pointer-events-none hidden md:flex items-center gap-3 rounded-full bg-black/70 backdrop-blur-md border border-white/10 px-4 py-1.5 text-[11px] font-mono text-zinc-300 shadow-xl">
          <span className="h-2 w-2 rounded-full bg-[#00f3ff] animate-pulse" />
          <span ref={progressTextRef}>{interpolateTranslation(st.progressSuffix, { percent: 0 })}</span>
          <span className="text-zinc-500">•</span>
          <span ref={sceneTextRef} className="text-[#00f3ff]">{st.sceneNames[currentSceneIndex] ?? st.sceneNames[0]}</span>
          <span className="text-zinc-500">•</span>
          <span className="text-emerald-400 font-semibold">{st.telemetrySeek}</span>
        </div>
      </div>
    </section>
  );
}
