"use client";

import React, { useState, useRef, useEffect } from "react";
import { ArtStylePreset, CameraMotion, StudioProject } from "@/lib/types/studio";
import { StudioClient } from "@/lib/api/studio-client";
import { X } from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { useTranslation, interpolateTranslation } from "@/lib/i18n/context";
import { analyticsTracker } from "@/lib/analytics/tracker";
import { WizardStepId } from "@/lib/analytics/types";
import { UploadedImageItem } from "./ImageSequenceUploader";
import { WizardStep1 } from "./steps/WizardStep1";
import { WizardStep2 } from "./steps/WizardStep2";
import { WizardStep3 } from "./steps/WizardStep3";
import { WizardStep4 } from "./steps/WizardStep4";

interface OnboardingWizardProps {
  onComplete: (project: StudioProject) => void;
  onCancel?: () => void;
}

const STEP_NAMES: Record<WizardStepId, string> = {
  1: "creative_vision",
  2: "art_style",
  3: "camera_motion",
  4: "generation",
};

export function OnboardingWizard({ onComplete, onCancel }: OnboardingWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [creationMode] = useState<"custom-images">("custom-images");
  const [uploadedImages, setUploadedImages] = useState<UploadedImageItem[]>([]);
  const [selectedStyle, setSelectedStyle] = useState<ArtStylePreset>("minimalist-apple");
  const [selectedCamera, setSelectedCamera] = useState<CameraMotion>("forward-dive");
  const [aspectRatio, setAspectRatio] = useState<"16:9" | "9:16">("16:9");

  const [generationProgress, setGenerationProgress] = useState(0);
  const [generationMessage, setGenerationMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const stepStartTimeRef = useRef<number>(Date.now());
  const currentStepRef = useRef<WizardStepId>(1);
  const isCompletedRef = useRef<boolean>(false);
  const abandonReportedRef = useRef<boolean>(false);
  const { dict } = useTranslation();

  const localizedStepNameMap: Record<1 | 2 | 3 | 4, string> = {
    1: dict.wizard.stepNames.creativeVision,
    2: dict.wizard.stepNames.artStyle,
    3: dict.wizard.stepNames.cameraMotion,
    4: dict.wizard.stepNames.generation,
  };

  useEffect(() => {
    stepStartTimeRef.current = Date.now();
    analyticsTracker.trackWizardStart(creationMode);
    analyticsTracker.trackWizardStepView(1, STEP_NAMES[1], { creationMode });

    const reportAbandonment = (reason: string) => {
      if (!isCompletedRef.current && !abandonReportedRef.current) {
        abandonReportedRef.current = true;
        const duration = Date.now() - stepStartTimeRef.current;
        analyticsTracker.trackWizardAbandoned(
          currentStepRef.current,
          STEP_NAMES[currentStepRef.current] || "unknown",
          duration,
          reason,
          { creationMode, _useBeacon: true }
        );
      }
    };

    const handlePageHide = () => reportAbandonment("pagehide_close");
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      reportAbandonment("unmount_abandon");
    };
  }, [creationMode]);

  const goToStep = (nextStep: 1 | 2 | 3 | 4) => {
    const duration = Date.now() - stepStartTimeRef.current;
    if (nextStep > step) {
      analyticsTracker.trackWizardStepComplete(step, STEP_NAMES[step], duration, {
        creationMode,
        selectedStyle,
        selectedCamera,
        aspectRatio,
      });
    }
    stepStartTimeRef.current = Date.now();
    currentStepRef.current = nextStep;
    setStep(nextStep);
    analyticsTracker.trackWizardStepView(nextStep, STEP_NAMES[nextStep], {
      creationMode,
      selectedStyle,
      selectedCamera,
      aspectRatio,
    });
  };

  const handleCancel = () => {
    if (!isCompletedRef.current && !abandonReportedRef.current) {
      abandonReportedRef.current = true;
      const duration = Date.now() - stepStartTimeRef.current;
      analyticsTracker.trackWizardAbandoned(
        step,
        STEP_NAMES[step],
        duration,
        "user_cancelled",
        { creationMode }
      );
    }
    onCancel?.();
  };

  const handleStartGeneration = async () => {
    setErrorMessage(null);
    goToStep(4);
    setGenerationProgress(10);
    setGenerationMessage(dict.wizard.step4StartingMsg);

    try {
      const createdProject = await StudioClient.startCustomImageGenerationPipeline(
        {
          images: uploadedImages.map((img) => ({ url: img.url, title: img.name })),
          aspectRatio,
          cameraMotion: selectedCamera,
        },
        (telem) => {
          setGenerationProgress(telem.progress);
          setGenerationMessage(telem.message);
        }
      );

      isCompletedRef.current = true;
      const totalDuration = Date.now() - stepStartTimeRef.current;
      analyticsTracker.trackWizardStepComplete(4, "generation", totalDuration, {
        projectId: createdProject.id,
      });
      analyticsTracker.trackWizardComplete(totalDuration, { projectId: createdProject.id });

      onComplete(createdProject);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error && err.message ? err.message : dict.wizard.step4GenericError
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-3xl rounded-[28px] border border-black/[0.08] dark:border-white/10 bg-white/95 dark:bg-[#121214]/95 shadow-2xl backdrop-blur-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[#f5f5f7] dark:bg-black border border-black/[0.08] dark:border-white/10 flex items-center justify-center shadow-sm">
              <OrbitFlowIcon size={20} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#1d1d1f] dark:text-white">
                {dict.wizard.modalTitle}
              </h2>
              <span className="text-[10px] font-mono text-[#0071e3] dark:text-[#00f3ff]">
                {interpolateTranslation(dict.wizard.stepIndicator, {
                  step,
                  stepName: localizedStepNameMap[step],
                })}
              </span>
            </div>
          </div>

          {step < 4 && (
            <button
              type="button"
              onClick={handleCancel}
              aria-label={dict.wizard.cancel}
              className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/5 text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {step === 1 && (
            <WizardStep1
              creationMode="custom-images"
              uploadedImages={uploadedImages}
              onUploadedImagesChange={setUploadedImages}
              aspectRatio={aspectRatio}
              onAspectRatioChange={setAspectRatio}
              onNext={() => goToStep(2)}
            />
          )}

          {step === 2 && (
            <WizardStep2
              selectedStyle={selectedStyle}
              onSelectStyle={setSelectedStyle}
              onBack={() => goToStep(1)}
              onNext={() => goToStep(3)}
            />
          )}

          {step === 3 && (
            <WizardStep3
              selectedCamera={selectedCamera}
              onSelectCamera={setSelectedCamera}
              aspectRatio={aspectRatio}
              onAspectRatioChange={setAspectRatio}
              onBack={() => goToStep(2)}
              onGenerate={handleStartGeneration}
            />
          )}

          {step === 4 && (
            <WizardStep4
              progress={generationProgress}
              statusMessage={generationMessage}
              errorMessage={errorMessage}
              onRetry={handleStartGeneration}
            />
          )}
        </div>
      </div>
    </div>
  );
}
