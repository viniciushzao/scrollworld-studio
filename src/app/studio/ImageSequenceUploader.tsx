"use client";

import React, { useEffect, useRef, useState } from "react";
import { Upload, X, ArrowRight, ArrowLeft, AlertTriangle, Clock, Smartphone, Monitor, Image as ImageIcon } from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { Badge } from "@/components/ui/badge";
import { useTranslation, interpolateTranslation } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

export interface UploadedImageItem {
  id: string;
  name: string;
  url: string;
  localPreviewUrl?: string;
  width: number;
  height: number;
  aspectRatio: number;
  needsCrop?: boolean;
  message?: string;
  sizeBytes: number;
}

interface UploadedApiItem { name?: string; url?: string; width?: number; height?: number; needsCrop?: boolean; message?: string; sizeBytes?: number; }
interface UploadApiResponse { success?: boolean; message?: string; error?: string; data?: UploadedApiItem | UploadedApiItem[]; }

interface ImageSequenceUploaderProps {
  aspectRatio: "16:9" | "9:16";
  onAspectRatioChange: (ratio: "16:9" | "9:16") => void;
  images: UploadedImageItem[];
  onImagesChange: (images: UploadedImageItem[]) => void;
  disabled?: boolean;
}

function revokeObjectUrl(url?: string, registry?: Set<string>): void {
  if (!url || !url.startsWith("blob:")) return;
  if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(url);
  registry?.delete(url);
}

