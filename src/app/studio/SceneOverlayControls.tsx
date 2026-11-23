"use client";

import React, { useState } from "react";
import { SceneMedia } from "@/lib/engine/types";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import {
  Tag,
  Link as LinkIcon,
  Clock,
  Image as ImageIcon,
  X,
} from "lucide-react";
import { useTranslation, interpolateTranslation } from "@/lib/i18n/context";

interface SceneOverlayControlsProps {
  activeScene: SceneMedia;
  selectedSceneIndex: number;
  totalScenes: number;
  onUpdateField: <K extends keyof SceneMedia>(field: K, value: SceneMedia[K]) => void;
  onUpdateScene: (scene: SceneMedia) => void;
}

export function SceneOverlayControls({
  activeScene,
  selectedSceneIndex,
  totalScenes,
  onUpdateField,
  onUpdateScene,
}: SceneOverlayControlsProps) {
  const [newTagInput, setNewTagInput] = useState("");
  const { dict } = useTranslation();

  const currentCtaText = activeScene.cta?.text ?? activeScene.ctaText ?? "";
  const currentCtaUrl = activeScene.cta?.url ?? activeScene.ctaUrl ?? "";

  const handleCtaChange = (newText: string, newUrl: string) => {
    onUpdateScene({
      ...activeScene,
      cta: { text: newText, url: newUrl },
      ctaText: newText,
      ctaUrl: newUrl,
    });
  };

  const handleAddTag = () => {
    if (!newTagInput.trim()) return;
    const currentTags = activeScene.tags || [];
    const formatted = newTagInput.trim().toUpperCase();
    if (!currentTags.includes(formatted)) {
      onUpdateField("tags", [...currentTags, formatted]);
    }
    setNewTagInput("");
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const currentTags = activeScene.tags || [];
    onUpdateField(
      "tags",
      currentTags.filter((item) => item !== tagToRemove)
    );
  };

  return (
    <div className="space-y-3.5 pt-3 border-t border-black/[0.08] dark:border-white/[0.08] animate-in fade-in duration-200">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-[#0071e3] dark:text-[#00f3ff] font-mono">
          {dict.studio.editingScene} •{" "}
          {interpolateTranslation(dict.studio.sceneCounter, {
            current: selectedSceneIndex + 1,
            total: totalScenes,
          })}
        </span>
      </div>

      <div className="space-y-1">
        <label className="text-[11px] font-medium text-[#6e6e73] dark:text-[#86868b]">
          {dict.studio.kickerTag}
        </label>
        <Input
          value={activeScene.subtitle || ""}
          onChange={(e) => onUpdateField("subtitle", e.target.value)}
          placeholder={dict.studio.kickerPlaceholder}
          className="h-8.5 text-xs uppercase rounded-xl bg-white dark:bg-black/50 border-black/[0.08] dark:border-white/10 text-[#1d1d1f] dark:text-white focus-visible:ring-[#0071e3] dark:focus-visible:ring-[#00f3ff]"
        />
      </div>

      <div className="space-y-1">
        <label className="text-[11px] font-medium text-[#6e6e73] dark:text-[#86868b]">
          {dict.studio.headlineTitle}
        </label>
        <Input
          value={activeScene.title}
          onChange={(e) => onUpdateField("title", e.target.value)}
          placeholder={dict.studio.headlinePlaceholder}
          className="h-8.5 text-xs rounded-xl bg-white dark:bg-black/50 border-black/[0.08] dark:border-white/10 text-[#1d1d1f] dark:text-white focus-visible:ring-[#0071e3] dark:focus-visible:ring-[#00f3ff]"
        />
      </div>

      <div className="space-y-1">
        <label className="text-[11px] font-medium text-[#6e6e73] dark:text-[#86868b]">
          {dict.studio.bodyDesc}
        </label>
        <Textarea
          value={activeScene.description || ""}
          onChange={(e) => onUpdateField("description", e.target.value)}
          placeholder={dict.studio.bodyPlaceholder}
          className="min-h-[65px] text-xs rounded-xl bg-white dark:bg-black/50 border-black/[0.08] dark:border-white/10 text-[#1d1d1f] dark:text-white focus-visible:ring-[#0071e3] dark:focus-visible:ring-[#00f3ff]"
        />
      </div>

      <div className="space-y-1.5">
        <label className="text-[11px] font-medium text-[#6e6e73] dark:text-[#86868b] flex items-center gap-1.5">
          <Tag className="h-3 w-3 text-[#0071e3] dark:text-[#00f3ff]" />
          <span>{dict.studio.featureTagPills}</span>
        </label>

        <div className="flex flex-wrap gap-1.5 mb-1.5">
          {(activeScene.tags || []).map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-full bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/10 px-2.5 py-0.5 text-[10px] font-mono text-[#0071e3] dark:text-[#00f3ff]"
            >
              {tag}
              <button
                type="button"
                onClick={() => handleRemoveTag(tag)}
                className="hover:text-[#1d1d1f] dark:hover:text-white rounded-full cursor-pointer"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </span>
          ))}
        </div>

        <div className="flex gap-2">
          <Input
            value={newTagInput}
            onChange={(e) => setNewTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddTag();
              }
            }}
            placeholder={dict.studio.addTagPlaceholder}
            className="h-8 text-xs flex-1 rounded-xl bg-white dark:bg-black/50 border-black/[0.08] dark:border-white/10 text-[#1d1d1f] dark:text-white"
          />
          <button
            type="button"
            onClick={handleAddTag}
            className="apple-button-secondary px-3 h-8 text-xs cursor-pointer"
          >
            {dict.studio.addTagBtn}
          </button>
        </div>
      </div>

      <div className="space-y-2 pt-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[#6e6e73] dark:text-[#86868b] flex items-center gap-1.5 text-[11px]">
            <Clock className="h-3 w-3 text-[#0071e3] dark:text-[#00f3ff]" />
            <span>{dict.studio.lingerFactor}</span>
          </span>
          <span className="font-mono text-[#0071e3] dark:text-[#00f3ff] font-semibold text-xs">
            {Math.round((activeScene.lingerFactor ?? 0.5) * 100)}%
          </span>
        </div>
        <Slider
          value={[activeScene.lingerFactor ?? 0.5]}
          min={0}
          max={0.9}
          step={0.05}
          onValueChange={([val]) => onUpdateField("lingerFactor", val)}
        />
      </div>

      <div className="space-y-1.5 pt-2 border-t border-black/[0.08] dark:border-white/[0.08]">
        <label className="text-[11px] font-medium text-[#6e6e73] dark:text-[#86868b] flex items-center gap-1.5">
          <LinkIcon className="h-3 w-3 text-[#0071e3] dark:text-[#00f3ff]" />
          <span>{dict.studio.ctaOptionalLabel}</span>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <Input
            value={currentCtaText}
            onChange={(e) => handleCtaChange(e.target.value, currentCtaUrl || "https://orbitflow.studio")}
            placeholder={dict.studio.ctaButtonPlaceholder}
            className="h-8 text-xs rounded-xl bg-white dark:bg-black/50 border-black/[0.08] dark:border-white/10 text-[#1d1d1f] dark:text-white"
          />
          <Input
            value={currentCtaUrl}
            onChange={(e) => handleCtaChange(currentCtaText || dict.studio.ctaDefaultLabel, e.target.value)}
            placeholder="https://..."
            className="h-8 text-xs rounded-xl bg-white dark:bg-black/50 border-black/[0.08] dark:border-white/10 text-[#1d1d1f] dark:text-white"
          />
        </div>
      </div>

      <div className="space-y-1 pt-2 border-t border-black/[0.08] dark:border-white/[0.08]">
        <label className="text-[11px] font-medium text-[#6e6e73] dark:text-[#86868b] flex items-center gap-1.5">
          <ImageIcon className="h-3 w-3 text-[#0071e3] dark:text-[#00f3ff]" />
          <span>{dict.studio.stillPosterUrlLabel}</span>
        </label>
        <Input
          value={activeScene.stillPosterUrl || ""}
          onChange={(e) => onUpdateField("stillPosterUrl", e.target.value)}
          placeholder="https://..."
          className="h-8 text-xs font-mono text-[11px] rounded-xl bg-white dark:bg-black/50 border-black/[0.08] dark:border-white/10 text-[#1d1d1f] dark:text-white"
        />
      </div>
    </div>
  );
}
