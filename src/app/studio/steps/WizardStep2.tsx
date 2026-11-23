"use client";

import React from "react";
import { ArtStylePreset } from "@/lib/types/studio";
import {
  Sparkle,
  Camera,
  Film,
  Sparkles,
  Compass,
  Layers,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  type LucideIcon,
} from "lucide-react";
import { useTranslation } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

type StyleDictKey =
  | "appleMinimalist"
  | "hyperRealistic"
  | "luxuryEditorial"
  | "cyberpunkNeon"
  | "cinematicScifi"
  | "organicNature";

interface ArtStyleSpec {
  id: ArtStylePreset;
  key: StyleDictKey;
  icon: LucideIcon;
  color: string;
}

const ART_STYLE_SPECS: ArtStyleSpec[] = [
  { id: "minimalist-apple", key: "appleMinimalist", icon: Sparkle, color: "from-[#0071e3] to-[#2997ff]" },
  { id: "hyper-realistic", key: "hyperRealistic", icon: Camera, color: "from-[#5e5ce6] to-[#af52de]" },
  { id: "luxury-editorial", key: "luxuryEditorial", icon: Film, color: "from-[#ff9f0a] to-[#ff453a]" },
  { id: "cyberpunk-neon", key: "cyberpunkNeon", icon: Sparkles, color: "from-[#ff2d55] to-[#af52de]" },
  { id: "cinematic-scifi", key: "cinematicScifi", icon: Compass, color: "from-[#0071e3] to-[#64d2ff]" },
  { id: "organic-nature", key: "organicNature", icon: Layers, color: "from-[#30d158] to-[#0071e3]" },
];

interface WizardStep2Props {
  selectedStyle: ArtStylePreset;
  onSelectStyle: (style: ArtStylePreset) => void;
  onBack: () => void;
  onNext: () => void;
}

export function WizardStep2({
  selectedStyle,
  onSelectStyle,
  onBack,
  onNext,
}: WizardStep2Props) {
  const { dict } = useTranslation();

  return (
    <div className="space-y-6 animate-in fade-in-50 duration-300">
      <div className="text-center space-y-1">
        <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-white">
          {dict.wizard.step2Heading}
        </h3>
        <p className="text-xs text-[#6e6e73] dark:text-[#86868b]">
          {dict.wizard.step2Sub}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
        {ART_STYLE_SPECS.map((style) => {
          const isSelected = selectedStyle === style.id;
          const Icon = style.icon;
          const copy = dict.styles[style.key];

          return (
            <div
              key={style.id}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              onClick={() => onSelectStyle(style.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectStyle(style.id);
                }
              }}
              className={cn(
                "p-4 rounded-2xl border transition-all cursor-pointer relative flex flex-col justify-between group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0071e3] dark:focus-visible:ring-[#00f3ff]",
                isSelected
                  ? "border-[#0071e3] dark:border-[#00f3ff] bg-[#0071e3]/10 dark:bg-[#00f3ff]/10 shadow-md shadow-[#0071e3]/15 dark:shadow-[#00f3ff]/15 ring-2 ring-[#0071e3] dark:ring-[#00f3ff]"
                  : "border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-white/[0.03] hover:border-black/[0.16] dark:hover:border-white/15"
              )}
            >
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <div
                    className={cn(
                      "w-8 h-8 rounded-xl bg-gradient-to-tr flex items-center justify-center text-white shadow-sm",
                      style.color
                    )}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  {isSelected && (
                    <CheckCircle2 className="w-4 h-4 text-[#0071e3] dark:text-[#00f3ff]" />
                  )}
                </div>
                <h4 className="text-xs font-semibold text-[#1d1d1f] dark:text-white mb-1">
                  {copy.name}
                </h4>
                <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b] leading-relaxed">
                  {copy.desc}
                </p>
              </div>
            </div>
          );
        })}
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
          onClick={onNext}
          className="apple-button-primary px-5 py-2.5 text-xs font-semibold flex items-center gap-2 cursor-pointer"
        >
          <span>{dict.wizard.nextToCamera}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