export function ImageSequenceUploader({
  aspectRatio,
  onAspectRatioChange,
  images,
  onImagesChange,
  disabled = false,
}: ImageSequenceUploaderProps) {
  const { dict } = useTranslation();
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [fallbackIds, setFallbackIds] = useState<Record<string, boolean>>({});
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadingRef = useRef(false);
  const createdBlobsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const blobs = createdBlobsRef.current;
    return () => {
      for (const blobUrl of blobs) revokeObjectUrl(blobUrl);
      blobs.clear();
    };
  }, []);

  const imageCount = images.length;
  const connectorCount = Math.max(0, imageCount - 1);
  const totalCostUsd = (imageCount >= 2 ? connectorCount * 3.49 : 0).toFixed(2);
  const estimatedMinutes = ((connectorCount * 45) / 60).toFixed(1);

  const processFiles = async (files: File[]) => {
    if (disabled || uploadingRef.current || isUploading) return;
    setUploadError(null);
    const availableSlots = 6 - images.length;
    if (availableSlots <= 0) { setUploadError(dict.uploader.maxImagesError); return; }

    const filesToUpload = files.slice(0, availableSlots);
    if (filesToUpload.length === 0) return;

    const localPreviews = filesToUpload.map((file) => {
      if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return "";
      const blobUrl = URL.createObjectURL(file);
      createdBlobsRef.current.add(blobUrl);
      return blobUrl;
    });

    uploadingRef.current = true;
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("aspectRatio", aspectRatio);
      for (const f of filesToUpload) formData.append("files", f);

      const res = await fetch("/api/upload", { method: "POST", body: formData });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
        throw new Error(errJson.message || errJson.error || dict.uploader.processFailed);
      }

      const json = (await res.json()) as UploadApiResponse;
      if (!json.success || !json.data) throw new Error(json.message || json.error || dict.uploader.processFailed);

      const uploadedList = Array.isArray(json.data) ? json.data : [json.data];
      const fallbackRatio = aspectRatio === "16:9" ? 16 / 9 : 9 / 16;
      const newItems: UploadedImageItem[] = uploadedList.map((item, idx) => {
        const width = typeof item.width === "number" && item.width > 0 ? item.width : 0;
        const height = typeof item.height === "number" && item.height > 0 ? item.height : 0;
        const remoteUrl = typeof item.url === "string" ? item.url : "";
        const localUrl = localPreviews[idx] || undefined;
        return {
          id: `img_${Date.now()}_${idx}`,
          name: item.name || filesToUpload[idx]?.name || `frame-${images.length + idx + 1}`,
          url: remoteUrl || localUrl || "",
          localPreviewUrl: localUrl,
          width,
          height,
          aspectRatio: height > 0 && width > 0 ? width / height : fallbackRatio,
          needsCrop: item.needsCrop,
          message: item.message,
          sizeBytes: typeof item.sizeBytes === "number" ? item.sizeBytes : filesToUpload[idx]?.size || 0,
        };
      });
      onImagesChange([...images, ...newItems]);
    } catch (err: unknown) {
      for (const previewUrl of localPreviews) revokeObjectUrl(previewUrl, createdBlobsRef.current);
      setUploadError(err instanceof Error ? err.message : dict.uploader.uploadError);
    } finally {
      uploadingRef.current = false;
      setIsUploading(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    await processFiles(Array.from(files));
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    if (disabled || uploadingRef.current || isUploading) return;
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) await processFiles(files);
  };

  const handleRemove = (index: number) => {
    revokeObjectUrl(images[index]?.localPreviewUrl, createdBlobsRef.current);
    onImagesChange(images.filter((_, i) => i !== index));
  };

  const handleMove = (index: number, direction: "left" | "right") => {
    const targetIndex = direction === "left" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= images.length) return;
    const updated = [...images];
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;
    onImagesChange(updated);
  };

  const slotAspectClass = aspectRatio === "16:9" ? "aspect-video" : "aspect-[9/16]";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-black/[0.03] dark:bg-white/[0.03] border border-black/[0.08] dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm text-[#1d1d1f] dark:text-white">{dict.uploader.aspectRatioTitle}</span>
            <Badge variant="outline" className="text-xs bg-white dark:bg-black/40 border-black/[0.1] dark:border-white/[0.12] text-[#1d1d1f] dark:text-white">
              {aspectRatio === "16:9" ? dict.uploader.desktopResolution : dict.uploader.mobileResolution}
            </Badge>
          </div>
          <p className="text-xs text-[#6e6e73] dark:text-[#86868b] mt-0.5">{dict.uploader.aspectRatioDesc}</p>
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-white dark:bg-black/40 border border-black/[0.08] dark:border-white/[0.08] shadow-xs">
          <button
            type="button"
            onClick={() => onAspectRatioChange("16:9")}
            disabled={disabled}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer",
              aspectRatio === "16:9" ? "bg-[#0071e3] text-white dark:bg-[#00f3ff] dark:text-black shadow-xs" : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
            )}
          >
            <Monitor className="w-3.5 h-3.5" /> {dict.uploader.desktopLabel}
          </button>
          <button
            type="button"
            onClick={() => onAspectRatioChange("9:16")}
            disabled={disabled}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer",
              aspectRatio === "9:16" ? "bg-[#0071e3] text-white dark:bg-[#00f3ff] dark:text-black shadow-xs" : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
            )}
          >
            <Smartphone className="w-3.5 h-3.5" /> {dict.uploader.mobileLabel}
          </button>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#86868b] px-1">
          <span>{interpolateTranslation(dict.uploader.sequenceCounter, { count: imageCount })}</span>
          <span className="font-medium text-[#1d1d1f] dark:text-white">
            {imageCount < 2 ? (
              <span className="text-amber-700 dark:text-amber-400 font-medium">{dict.uploader.minImages}</span>
            ) : (
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                ✓ {connectorCount} {connectorCount === 1 ? dict.uploader.transitionSingular : dict.uploader.transitionPlural}
              </span>
            )}
          </span>
        </div>

        <div onDragOver={(e) => e.preventDefault()} onDrop={handleDrop} className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, idx) => {
            const item = images[idx];
            const isFilled = Boolean(item);
            const isNextSlot = idx === images.length;
            const canClickSlot = !isFilled && isNextSlot && !disabled && !isUploading;
            const activeSrc = item ? (fallbackIds[item.id] ? item.localPreviewUrl || "" : item.url || item.localPreviewUrl || "") : "";
            const showPlaceholder = Boolean(item && (!activeSrc || failedIds[item.id]));

            return (
              <div key={item?.id || idx} className="relative group flex flex-col">
                <div
                  role={canClickSlot ? "button" : undefined}
                  tabIndex={canClickSlot ? 0 : undefined}
                  aria-label={canClickSlot ? interpolateTranslation(dict.uploader.addSlot, { index: idx + 1 }) : undefined}
                  onClick={() => canClickSlot && fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (canClickSlot && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={cn(
                    "relative w-full rounded-xl border transition-all overflow-hidden flex flex-col items-center justify-center",
                    slotAspectClass,
                    isFilled
                      ? "border-black/[0.1] dark:border-white/10 shadow-xs bg-black/5 dark:bg-white/5"
                      : isNextSlot
                      ? "border-dashed border-[#0071e3]/50 dark:border-[#00f3ff]/50 bg-[#0071e3]/5 dark:bg-[#00f3ff]/5 hover:border-[#0071e3] dark:hover:border-[#00f3ff] cursor-pointer"
                      : "border-dashed border-black/[0.1] dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] opacity-55"
                  )}
                >
                  {isFilled && item ? (
                    <>
                      {showPlaceholder ? (
                        <ImageIcon className="w-5 h-5 text-[#6e6e73] dark:text-[#86868b]" />
                      ) : (
                        <img
                          src={activeSrc}
                          alt={item.name}
                          onError={() => {
                            if (!fallbackIds[item.id] && item.localPreviewUrl && item.localPreviewUrl !== item.url) {
                              setFallbackIds((prev) => ({ ...prev, [item.id]: true }));
                            } else {
                              setFailedIds((prev) => ({ ...prev, [item.id]: true }));
                            }
                          }}
                          className="w-full h-full object-cover"
                        />
                      )}
                      <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-md text-[10px] font-bold text-white shadow-xs">#{idx + 1}</div>
                      {!disabled && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleRemove(idx); }}
                          className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-black/75 hover:bg-red-600 text-white flex items-center justify-center transition-colors shadow-xs cursor-pointer"
                          title={dict.uploader.removeTitle}
                          aria-label={dict.uploader.removeTitle}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                      {!disabled && images.length > 1 && (
                        <div className="absolute bottom-1.5 left-1.5 right-1.5 flex justify-between gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button type="button" disabled={idx === 0} onClick={(e) => { e.stopPropagation(); handleMove(idx, "left"); }} className="p-1 rounded bg-black/75 text-white hover:bg-black disabled:opacity-30 disabled:pointer-events-none cursor-pointer">
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          <button type="button" disabled={idx === images.length - 1} onClick={(e) => { e.stopPropagation(); handleMove(idx, "right"); }} className="p-1 rounded bg-black/75 text-white hover:bg-black disabled:opacity-30 disabled:pointer-events-none cursor-pointer">
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </>
                  ) : isNextSlot ? (
                    <div className="p-3 text-center flex flex-col items-center">
                      <Upload className="w-4 h-4 text-[#0071e3] dark:text-[#00f3ff] mb-1" />
                      <span className="text-[11px] font-medium text-[#1d1d1f] dark:text-white">{interpolateTranslation(dict.uploader.addSlot, { index: idx + 1 })}</span>
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#6e6e73] dark:text-[#86868b] font-mono">#{idx + 1}</div>
                  )}
                </div>
                {isFilled && item.width > 0 && item.height > 0 && (
                  <div className="mt-1 text-[10px] text-[#6e6e73] dark:text-[#86868b] truncate px-0.5">{item.width}×{item.height}</div>
                )}
              </div>
            );
          })}
        </div>

        <input ref={fileInputRef} type="file" accept=".png,.jpg,.jpeg,.webp" multiple onChange={handleFileSelect} className="hidden" disabled={disabled || isUploading || images.length >= 6} />
      </div>

      {uploadError && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 text-red-700 dark:text-[#ff453a] text-xs border border-red-500/20">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      <div className="rounded-2xl p-4 bg-black/[0.03] dark:bg-white/[0.03] border border-black/[0.08] dark:border-white/[0.08] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <OrbitFlowIcon size={16} />
            <span className="text-xs font-semibold text-[#1d1d1f] dark:text-white uppercase tracking-wider">{dict.uploader.summaryTitle}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6e6e73] dark:text-[#86868b]">
            <span><strong>{imageCount}</strong> {imageCount === 1 ? dict.uploader.frameSingular : dict.uploader.framePlural}</span>
            <span>•</span>
            <span><strong>{connectorCount}</strong> {connectorCount === 1 ? dict.uploader.summaryTransitionSingular : dict.uploader.summaryTransitionPlural} (60 FPS)</span>
            <span>•</span>
            <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> ~{connectorCount === 0 ? "0" : estimatedMinutes} min</span>
          </div>
        </div>

        <div className="flex items-baseline gap-2 self-end sm:self-center bg-white dark:bg-black/50 px-4 py-2.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] shadow-xs">
          <span className="text-xs text-[#6e6e73] dark:text-[#86868b]">{dict.uploader.totalInvestment}</span>
          <span className="text-lg font-bold text-[#1d1d1f] dark:text-white tracking-tight">${totalCostUsd}</span>
          <span className="text-[10px] text-[#6e6e73] dark:text-[#86868b]">USD</span>
        </div>
      </div>
    </div>
  );
}
