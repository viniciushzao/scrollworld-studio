"use client";

import React from "react";
import { SceneMedia } from "@/lib/engine/types";
import { Plus, Trash2, ChevronUp, ChevronDown, Layers } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTranslation, interpolateTranslation } from "@/lib/i18n/context";
import { SceneOverlayControls } from "./SceneOverlayControls";

interface SceneEditorProps {
  scenes: SceneMedia[];
  selectedSceneIndex: number;
  onSelectScene: (index: number) => void;
  onUpdateScenes: (scenes: SceneMedia[]) => void;
}

export function SceneEditor({
  scenes,
  selectedSceneIndex,
  onSelectScene,
  onUpdateScenes,
}: SceneEditorProps) {
  const { dict } = useTranslation();
  const activeScene = scenes[selectedSceneIndex] || scenes[0];

  const handleUpdateField = <K extends keyof SceneMedia>(field: K, value: SceneMedia[K]) => {
    const updated = scenes.map((s, idx) => (idx === selectedSceneIndex ? { ...s, [field]: value } : s));
    onUpdateScenes(updated);
  };

  const handleUpdateScene = (updatedScene: SceneMedia) => {
    const updated = scenes.map((s, idx) => (idx === selectedSceneIndex ? updatedScene : s));
    onUpdateScenes(updated);
  };

  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    const updated = scenes.map((s) => ({ ...s }));
    const temp = updated[index - 1];
    updated[index - 1] = updated[index];
    updated[index] = temp;
    updated.forEach((s, idx) => { s.index = idx; });
    onUpdateScenes(updated);
    onSelectScene(index - 1);
  };

  const handleMoveDown = (index: number) => {
    if (index === scenes.length - 1) return;
    const updated = scenes.map((s) => ({ ...s }));
    const temp = updated[index + 1];
    updated[index + 1] = updated[index];
    updated[index] = temp;
    updated.forEach((s, idx) => { s.index = idx; });
    onUpdateScenes(updated);
    onSelectScene(index + 1);
  };

  const handleDeleteScene = (index: number) => {
    if (scenes.length <= 1) return;
    const updated = scenes.filter((_, idx) => idx !== index).map((s, idx) => ({ ...s, index: idx }));
    onUpdateScenes(updated);
    onSelectScene(Math.max(0, index - 1));
  };

  const handleAddScene = () => {
    const prevScene = scenes[scenes.length - 1];
    const newScene: SceneMedia = {
      id: `scene-${Date.now()}`,
      index: scenes.length,
      title: interpolateTranslation(dict.studio.newSceneTitle, { index: scenes.length + 1 }),
      subtitle: dict.studio.newSceneSubtitle,
      description: dict.studio.newSceneDesc,
      tags: ["4K"],
      lingerFactor: 0.5,
      stillPosterUrl:
        prevScene?.stillPosterUrl ||
        "https://images.unsplash.com/photo-1617814076367-b759c7d7e738?q=80&w=2000&auto=format&fit=crop",
      videoDesktopUrl:
        prevScene?.videoDesktopUrl ||
        "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
    };
    const updated = [...scenes, newScene];
    onUpdateScenes(updated);
    onSelectScene(updated.length - 1);
  };

  return (
    <div className="flex flex-col h-full bg-white/95 dark:bg-[#0c0c0e]/95 backdrop-blur-2xl border-r border-black/[0.08] dark:border-white/[0.08] overflow-hidden text-foreground transition-colors duration-200">
      <div className="p-3.5 border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#0071e3] dark:text-[#00f3ff]" />
          <h2 className="text-xs font-semibold tracking-tight text-[#1d1d1f] dark:text-white">
            {dict.studio.scenesSequence}
          </h2>
          <span className="text-[10px] font-mono text-[#0071e3] dark:text-[#00f3ff] bg-[#0071e3]/10 dark:bg-[#00f3ff]/10 border border-[#0071e3]/25 dark:border-[#00f3ff]/25 px-2 py-0.5 rounded-full font-medium">
            {scenes.length}
          </span>
        </div>
        <button
          type="button"
          onClick={handleAddScene}
          className="apple-button-secondary px-3 py-1 text-xs flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{dict.studio.addScene}</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        <div className="space-y-2">
          <label className="text-[11px] font-medium text-[#6e6e73] dark:text-[#86868b] uppercase tracking-wider">
            {dict.studio.sequenceHierarchy}
          </label>
          <div className="space-y-2">
            {scenes.map((scene, idx) => {
              const isSelected = idx === selectedSceneIndex;
              return (
                <div
                  key={scene.id || idx}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectScene(idx)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectScene(idx);
                    }
                  }}
                  className={cn(
                    "flex items-center gap-3 p-2.5 rounded-2xl border transition-all cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0071e3] dark:focus-visible:ring-[#00f3ff]",
                    isSelected
                      ? "border-[#0071e3] dark:border-[#00f3ff] bg-[#0071e3]/10 dark:bg-[#00f3ff]/10 shadow-md shadow-[#0071e3]/15 dark:shadow-[#00f3ff]/15 ring-1 ring-[#0071e3] dark:ring-[#00f3ff]"
                      : "border-black/[0.08] dark:border-white/[0.06] bg-black/[0.02] dark:bg-white/[0.03] hover:border-black/[0.14] dark:hover:border-white/15 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                  )}
                >
                  <div className="relative h-11 w-[60px] rounded-xl overflow-hidden bg-black/10 dark:bg-black shrink-0 border border-black/[0.08] dark:border-white/10 flex items-center justify-center">
                    {scene.stillPosterUrl ? (
                      <img
                        src={scene.stillPosterUrl}
                        alt={scene.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Layers className="h-4 w-4 text-[#6e6e73] dark:text-[#86868b]" />
                    )}
                    <div className="absolute top-1 left-1 rounded-full bg-black/80 px-1.5 py-0.2 text-[9px] font-mono text-white">
                      {idx + 1}
                    </div>
                  </div>

                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-[#1d1d1f] dark:text-white tracking-tight truncate">
                      {scene.title}
                    </p>
                    <p className="text-[10px] text-[#6e6e73] dark:text-[#86868b] truncate">
                      {scene.subtitle || dict.studio.noSubtitle}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                    <button
                      type="button"
                      title={dict.studio.moveUp}
                      aria-label={dict.studio.moveUp}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMoveUp(idx);
                      }}
                      disabled={idx === 0}
                      className="p-1 rounded-md hover:bg-black/10 dark:hover:bg-white/10 text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white disabled:opacity-30 cursor-pointer"
                    >
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title={dict.studio.moveDown}
                      aria-label={dict.studio.moveDown}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMoveDown(idx);
                      }}
                      disabled={idx === scenes.length - 1}
                      className="p-1 rounded-md hover:bg-black/10 dark:hover:bg-white/10 text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white disabled:opacity-30 cursor-pointer"
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title={dict.studio.deleteScene}
                      aria-label={dict.studio.deleteScene}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteScene(idx);
                      }}
                      disabled={scenes.length <= 1}
                      className="p-1 rounded-md hover:bg-red-500/20 text-[#6e6e73] dark:text-[#86868b] hover:text-red-600 dark:hover:text-[#ff453a] disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {activeScene && (
          <SceneOverlayControls
            activeScene={activeScene}
            selectedSceneIndex={selectedSceneIndex}
            totalScenes={scenes.length}
            onUpdateField={handleUpdateField}
            onUpdateScene={handleUpdateScene}
          />
        )}
      </div>
    </div>
  );
}
