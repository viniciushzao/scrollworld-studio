"use client";

import React from "react";
import { GenerationTelemetryEvent } from "@/lib/types/studio";
import { Activity, CheckCircle2, Coins, Zap } from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { useTranslation } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";
import { analyticsTracker } from "@/lib/analytics/tracker";

interface GenerationTelemetryProps {
  currentEvent: GenerationTelemetryEvent | null;
  history: GenerationTelemetryEvent[];
  flowStartTime?: number;
}

type TelemetryStageKey =
  | "scrapeBrand"
  | "promptSynthesis"
  | "geminiStills"
  | "boundaryExtraction"
  | "seedanceDives"
  | "gopTranscode"
  | "r2Upload";

const PIPELINE_STAGE_SPECS: Array<{
  id: GenerationTelemetryEvent["step"];
  key: TelemetryStageKey;
}> = [
  { id: "scrape_brand", key: "scrapeBrand" },
  { id: "prompt_synthesis", key: "promptSynthesis" },
  { id: "gemini_stills", key: "geminiStills" },
  { id: "boundary_extraction", key: "boundaryExtraction" },
  { id: "monid_seedance_dives", key: "seedanceDives" },
  { id: "ffmpeg_gop_transcode", key: "gopTranscode" },
  { id: "cloudflare_r2_upload", key: "r2Upload" },
];

export function GenerationTelemetry({
  currentEvent,
  flowStartTime,
}: GenerationTelemetryProps) {
  const { dict } = useTranslation();
  const hasRecordedTtfrRef = React.useRef(false);

  React.useEffect(() => {
    if (!currentEvent || hasRecordedTtfrRef.current) return;

    if (currentEvent.step === "ready") {
      hasRecordedTtfrRef.current = true;
      const startTime = flowStartTime || currentEvent.timestamp || Date.now();
      const ttfrMs = Math.max(0, Date.now() - startTime);
      analyticsTracker.trackTimeToFirstRender({
        projectId: currentEvent.projectId,
        ttfrMs,
        ttfrSeconds: Number((ttfrMs / 1000).toFixed(2)),
        pipelineMode: "prompt_ai",
        sceneCount: currentEvent.totalScenes || 4,
        firstSceneReadyAt: new Date().toISOString(),
        flowStartedAt: new Date(startTime).toISOString(),
      });
    }
  }, [currentEvent, flowStartTime]);

  if (!currentEvent) return null;

  const currentProgress = currentEvent.progress;
  const currentStep = currentEvent.step;

  return (
    <div className="rounded-[24px] border border-black/[0.08] dark:border-white/10 bg-white/95 dark:bg-[#121214]/90 p-5 backdrop-blur-2xl shadow-xl dark:shadow-apple-elevated space-y-5 transition-colors duration-200">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-black/[0.08] dark:border-white/[0.08] pb-3.5">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-[#0071e3]/10 dark:bg-[#2997ff]/15 text-[#0071e3] dark:text-[#00f3ff] border border-[#0071e3]/25 dark:border-[#2997ff]/25">
            <Activity className="h-4.5 w-4.5 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-semibold text-[#1d1d1f] dark:text-white text-sm tracking-tight">
                {dict.telemetry.title}
              </h3>
              <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full bg-[#0071e3]/10 dark:bg-[#00f3ff]/15 text-[#0071e3] dark:text-[#00f3ff] border border-[#0071e3]/25 dark:border-[#00f3ff]/30">
                {dict.telemetry.sseLive}
              </span>
            </div>
            <p className="text-xs text-[#6e6e73] dark:text-[#86868b]">
              {dict.telemetry.sub}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/[0.04] dark:bg-white/[0.04] border border-black/[0.08] dark:border-white/[0.08] text-xs text-[#6e6e73] dark:text-[#86868b]">
            <Coins className="h-3.5 w-3.5 text-amber-600 dark:text-[#ff9f0a]" />
            <span>{dict.telemetry.estCost}: </span>
            <strong className="text-[#1d1d1f] dark:text-white font-mono">
              ${(currentEvent.estimatedCostUsd ?? 0.18).toFixed(2)}
            </strong>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
        {PIPELINE_STAGE_SPECS.map((stage, idx) => {
          const isDone =
            currentProgress >= ((idx + 1) / PIPELINE_STAGE_SPECS.length) * 100 ||
            currentStep === "ready";
          const isActive = currentStep === stage.id;
          const stageCopy = dict.telemetry.pipelineStages[stage.key];

          return (
            <div
              key={stage.id}
              className={cn(
                "p-2.5 rounded-2xl border text-center transition-all duration-300 flex flex-col items-center justify-center",
                isActive
                  ? "border-[#0071e3] dark:border-[#00f3ff] bg-[#0071e3]/10 dark:bg-[#00f3ff]/10 shadow-md shadow-[#0071e3]/15 dark:shadow-[#00f3ff]/15 ring-1 ring-[#0071e3] dark:ring-[#00f3ff]"
                  : isDone
                  ? "border-emerald-500/30 dark:border-[#30d158]/30 bg-emerald-500/10 dark:bg-[#30d158]/10 text-[#1d1d1f] dark:text-white"
                  : "border-black/[0.08] dark:border-white/[0.05] bg-black/[0.02] dark:bg-white/[0.02] text-[#6e6e73] dark:text-[#86868b]"
              )}
            >
              <div className="flex items-center justify-center mb-1">
                {isDone ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-[#30d158]" />
                ) : isActive ? (
                  <OrbitFlowIcon size={14} className="animate-spin-slow" />
                ) : (
                  <span className="text-[10px] font-mono text-[#6e6e73] dark:text-[#86868b]">{idx + 1}</span>
                )}
              </div>
              <span
                className={cn(
                  "text-[11px] font-medium block leading-tight tracking-tight",
                  isActive
                    ? "text-[#0071e3] dark:text-[#00f3ff]"
                    : isDone
                    ? "text-[#1d1d1f] dark:text-white"
                    : "text-[#6e6e73] dark:text-[#86868b]"
                )}
              >
                {stageCopy.label}
              </span>
              <span className="text-[9px] text-[#6e6e73] dark:text-[#86868b] block truncate max-w-[80px]">
                {stageCopy.sub}
              </span>
            </div>
          );
        })}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-mono">
          <span className="text-[#0071e3] dark:text-[#00f3ff] flex items-center gap-1.5 font-medium">
            <Zap className="h-3.5 w-3.5 animate-bounce" />
            {currentEvent.stepTitle}
          </span>
          <span className="text-[#1d1d1f] dark:text-white font-semibold">{currentProgress}%</span>
        </div>

        <div className="h-2 w-full bg-black/[0.08] dark:bg-white/[0.08] rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#0071e3] to-[#00f3ff] transition-all duration-300"
            style={{ width: `${currentProgress}%` }}
          />
        </div>
        <p className="text-xs text-[#6e6e73] dark:text-[#86868b] font-mono mt-1">
          &gt; {currentEvent.message}
        </p>
      </div>
    </div>
  );
}
