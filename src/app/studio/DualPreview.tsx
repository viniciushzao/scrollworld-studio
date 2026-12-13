"use client";

import React, { useState, useEffect } from "react";
import { SceneMedia } from "@/lib/engine/types";
import { ProjectSettings } from "@/lib/types/studio";
import { ScrollWorldPlayer } from "@/components/player/ScrollWorldPlayer";
import { Monitor, Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n/context";

const HINT_COPY = {
  "pt-BR": "Role o mouse, arraste a imagem ou aperte Play abaixo",
  en: "Scroll mouse, drag image, or press Play below",
  "zh-CN": "滚动鼠标、拖动画面或点击下方播放按钮",
} as const;

interface DualPreviewProps {
  scenes: SceneMedia[];
  settings: ProjectSettings;
  creationMode?: "prompt" | "custom-images";
  viewportMode?: "desktop" | "mobile";
  onViewportModeChange?: (mode: "desktop" | "mobile") => void;
  activeSceneIndex?: number;
  activeProgress?: number;
  onSelectScene?: (index: number) => void;
  onProgress?: (progress: number, sceneIndex: number) => void;
  onSceneChange?: (sceneIndex: number, scene: SceneMedia) => void;
}

export function DualPreview({
  scenes,
  settings,
  creationMode,
  viewportMode: controlledViewportMode,
  onViewportModeChange,
  activeProgress = 0,
  onSelectScene,
  onProgress,
  onSceneChange,
}: DualPreviewProps) {
  const [internalViewportMode, setInternalViewportMode] = useState<"desktop" | "mobile">(
    settings.aspectRatio === "9:16" ? "mobile" : "desktop"
  );
  const [showDebugHud] = useState(false);
  const { locale, dict } = useTranslation();

  useEffect(() => {
    if (!controlledViewportMode) {
      setInternalViewportMode(settings.aspectRatio === "9:16" ? "mobile" : "desktop");
    }
  }, [settings.aspectRatio, controlledViewportMode]);

  const viewportMode = controlledViewportMode ?? internalViewportMode;
  const setViewportMode = (mode: "desktop" | "mobile") => {
    if (onViewportModeChange) onViewportModeChange(mode);
    else setInternalViewportMode(mode);
  };

  const hasEditorialCopy = scenes.some(
    (s) => Boolean(s.description?.trim() || s.cta?.text?.trim() || s.ctaText?.trim())
  );
  const showOverlay =
    creationMode === "custom-images" && !hasEditorialCopy
      ? false
      : settings.showOverlayText;

  return (
    <div className="flex flex-col h-full bg-[#f5f5f7] dark:bg-[#08080a] relative overflow-hidden transition-colors duration-200">
      {/* On mobile viewports (<md), keep quick viewport switcher pill floating cleanly */}
      <div className={cn(
        "z-20 flex items-center justify-center pt-2 px-3",
        controlledViewportMode ? "md:hidden" : "p-3 border-b border-black/[0.08] dark:border-white/[0.08] justify-between bg-white/85 dark:bg-black/60 backdrop-blur-2xl"
      )}>
        <div
          role="group"
          aria-label={`${dict.studio.desktopView} / ${dict.studio.mobileView}`}
          className="flex items-center gap-1 rounded-full bg-black/[0.05] dark:bg-white/[0.06] p-1 border border-black/[0.08] dark:border-white/[0.08] backdrop-blur-xl"
        >
          <button
            type="button"
            aria-pressed={viewportMode === "desktop"}
            onClick={() => setViewportMode("desktop")}
            className={cn(
              "flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-all cursor-pointer",
              viewportMode === "desktop"
                ? "bg-[#0071e3] text-white dark:bg-[#00f3ff] dark:text-black font-semibold shadow-sm"
                : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
            )}
          >
            <Monitor className="h-3.5 w-3.5" />
            <span>{dict.studio.desktopView}</span>
          </button>

          <button
            type="button"
            aria-pressed={viewportMode === "mobile"}
            onClick={() => setViewportMode("mobile")}
            className={cn(
              "flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-all cursor-pointer",
              viewportMode === "mobile"
                ? "bg-[#0071e3] text-white dark:bg-[#00f3ff] dark:text-black font-semibold shadow-sm"
                : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
            )}
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>{dict.studio.mobileView}</span>
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center p-3 sm:p-5 md:p-6 overflow-hidden relative">
        <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(to_right,rgba(0,0,0,0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgba(0,0,0,0.05)_1px,transparent_1px)] bg-[size:40px_40px] dark:hidden" />
        <div className="absolute inset-0 pointer-events-none hidden dark:block bg-[linear-gradient(to_right,rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.05)_1px,transparent_1px)] bg-[size:40px_40px]" />

        <div
          className={cn(
            "transition-all duration-500 ease-out flex items-center justify-center relative rounded-[22px] overflow-hidden border border-black/[0.12] dark:border-white/10 shadow-2xl dark:shadow-apple-elevated bg-black",
            viewportMode === "desktop"
              ? "w-full max-w-5xl aspect-video h-auto max-h-[76vh]"
              : "aspect-[9/16] h-full max-h-[66dvh] sm:max-h-[74dvh] w-auto max-w-[330px] sm:max-w-[340px]"
          )}
        >
          <ScrollWorldPlayer
            scenes={scenes}
            mode={viewportMode}
            activeProgress={activeProgress}
            dampingFactor={settings.dampingFactor}
            lingerFactor={settings.lingerFactor}
            scrollSensitivity={settings.scrollSensitivity}
            lingerEasePower={3.0}
            showControls={true}
            showDebugHud={showDebugHud}
            showSceneOverlay={showOverlay}
            showProgressDots={settings.showProgressDots ?? true}
            onProgress={onProgress}
            onSceneChange={(sIdx, s) => {
              onSceneChange?.(sIdx, s);
              onSelectScene?.(sIdx);
            }}
            className="w-full h-full"
          />
        </div>

        <div className="mt-2.5 z-10 pointer-events-none">
          <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/80 dark:bg-black/60 backdrop-blur-md border border-black/[0.08] dark:border-white/10 text-[11px] font-medium text-[#6e6e73] dark:text-[#a1a1aa] shadow-sm text-center">
            {HINT_COPY[locale === "es" ? "en" : locale] ?? HINT_COPY["pt-BR"]}
          </span>
        </div>
      </div>
    </div>
  );
}
