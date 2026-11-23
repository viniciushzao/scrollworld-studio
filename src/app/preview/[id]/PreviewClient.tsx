"use client";

import React, { useState, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { StudioProject } from "@/lib/types/studio";
import { ScrollWorldPlayer } from "@/components/player/ScrollWorldPlayer";
import {
  ArrowLeft,
  Share2,
  Check,
  Monitor,
  Smartphone,
  Activity,
} from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { useTranslation, interpolateTranslation } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface PreviewClientProps {
  project: StudioProject;
}

export function PreviewClient({ project }: PreviewClientProps) {
  const { dict } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [viewportMode, setViewportMode] = useState<"desktop" | "mobile">(
    project.settings?.aspectRatio === "9:16" ? "mobile" : "desktop"
  );
  const [showDebugHud, setShowDebugHud] = useState(false);
  const userSelectedModeRef = useRef(false);

  useEffect(() => {
    const defaultMode = project.settings?.aspectRatio === "9:16" ? "mobile" : "desktop";
    const syncViewportMode = () => {
      if (userSelectedModeRef.current) return;
      const nextMode = window.innerWidth < 768 ? "mobile" : defaultMode;
      setViewportMode((prev) => (prev === nextMode ? prev : nextMode));
    };
    syncViewportMode();
    window.addEventListener("resize", syncViewportMode, { passive: true });
    return () => window.removeEventListener("resize", syncViewportMode);
  }, [project.settings?.aspectRatio]);

  const [activeSceneIndex, setActiveSceneIndex] = useState(0);
  const [globalProgress, setGlobalProgress] = useState(0);

  const handleShare = useCallback(async () => {
    if (typeof window === "undefined" || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }, []);

  const totalScenes = project.scenes?.length || 0;

  return (
    <div className="relative w-full h-[calc(100dvh-3.5rem)] bg-background text-foreground overflow-hidden flex flex-col select-none transition-colors duration-200">
      <header className="shrink-0 z-30 border-b border-black/[0.08] dark:border-white/[0.08] bg-white/90 dark:bg-black/85 backdrop-blur-2xl px-3 sm:px-4 h-12 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Link href="/studio" className="shrink-0">
            <button className="apple-button-secondary h-8 px-3 text-xs flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap">
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline font-medium">{dict.preview.backToStudio}</span>
            </button>
          </Link>

          <div className="hidden md:flex h-8 items-center gap-2 rounded-full bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/10 px-3 text-xs text-[#6e6e73] dark:text-[#86868b]">
            <OrbitFlowIcon size={14} />
            <span className="font-semibold text-[#1d1d1f] dark:text-white truncate max-w-[180px] lg:max-w-[260px]">
              {project.title}
            </span>
            <span>•</span>
            <span className="font-mono text-[11px] text-[#0071e3] dark:text-[#00f3ff] whitespace-nowrap font-medium">
              {interpolateTranslation(dict.preview.sceneCounter, {
                current: activeSceneIndex + 1,
                total: Math.max(1, totalScenes),
              })}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="flex h-8 items-center bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/10 rounded-full p-0.5">
            <button
              type="button"
              onClick={() => {
                userSelectedModeRef.current = true;
                setViewportMode("desktop");
              }}
              className={cn(
                "flex h-full items-center gap-1.5 px-2.5 sm:px-3 rounded-full text-xs font-medium transition-all cursor-pointer whitespace-nowrap",
                viewportMode === "desktop"
                  ? "bg-[#0071e3] text-white dark:bg-[#00f3ff] dark:text-black shadow-sm font-semibold"
                  : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
              )}
              title={dict.preview.desktopTooltip}
            >
              <Monitor className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">16:9</span>
            </button>
            <button
              type="button"
              onClick={() => {
                userSelectedModeRef.current = true;
                setViewportMode("mobile");
              }}
              className={cn(
                "flex h-full items-center gap-1.5 px-2.5 sm:px-3 rounded-full text-xs font-medium transition-all cursor-pointer whitespace-nowrap",
                viewportMode === "mobile"
                  ? "bg-[#0071e3] text-white dark:bg-[#00f3ff] dark:text-black shadow-sm font-semibold"
                  : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
              )}
              title={dict.preview.mobileTooltip}
            >
              <Smartphone className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">9:16</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowDebugHud(!showDebugHud)}
            className={cn(
              "flex h-8 items-center gap-1.5 px-2.5 sm:px-3 rounded-full text-xs font-medium border transition-all cursor-pointer whitespace-nowrap",
              showDebugHud
                ? "bg-[#0071e3]/15 border-[#0071e3]/50 text-[#0071e3] dark:bg-[#2997ff]/20 dark:border-[#2997ff]/50 dark:text-[#2997ff]"
                : "bg-black/[0.04] dark:bg-white/[0.06] border-black/[0.08] dark:border-white/10 text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
            )}
            title={dict.preview.hudTooltip}
          >
            <Activity className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">{dict.preview.hudButton}</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="apple-button-secondary h-8 px-3 text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            title={dict.preview.shareTooltip}
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-[#30d158] shrink-0" />
                <span className="text-emerald-700 dark:text-[#30d158] font-medium">{dict.preview.copied}</span>
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">{dict.preview.shareButton}</span>
              </>
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 w-full flex items-center justify-center relative overflow-hidden bg-[#f5f5f7] dark:bg-black p-0 sm:p-4">
        <div
          className={cn(
            "transition-all duration-500 ease-out flex items-center justify-center relative shadow-2xl dark:shadow-apple-elevated overflow-hidden border-black/15 dark:border-white/15 bg-black",
            viewportMode === "desktop"
              ? "w-full aspect-video max-w-full max-h-full rounded-2xl sm:rounded-[28px] border"
              : "w-full h-full sm:max-w-[360px] sm:max-h-[640px] rounded-none sm:rounded-[28px] border-0 sm:border"
          )}
        >
          <ScrollWorldPlayer
            scenes={project.scenes}
            mode={viewportMode}
            dampingFactor={project.settings?.dampingFactor || 0.18}
            lingerEasePower={3.0}
            showControls={true}
            showDebugHud={showDebugHud}
            showSceneOverlay={project.settings?.showOverlayText ?? true}
            showProgressDots={project.settings?.showProgressDots ?? true}
            className="w-full h-full"
            onProgress={(p, sIdx) => {
              setGlobalProgress(p);
              setActiveSceneIndex(sIdx);
            }}
            onSceneChange={(sIdx) => {
              setActiveSceneIndex(sIdx);
            }}
          />
        </div>
      </main>

      <footer className="shrink-0 z-30 h-10 px-4 border-t border-black/[0.08] dark:border-white/[0.08] bg-white/90 dark:bg-black/85 backdrop-blur-2xl flex items-center justify-center gap-3 text-xs text-[#6e6e73] dark:text-[#86868b] whitespace-nowrap">
        <div className="flex items-center gap-1.5 font-mono text-[11px]">
          <span className="text-[#1d1d1f] dark:text-white font-medium">{dict.preview.progressLabel}</span>
          <span className="text-[#0071e3] dark:text-[#00f3ff] font-semibold">{(globalProgress * 100).toFixed(0)}%</span>
        </div>
        <div className="h-1 w-24 bg-black/10 dark:bg-white/10 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#0071e3] to-[#00f3ff] transition-all duration-150"
            style={{ width: `${globalProgress * 100}%` }}
          />
        </div>
        <span className="font-mono text-[10px] text-[#6e6e73] dark:text-[#86868b]">{dict.preview.seekBadge}</span>
      </footer>
    </div>
  );
}
