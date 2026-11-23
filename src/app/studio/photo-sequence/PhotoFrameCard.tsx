"use client";

import React, { useEffect, useState } from "react";
import { Upload, ArrowLeft, ArrowRight, Trash2, Loader2, Image as ImageIcon } from "lucide-react";
import { useTranslation, interpolateTranslation } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";
import type { PhotoSequenceItem } from "../PhotoSequenceWorkspace";

interface PhotoFrameCardProps {
  photo: PhotoSequenceItem;
  index: number;
  totalPhotos: number;
  aspectRatio: "16:9" | "9:16";
  isGenerating: boolean;
  onMovePhoto: (index: number, direction: "left" | "right") => void;
  onRemovePhoto: (index: number) => void;
  onTitleChange: (index: number, newTitle: string) => void;
}

export function PhotoFrameCard({
  photo,
  index,
  totalPhotos,
  aspectRatio,
  isGenerating,
  onMovePhoto,
  onRemovePhoto,
  onTitleChange,
}: PhotoFrameCardProps) {
  const { dict } = useTranslation();
  const [useFallback, setUseFallback] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setUseFallback(false);
    setImgFailed(false);
  }, [photo.url, photo.localPreviewUrl]);

  const activeSrc = useFallback
    ? photo.localPreviewUrl || ""
    : photo.url || photo.localPreviewUrl || "";

  const handleImageError = () => {
    if (!useFallback && photo.localPreviewUrl && photo.localPreviewUrl !== photo.url) {
      setUseFallback(true);
    } else {
      setImgFailed(true);
    }
  };

  return (
    <div className="group relative rounded-2xl border border-black/[0.08] dark:border-white/10 bg-white dark:bg-[#121214] p-3 shadow-sm hover:shadow-md transition-all flex flex-col justify-between">
      <div className="flex items-center justify-between mb-2">
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#0071e3]/10 dark:bg-white/[0.06] text-[11px] font-mono font-semibold text-[#0071e3] dark:text-[#00f3ff]">
          {interpolateTranslation(dict.photoCard.frameLabel, { index: index + 1 })}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onMovePhoto(index, "left")}
            disabled={index === 0 || isGenerating}
            className="p-1 rounded-md text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-20 cursor-pointer"
            title={dict.photoCard.moveBack}
            aria-label={dict.photoCard.moveBack}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onMovePhoto(index, "right")}
            disabled={index === totalPhotos - 1 || isGenerating}
            className="p-1 rounded-md text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-20 cursor-pointer"
            title={dict.photoCard.moveForward}
            aria-label={dict.photoCard.moveForward}
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onRemovePhoto(index)}
            disabled={isGenerating}
            className="p-1 rounded-md text-[#6e6e73] dark:text-[#86868b] hover:text-red-600 dark:hover:text-[#ff453a] hover:bg-red-500/10 disabled:opacity-20 cursor-pointer transition-colors"
            title={dict.photoCard.removePhoto}
            aria-label={dict.photoCard.removePhoto}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div
        className={cn(
          "relative w-full rounded-xl overflow-hidden bg-black/5 dark:bg-white/5 border border-black/[0.06] dark:border-white/[0.08] mb-3 flex items-center justify-center",
          aspectRatio === "16:9" ? "aspect-video" : "aspect-[9/16]"
        )}
      >
        {!activeSrc || imgFailed ? (
          <ImageIcon className="w-6 h-6 text-[#6e6e73] dark:text-[#86868b]" />
        ) : (
          <img
            src={activeSrc}
            alt={photo.title}
            onError={handleImageError}
            className="w-full h-full object-cover"
          />
        )}
      </div>

      <input
        type="text"
        aria-label={dict.photoCard.captionPlaceholder}
        value={photo.title}
        maxLength={200}
        onChange={(e) => onTitleChange(index, e.target.value)}
        disabled={isGenerating}
        placeholder={dict.photoCard.captionPlaceholder}
        className="w-full h-8 px-2.5 rounded-lg bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.08] dark:border-white/[0.08] text-xs text-[#1d1d1f] dark:text-white placeholder:text-[#6e6e73] dark:placeholder:text-[#86868b] focus:outline-none focus:ring-1 focus:ring-[#0071e3] dark:focus:ring-[#00f3ff]"
      />
    </div>
  );
}

interface PhotoUploadDropzoneCardProps {
  isUploading: boolean;
  isGenerating: boolean;
  onTriggerFileSelect: () => void;
}

export function PhotoUploadDropzoneCard({
  isUploading,
  isGenerating,
  onTriggerFileSelect,
}: PhotoUploadDropzoneCardProps) {
  const { dict } = useTranslation();
  const isDisabled = isUploading || isGenerating;

  return (
    <div
      role="button"
      tabIndex={isDisabled ? -1 : 0}
      aria-disabled={isDisabled}
      aria-label={dict.photoCard.addPhotosTitle}
      onClick={() => !isDisabled && onTriggerFileSelect()}
      onKeyDown={(e) => {
        if (!isDisabled && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onTriggerFileSelect();
        }
      }}
      className={cn(
        "rounded-2xl border-2 border-dashed transition-all flex flex-col items-center justify-center p-6 text-center cursor-pointer min-h-[220px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0071e3] dark:focus-visible:ring-[#00f3ff]",
        isUploading
          ? "border-[#0071e3] bg-[#0071e3]/5 dark:border-[#00f3ff] dark:bg-[#00f3ff]/5"
          : "border-black/[0.14] dark:border-white/[0.14] hover:border-[#0071e3] dark:hover:border-[#00f3ff] bg-black/[0.015] dark:bg-white/[0.02] hover:bg-[#0071e3]/5 dark:hover:bg-[#00f3ff]/5"
      )}
    >
      {isUploading ? (
        <div className="space-y-2 flex flex-col items-center">
          <Loader2 className="w-7 h-7 text-[#0071e3] dark:text-[#00f3ff] animate-spin" />
          <span className="text-xs font-semibold text-[#0071e3] dark:text-[#00f3ff]">
            {dict.photoCard.uploadingText}
          </span>
        </div>
      ) : (
        <div className="space-y-2 flex flex-col items-center">
          <div className="w-10 h-10 rounded-2xl bg-[#0071e3]/10 dark:bg-white/[0.06] flex items-center justify-center text-[#0071e3] dark:text-[#00f3ff]">
            <Upload className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-[#1d1d1f] dark:text-white">
              {dict.photoCard.addPhotosTitle}
            </p>
            <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
              {dict.photoCard.dragOrClick}
            </p>
            <p className="text-[10px] text-[#6e6e73] dark:text-[#86868b]">
              {dict.photoCard.fileFormatsHint}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
