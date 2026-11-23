"use client";

import React, { useState, useEffect, useRef } from "react";
import { SceneMedia } from "@/lib/engine/types";
import { ProjectSettings } from "@/lib/types/studio";
import { Slider } from "@/components/ui/slider";
import { Play, Pause, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTranslation, interpolateTranslation } from "@/lib/i18n/context";

interface TimelineControlsProps {
  scenes: SceneMedia[];
  activeProgress: number;
  activeSceneIndex: number;
  settings?: ProjectSettings;
  onProgressChange: (progress: number) => void;
  onSettingsChange?: (settings: ProjectSettings) => void;
}

export function TimelineControls({
  scenes,
  activeProgress,
  activeSceneIndex,
  onProgressChange,
}: TimelineControlsProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const { dict } = useTranslation();
  const activeProgressRef = useRef(activeProgress);
  const onProgressChangeRef = useRef(onProgressChange);
  onProgressChangeRef.current = onProgressChange;

  useEffect(() => {
    if (!isPlaying) {
      activeProgressRef.current = activeProgress;
    }
  }, [activeProgress, isPlaying]);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId: number | null = null;
    let lastTime = performance.now();
    const totalDurationSec = Math.max(4, scenes.length * 2.5);

    const step = (now: number) => {
      const dt = Math.min(0.064, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const next = activeProgressRef.current + dt / totalDurationSec;
      if (next >= 1) {
        activeProgressRef.current = 0;
        onProgressChangeRef.current(0);
      } else {
        activeProgressRef.current = next;
        onProgressChangeRef.current(next);
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, scenes.length]);

  const playTitle = isPlaying
    ? dict.studio.pauseAutoScrub
    : dict.studio.simulateScrollPlay;

  return (
    <div className="border-t border-black/[0.08] dark:border-white/[0.08] bg-white/95 dark:bg-[#0c0c0e]/95 backdrop-blur-2xl p-3.5 md:px-6 space-y-3.5 text-foreground transition-colors duration-200">
      <div className="flex flex-col md:flex-row items-center gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={isPlaying}
            onClick={() => setIsPlaying(!isPlaying)}
            className="h-9 w-9 flex items-center justify-center rounded-full bg-[#0071e3] text-white hover:bg-[#0077ed] dark:bg-[#00f3ff] dark:text-black dark:hover:bg-[#64d2ff] shadow-md shadow-[#0071e3]/20 dark:shadow-[#00f3ff]/20 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071e3] dark:focus-visible:ring-[#00f3ff]"
            title={playTitle}
            aria-label={playTitle}
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onProgressChange(0);
            }}
            className="h-9 w-9 flex items-center justify-center rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white hover:bg-black/[0.08] dark:hover:bg-white/10 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071e3] dark:focus-visible:ring-[#00f3ff]"
            title={dict.studio.resetToBeginning}
            aria-label={dict.studio.resetToBeginning}
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <div className="font-mono text-xs text-[#0071e3] dark:text-[#00f3ff] font-medium px-2.5 py-1 rounded-full bg-[#0071e3]/10 dark:bg-[#00f3ff]/10 border border-[#0071e3]/25 dark:border-[#00f3ff]/25">
            {(activeProgress * 100).toFixed(1)}%
          </div>
        </div>

        <div className="flex-1 w-full relative pb-4">
          <div className="relative flex items-center">
            <Slider
              value={[activeProgress]}
              min={0}
              max={1}
              step={0.01}
              aria-label={dict.studio.interactiveScrollLabel}
              aria-valuetext={`${(activeProgress * 100).toFixed(1)}%`}
              onValueChange={([val]) => {
                setIsPlaying(false);
                onProgressChange(val);
              }}
              className="py-2"
            />
          </div>

          <div className="absolute top-6 left-0 right-0 flex justify-between pointer-events-none">
            {scenes.map((scene, idx) => {
              const positionPercent = (idx / Math.max(1, scenes.length - 1)) * 100;
              const isActive = idx === activeSceneIndex;
              const edgeAlignClass =
                idx === 0
                  ? "items-start translate-x-0"
                  : idx === scenes.length - 1
                  ? "items-end -translate-x-full"
                  : "items-center -translate-x-1/2";
              return (
                <div
                  key={scene.id || idx}
                  className={cn("flex flex-col", edgeAlignClass)}
                  style={{ left: `${positionPercent}%`, position: "absolute" }}
                >
                  <div
                    className={cn(
                      "h-1.5 w-0.5 rounded",
                      isActive ? "bg-[#0071e3] dark:bg-[#00f3ff]" : "bg-black/20 dark:bg-white/20"
                    )}
                  />
                  <span
                    className={cn(
                      "text-[9px] font-mono mt-0.5 truncate max-w-[70px] text-center",
                      isActive ? "text-[#0071e3] dark:text-[#00f3ff] font-bold" : "text-[#6e6e73] dark:text-[#86868b]"
                    )}
                  >
                    {interpolateTranslation(dict.studio.sceneShort, { index: idx + 1 })}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
