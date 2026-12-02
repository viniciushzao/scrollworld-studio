"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, Coins, Clock } from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { StudioProject, CameraMotion } from "@/lib/types/studio";
import { StudioClient } from "@/lib/api/studio-client";
import { useTranslation, interpolateTranslation } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";
import { PhotoFrameCard, PhotoUploadDropzoneCard } from "./photo-sequence/PhotoFrameCard";
import { PhotoSequenceSettings } from "./photo-sequence/PhotoSequenceSettings";
import { evaluateStudioGenerationGate } from "./photo-sequence/credit-gate";

export interface PhotoSequenceItem {
  id: string;
  url: string;
  localPreviewUrl?: string;
  title: string;
  width?: number;
  height?: number;
}

interface PhotoSequenceWorkspaceProps {
  projectId?: string | null;
  photos: PhotoSequenceItem[];
  onPhotosChange: (photos: PhotoSequenceItem[]) => void;
  aspectRatio: "16:9" | "9:16";
  onAspectRatioChange: (ratio: "16:9" | "9:16") => void;
  cameraMotion: CameraMotion;
  onCameraMotionChange: (cam: CameraMotion) => void;
  userCredits: number;
  creditsLoaded?: boolean;
  onCreditsRefresh?: () => void;
  onProjectRegistered?: (projectId: string) => void;
  onGenerationFailed?: (projectId?: string) => void;
  onGenerationComplete: (project: StudioProject) => void;
  onOpenTopUp?: () => void;
}

interface UploadedPhotoItemResponse { url?: string; name?: string; width?: number; height?: number; }
interface UploadApiResponse { success?: boolean; message?: string; error?: string; data?: UploadedPhotoItemResponse | UploadedPhotoItemResponse[]; }

function revokeBlobUrl(url?: string, registry?: Set<string>): void {
  if (!url || !url.startsWith("blob:")) return;
  if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(url);
  registry?.delete(url);
}

