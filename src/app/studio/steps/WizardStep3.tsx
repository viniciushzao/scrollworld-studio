"use client";

import React from "react";
import { CameraMotion } from "@/lib/types/studio";
import {
  ArrowRight,
  ArrowLeft,
  Wand2,
  Compass,
  Layers,
  Monitor,
  Smartphone,
  CheckCircle2,
  type LucideIcon,
} from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { useTranslation } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

type MotionDictKey =
  | "infiniteForwardDive"
  | "orbitalGlide"
  | "extremeMacroZoom"
  | "slowAtmosphericGlide";

interface CameraOptionSpec {
  id: CameraMotion;
  key: MotionDictKey;
  icon: LucideIcon;
}

const CAMERA_MOTION_SPECS: CameraOptionSpec[] = [
  { id: "forward-dive", key: "infiniteForwardDive", icon: ArrowRight },
  { id: "orbital-pan", key: "orbitalGlide", icon: Compass },
  { id: "macro-zoom", key: "extremeMacroZoom", icon: Wand2 },
  { id: "gentle-glide", key: "slowAtmosphericGlide", icon: Layers },
];

interface WizardStep3Props {
  selectedCamera: CameraMotion;
  onSelectCamera: (cam: CameraMotion) => void;
  aspectRatio: "16:9" | "9:16";
  onAspectRatioChange: (ratio: "16:9" | "9:16") => void;
  onBack: () => void;
  onGenerate: () => void;
  disabled?: boolean;
}

export function WizardStep3({
  selectedCamera,
  onSelectCamera,
  aspectRatio,
  onAspectRatioChange,
  onBack,
  onGenerate,
  disabled = false,
}: WizardStep3Props) {
  const { dict } = useTranslation();

  return (
    <div className="space-y-6 animate-in fade-in-50 duration-300">
      <div className="text-center space-y-1">
        <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-white">
          {dict.wizard.step3Heading}
        </h3>
        <p className="text-xs text-[#6e6e73] dark:text-[#86868b]">
          {dict.wizard.step3Sub}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {CAMERA_MOTION_SPECS.map((motion) => {
          const isSelected = selectedCamera === motion.id;
          const Icon = motion.icon;
          const copy = dict.motions[motion.key];

          return (
            <div
              key={motion.id}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              onClick={() => onSelectCamera(motion.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectCamera(motion.id);
                }
              }}
              className={cn(
                "p-4 rounded-2xl border transition-all cursor-pointer relative flex flex-col justify-between group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0071e3] dark:focus-visible:ring-[#00f3ff]",
                isSelected
                  ? "border-[#0071e3] dark:border-[#00f3ff] bg-[#0071e3]/10 dark:bg-[#00f3ff]/10 shadow-md shadow-[#0071e3]/15 dark:shadow-[#00f3ff]/15 ring-2 ring-[#0071e3] dark:ring-[#00f3ff]"
                  : "border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-white/[0.03] hover:border-black/[0.16] dark:hover:border-white/15"
              )}
            >
              <div className="flex items-start gap-3">
                <div
                  className={cn(
                    "w-8 h-8 rounded-xl flex items-center justify-center shrink-0",
                    isSelected
                      ? "bg-[#0071e3] text-white dark:bg-[#00f3ff] dark:text-black"
                      : "bg-black/[0.06] dark:bg-white/10 text-[#1d1d1f] dark:text-white"
                  )}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <h4 className="text-xs font-semibold text-[#1d1d1f] dark:text-white">
                      {copy.name}
                    </h4>
                    {isSelected && (
                      <CheckCircle2 className="w-4 h-4 text-[#0071e3] dark:text-[#00f3ff]" />
                    )}
                  </div>
                  <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b] leading-relaxed">
                    {copy.desc}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="p-4 rounded-2xl bg-black/[0.02] dark:bg-white/[0.03] border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-4">
        <div>
          <span className="text-xs font-semibold text-[#1d1d1f] dark:text-white">
            {dict.wizard.renderFormatLabel}
          </span>
          <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
            {aspectRatio === "16:9" ? dict.wizard.landscapeDesc : dict.wizard.portraitDesc}
          </p>
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-white dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08]">
          <button
            type="button"
            onClick={() => onAspectRatioChange("16:9")}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer",
              aspectRatio === "16:9"
                ? "bg-[#0071e3] text-white dark:bg-[#00f3ff] dark:text-black shadow-xs"
                : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
            )}
          >
            <Monitor className="w-3.5 h-3.5" /> 16:9
          </button>
          <button
            type="button"
            onClick={() => onAspectRatioChange("9:16")}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer",
              aspectRatio === "9:16"
                ? "bg-[#0071e3] text-white dark:bg-[#00f3ff] dark:text-black shadow-xs"
                : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
            )}
          >
            <Smartphone className="w-3.5 h-3.5" /> 9:16
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={onBack}
          className="apple-button-secondary px-4 py-2 text-xs flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{dict.wizard.back}</span>
        </button>

        <button
          type="button"
          onClick={onGenerate}
          disabled={disabled}
          className="apple-button-primary px-6 py-2.5 text-xs font-semibold flex items-center gap-2 cursor-pointer shadow-lg shadow-[#0071e3]/20 dark:shadow-[#00f3ff]/20"
        >
          <OrbitFlowIcon size={15} />
          <span>{dict.wizard.startRenderButton}</span>
        </button>
      </div>
    </div>
  );
}
