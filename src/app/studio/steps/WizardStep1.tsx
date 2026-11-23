"use client";

import React from "react";
import { ArrowRight, UploadCloud } from "lucide-react";
import { useTranslation } from "@/lib/i18n/context";
import { ImageSequenceUploader, UploadedImageItem } from "../ImageSequenceUploader";

interface WizardStep1Props {
  creationMode: "custom-images";
  onCreationModeChange?: (mode: "custom-images") => void;
  promptDescription?: string;
  onPromptDescriptionChange?: (val: string) => void;
  uploadedImages: UploadedImageItem[];
  onUploadedImagesChange: (imgs: UploadedImageItem[]) => void;
  aspectRatio: "16:9" | "9:16";
  onAspectRatioChange: (ratio: "16:9" | "9:16") => void;
  onNext: () => void;
}

export function WizardStep1({
  uploadedImages,
  onUploadedImagesChange,
  aspectRatio,
  onAspectRatioChange,
  onNext,
}: WizardStep1Props) {
  const { dict } = useTranslation();
  const canProceed = uploadedImages.length >= 2;

  return (
    <div className="space-y-6 animate-in fade-in-50 duration-300">
      <div className="text-center space-y-1">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0071e3]/10 dark:bg-[#00f3ff]/10 text-[#0071e3] dark:text-[#00f3ff] text-xs font-semibold">
          <UploadCloud className="w-3.5 h-3.5" />
          <span>{dict.wizard.step1UploadBadge}</span>
        </div>
        <h3 className="text-base font-semibold text-[#1d1d1f] dark:text-white">
          {dict.wizard.step1UploadTitle}
        </h3>
        <p className="text-xs text-[#6e6e73] dark:text-[#86868b]">
          {dict.wizard.step1UploadDesc}
        </p>
      </div>

      <ImageSequenceUploader
        aspectRatio={aspectRatio}
        onAspectRatioChange={onAspectRatioChange}
        images={uploadedImages}
        onImagesChange={onUploadedImagesChange}
      />

      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={onNext}
          disabled={!canProceed}
          className="apple-button-primary px-5 py-2.5 text-xs font-semibold flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <span>{dict.wizard.nextToStyle}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