export function PhotoSequenceWorkspace(props: PhotoSequenceWorkspaceProps) {
  const { projectId, photos, onPhotosChange, aspectRatio, onAspectRatioChange, cameraMotion, onCameraMotionChange, userCredits, creditsLoaded = true, onCreditsRefresh, onProjectRegistered, onGenerationFailed, onGenerationComplete, onOpenTopUp } = props;
  const { dict } = useTranslation();
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState(0);
  const [generationMessage, setGenerationMessage] = useState("");
  const [generationError, setGenerationError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadingRef = useRef(false);
  const generatingRef = useRef(false);
  const createdBlobsRef = useRef<Set<string>>(new Set());
  const photosRef = useRef(photos);
  const isMountedRef = useRef(true);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  useEffect(() => {
    isMountedRef.current = true;
    const blobs = createdBlobsRef.current;
    return () => {
      isMountedRef.current = false;
      StudioClient.cancelActiveGeneration();
      if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
        blobs.forEach((u) => URL.revokeObjectURL(u));
      }
      blobs.clear();
    };
  }, []);

  const {
    photoCount,
    connectorsCount,
    estimatedCost,
    hasSufficientCredits,
    canGenerate,
  } = evaluateStudioGenerationGate({
    photoCount: photos.length,
    userCredits,
    creditsLoaded,
    isUploading,
    isGenerating,
  });
  const estimatedMinMinutes = connectorsCount * 3;
  const estimatedMaxMinutes = connectorsCount * 5;
  const durationNote = photoCount >= 2
    ? interpolateTranslation(dict.photoWorkspace.estimatedDurationNote, {
        min: estimatedMinMinutes,
        max: estimatedMaxMinutes,
      })
    : "";

  const uploadFiles = async (files: File[]) => {
    if (uploadingRef.current || isUploading || isGenerating || generatingRef.current) return;
    setUploadError(null);
    const availableSlots = 6 - photos.length;
    if (availableSlots <= 0) { setUploadError(dict.photoWorkspace.maxPhotosError); return; }

    const validFiles = files.filter((f) => {
      const isAllowed = f.type === "image/png" || f.type === "image/jpeg" || f.type === "image/webp";
      return isAllowed && f.size <= 15 * 1024 * 1024;
    });
    if (validFiles.length === 0 && files.length > 0) {
      setUploadError(dict.photoCard.fileFormatsHint);
      return;
    }

    const selectedFiles = validFiles.slice(0, availableSlots);
    if (selectedFiles.length === 0) return;

    const localPreviews = selectedFiles.map((file) => {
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
      for (const file of selectedFiles) formData.append("files", file);

      const res = await fetch("/api/upload", { method: "POST", body: formData, credentials: "include" });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
        throw new Error(errJson.message || errJson.error || dict.photoWorkspace.uploadFailed);
      }

      const json = (await res.json()) as UploadApiResponse;
      if (!json.success || !json.data) throw new Error(json.message || json.error || dict.photoWorkspace.uploadFailed);

      const uploadedList = Array.isArray(json.data) ? json.data : [json.data];
      for (const unusedBlob of localPreviews.slice(uploadedList.length)) {
        revokeBlobUrl(unusedBlob, createdBlobsRef.current);
      }
      if (!isMountedRef.current) {
        for (const previewUrl of localPreviews) revokeBlobUrl(previewUrl, createdBlobsRef.current);
        return;
      }

      const currentPhotos = photosRef.current;
      const baseIndex = currentPhotos.length;
      const newPhotos: PhotoSequenceItem[] = uploadedList.map((item, idx) => {
        const remoteUrl = typeof item.url === "string" ? item.url : "";
        const localUrl = localPreviews[idx] || undefined;
        return {
          id: `photo_${Date.now()}_${idx}`,
          url: remoteUrl || localUrl || "",
          localPreviewUrl: localUrl,
          title: item.name
            ? item.name.replace(/\.[^/.]+$/, "")
            : interpolateTranslation(dict.photoCard.frameLabel, { index: baseIndex + idx + 1 }),
          width: item.width,
          height: item.height,
        };
      });
      onPhotosChange([...currentPhotos, ...newPhotos]);
      setGenerationError(null);
    } catch (err: unknown) {
      for (const previewUrl of localPreviews) revokeBlobUrl(previewUrl, createdBlobsRef.current);
      if (isMountedRef.current) {
        setUploadError(err instanceof Error ? err.message : dict.photoWorkspace.uploadGenericError);
      }
    } finally {
      uploadingRef.current = false;
      if (isMountedRef.current) setIsUploading(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    await uploadFiles(Array.from(files));
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    if (uploadingRef.current || isUploading || isGenerating) return;
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) await uploadFiles(files);
  };

  const handleRemovePhoto = (index: number) => {
    const target = photos[index];
    revokeBlobUrl(target?.localPreviewUrl, createdBlobsRef.current);
    revokeBlobUrl(target?.url, createdBlobsRef.current);
    setGenerationError(null);
    onPhotosChange(photos.filter((_, i) => i !== index));
  };

  const handleMovePhoto = (index: number, direction: "left" | "right") => {
    const targetIndex = direction === "left" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= photos.length) return;
    const updated = [...photos];
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;
    onPhotosChange(updated);
  };

  const handleTitleChange = (index: number, newTitle: string) => {
    onPhotosChange(photos.map((photo, i) => (i === index ? { ...photo, title: newTitle } : photo)));
  };

  const handleGenerateWorld = async () => {
    if (generatingRef.current || !canGenerate || isUploading || uploadingRef.current) return;
    if (!creditsLoaded || !hasSufficientCredits) {
      setGenerationError(interpolateTranslation(dict.photoWorkspace.insufficientCredits, { balance: userCredits.toFixed(2), cost: estimatedCost.toFixed(2) }));
      return;
    }

    generatingRef.current = true;
    setIsGenerating(true);
    setGenerationProgress(10);
    setGenerationMessage(dict.photoWorkspace.startingPipeline);
    setGenerationError(null);

    let registeredId: string | undefined = undefined;
    try {
      const project = await StudioClient.startCustomImageGenerationPipeline(
        {
          projectId: projectId || undefined,
          images: photos.map((p) => ({ url: p.url, title: p.title })),
          aspectRatio,
          cameraMotion,
          onProjectRegistered: (id) => { registeredId = id; if (isMountedRef.current) onProjectRegistered?.(id); },
        },
        (telem) => {
          if (!isMountedRef.current) return;
          setGenerationProgress((prev) => Math.max(prev, Math.min(99, typeof telem.progress === "number" && telem.progress > 0 ? telem.progress : prev)));
          if (telem.message) setGenerationMessage(telem.message);
        }
      );
      if (!isMountedRef.current) return;
      setGenerationProgress(100);
      setGenerationMessage(dict.photoWorkspace.generationCompleted || "Mundo concluído com sucesso!");
      await new Promise((resolve) => setTimeout(resolve, 700));
      if (!isMountedRef.current) return;
      if (onCreditsRefresh) onCreditsRefresh();
      onGenerationComplete(project);
    } catch (err: unknown) {
      const isCancelled = err instanceof Error && (err.message === "Generation cancelled" || err.name === "AbortError");
      if (!isMountedRef.current || isCancelled) return;
      setGenerationProgress(0);
      setGenerationMessage("");
      setGenerationError(err instanceof Error ? err.message : dict.photoWorkspace.renderError);
      onGenerationFailed?.(registeredId);
    } finally {
      generatingRef.current = false;
      if (isMountedRef.current) setIsGenerating(false);
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto py-8 px-4 sm:px-6 space-y-8 animate-in fade-in duration-300">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0071e3]/10 dark:bg-[#00f3ff]/10 border border-[#0071e3]/25 dark:border-[#00f3ff]/25 text-[#0071e3] dark:text-[#00f3ff] text-xs font-semibold">
          <OrbitFlowIcon size={14} />
          <span>{dict.photoWorkspace.badge}</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1d1d1f] dark:text-white">{dict.photoWorkspace.title}</h1>
        <p className="text-xs sm:text-sm text-[#6e6e73] dark:text-[#86868b] max-w-xl mx-auto leading-relaxed">{dict.photoWorkspace.subtitle}</p>
      </div>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-1">
          <span className="font-semibold text-[#1d1d1f] dark:text-white uppercase tracking-wider text-[11px]">
            {interpolateTranslation(dict.photoWorkspace.orderLabel, { count: photos.length })}
          </span>
          <span className="text-[#6e6e73] dark:text-[#86868b]">
            {photos.length < 2 ? (
              <span className="text-amber-700 dark:text-amber-400 font-medium">{dict.photoWorkspace.minPhotosHint}</span>
            ) : (
              <span className="text-emerald-700 dark:text-[#30d158] font-medium">{dict.photoWorkspace.readyToConnect}</span>
            )}
          </span>
        </div>

        <div onDragOver={(e) => e.preventDefault()} onDrop={handleDrop} className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {photos.map((photo, idx) => (
            <PhotoFrameCard key={photo.id} photo={photo} index={idx} totalPhotos={photos.length} aspectRatio={aspectRatio} isGenerating={isGenerating} onMovePhoto={handleMovePhoto} onRemovePhoto={handleRemovePhoto} onTitleChange={handleTitleChange} />
          ))}
          {photos.length < 6 && <PhotoUploadDropzoneCard isUploading={isUploading} isGenerating={isGenerating} onTriggerFileSelect={() => fileInputRef.current?.click()} />}
        </div>

        <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={handleFileSelect} disabled={isUploading || isGenerating || photos.length >= 6} className="hidden" />

        {uploadError && (
          <div role="alert" className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-700 dark:text-[#ff453a] text-xs">
            <AlertCircle className="w-4 h-4 shrink-0" /><span>{uploadError}</span>
          </div>
        )}
      </div>

      <PhotoSequenceSettings aspectRatio={aspectRatio} onAspectRatioChange={onAspectRatioChange} cameraMotion={cameraMotion} onCameraMotionChange={onCameraMotionChange} isGenerating={isGenerating} />

      {isGenerating && (
        <div className="rounded-2xl border border-[#0071e3]/30 dark:border-[#00f3ff]/30 bg-[#0071e3]/5 dark:bg-[#00f3ff]/5 p-6 space-y-3.5 animate-in fade-in duration-300">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Loader2 className="w-5 h-5 text-[#0071e3] dark:text-[#00f3ff] animate-spin shrink-0" />
              <span className="text-sm font-semibold text-[#1d1d1f] dark:text-white truncate">{dict.photoWorkspace.renderingTitle}</span>
            </div>
            <span className="text-xs font-mono font-bold text-[#0071e3] dark:text-[#00f3ff] shrink-0">{generationProgress}%</span>
          </div>
          <div role="progressbar" aria-valuenow={generationProgress} aria-valuemin={0} aria-valuemax={100} aria-label={dict.photoWorkspace.renderingTitle} className="w-full h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
            <div className="h-full bg-gradient-to-r from-[#0071e3] to-[#00f3ff] transition-all duration-300 rounded-full" style={{ width: `${generationProgress}%` }} />
          </div>
          <p aria-live="polite" className="text-xs text-[#6e6e73] dark:text-[#86868b] font-medium">{generationMessage || dict.photoWorkspace.renderingFallbackMsg}</p>
          {durationNote && (
            <p className="flex items-center gap-1.5 text-[13px] text-[#6e6e73] dark:text-[#86868b]"><Clock className="w-4 h-4 shrink-0 text-[#0071e3] dark:text-[#00f3ff]" /><span>{durationNote}</span></p>
          )}
        </div>
      )}

      {generationError && (
        <div role="alert" className="flex items-center gap-2 p-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-700 dark:text-[#ff453a] text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" /><span>{generationError}</span>
        </div>
      )}

      {!isGenerating && (
        <div className="pt-2 flex flex-col items-center space-y-2.5">
          {photoCount >= 2 && durationNote && (
            <p className="flex items-center justify-center gap-1.5 text-[13px] text-[#6e6e73] dark:text-[#86868b] text-center"><Clock className="w-4 h-4 shrink-0 text-[#0071e3] dark:text-[#00f3ff]" /><span>{durationNote}</span></p>
          )}

          <button
            type="button"
            onClick={handleGenerateWorld}
            disabled={!canGenerate}
            aria-disabled={!canGenerate}
            className={cn(
              "w-full sm:w-auto sm:min-w-[320px] min-h-14 py-3.5 px-8 rounded-2xl text-sm font-bold flex items-center justify-center gap-3 transition-all shadow-xl text-center",
              canGenerate
                ? "cursor-pointer bg-[#0071e3] text-white hover:bg-[#0077ed] dark:bg-[#00f3ff] dark:text-black dark:hover:bg-[#64d2ff] shadow-[#0071e3]/25 dark:shadow-[#00f3ff]/25 hover:scale-[1.01] active:scale-[0.99]"
                : "bg-black/[0.06] dark:bg-white/[0.08] text-[#6e6e73] dark:text-[#86868b] opacity-60 cursor-not-allowed shadow-none"
            )}
          >
            <OrbitFlowIcon size={18} /><span>{dict.photoWorkspace.generateButton}</span>
          </button>

          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#6e6e73] dark:text-[#86868b]">
            {photoCount < 2 ? (
              <span>{dict.photoWorkspace.minPhotosToEnable}</span>
            ) : (
              <>
                <span className="font-medium">{interpolateTranslation(dict.photoWorkspace.connectedSummary, { count: photoCount })}</span>
                <span>•</span>
                <span>{interpolateTranslation(dict.photoWorkspace.costLabel, { cost: estimatedCost.toFixed(2) })}</span>
                <span>•</span>
                <span className="flex items-center gap-1 font-mono"><Coins className="w-3 h-3 text-amber-600 dark:text-amber-400" />{interpolateTranslation(dict.photoWorkspace.balanceLabel, { balance: creditsLoaded ? userCredits.toFixed(2) : "..." })}</span>
              </>
            )}
          </div>

          {creditsLoaded && !hasSufficientCredits && photoCount >= 2 && (
            <div className="flex flex-wrap items-center justify-center gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-400 text-xs text-center">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{interpolateTranslation(dict.photoWorkspace.insufficientCredits, { balance: userCredits.toFixed(2), cost: estimatedCost.toFixed(2) })}</span>
              {onOpenTopUp && (
                <button type="button" onClick={onOpenTopUp} className="underline font-semibold ml-1 cursor-pointer hover:opacity-80">
                  {dict.photoWorkspace.topUpButton}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
