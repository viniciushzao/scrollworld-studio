"use client";

import React from "react";
import {
  ArrowRight,
  Monitor,
  Smartphone,
  Compass,
  Wand2,
  Layers,
  type LucideIcon,
} from "lucide-react";
import { CameraMotion } from "@/lib/types/studio";
import { useTranslation } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

type PhotoMotionKey = "forwardDive" | "orbitalPan" | "macroZoom" | "gentleGlide";

const CAMERA_OPTION_SPECS: Array<{
  id: CameraMotion;
  key: PhotoMotionKey;
  icon: LucideIcon;
}> = [
  { id: "forward-dive", key: "forwardDive", icon: ArrowRight },
  { id: "orbital-pan", key: "orbitalPan", icon: Compass },
  { id: "macro-zoom", key: "macroZoom", icon: Wand2 },
  { id: "gentle-glide", key: "gentleGlide", icon: Layers },
];

interface PhotoSequenceSettingsProps {
  aspectRatio: "16:9" | "9:16";
  onAspectRatioChange: (ratio: "16:9" | "9:16") => void;
  cameraMotion: CameraMotion;
  onCameraMotionChange: (cam: CameraMotion) => void;
  isGenerating: boolean;
}

export function PhotoSequenceSettings({
  aspectRatio,
  onAspectRatioChange,
  cameraMotion,
  onCameraMotionChange,
  isGenerating,
}: PhotoSequenceSettingsProps) {
  const { dict } = useTranslation();

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="p-4 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#121214] space-y-3">
        <div>
          <h3 className="text-xs font-semibold text-[#1d1d1f] dark:text-white uppercase tracking-wider">
            {dict.photoSettings.aspectRatioTitle}
          </h3>
          <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
            {dict.photoSettings.aspectRatioDesc}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={aspectRatio === "16:9"}
            onClick={() => onAspectRatioChange("16:9")}
            disabled={isGenerating}
            className={cn(
              "flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-medium border transition-all cursor-pointer",
              aspectRatio === "16:9"
                ? "bg-[#0071e3] text-white border-[#0071e3] dark:bg-[#00f3ff] dark:text-black dark:border-[#00f3ff] shadow-md shadow-[#0071e3]/20 dark:shadow-[#00f3ff]/20"
                : "border-black/[0.08] dark:border-white/[0.08] text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white bg-black/[0.02] dark:bg-white/[0.02]"
            )}
          >
            <Monitor className="w-4 h-4" />
            <span>{dict.photoSettings.desktopOption}</span>
          </button>

          <button
            type="button"
            aria-pressed={aspectRatio === "9:16"}
            onClick={() => onAspectRatioChange("9:16")}
            disabled={isGenerating}
            className={cn(
              "flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-medium border transition-all cursor-pointer",
              aspectRatio === "9:16"
                ? "bg-[#0071e3] text-white border-[#0071e3] dark:bg-[#00f3ff] dark:text-black dark:border-[#00f3ff] shadow-md shadow-[#0071e3]/20 dark:shadow-[#00f3ff]/20"
                : "border-black/[0.08] dark:border-white/[0.08] text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white bg-black/[0.02] dark:bg-white/[0.02]"
            )}
          >
            <Smartphone className="w-4 h-4" />
            <span>{dict.photoSettings.mobileOption}</span>
          </button>
        </div>
      </div>

      <div className="p-4 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#121214] space-y-3">
        <div>
          <h3 className="text-xs font-semibold text-[#1d1d1f] dark:text-white uppercase tracking-wider">
            {dict.photoSettings.cameraMotionTitle}
          </h3>
          <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
            {dict.photoSettings.cameraMotionDesc}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {CAMERA_OPTION_SPECS.map((opt) => {
            const isSelected = cameraMotion === opt.id;
            const Icon = opt.icon;
            const copy = dict.photoSettings.motions[opt.key];
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={isSelected}
                title={copy.desc}
                onClick={() => onCameraMotionChange(opt.id)}
                disabled={isGenerating}
                className={cn(
                  "flex items-center gap-2 p-2 rounded-xl text-xs font-medium border transition-all cursor-pointer text-left",
                  isSelected
                    ? "bg-[#0071e3] text-white border-[#0071e3] dark:bg-[#00f3ff] dark:text-black dark:border-[#00f3ff] shadow-md shadow-[#0071e3]/20 dark:shadow-[#00f3ff]/20"
                    : "border-black/[0.08] dark:border-white/[0.08] text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white bg-black/[0.02] dark:bg-white/[0.02]"
                )}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{copy.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
