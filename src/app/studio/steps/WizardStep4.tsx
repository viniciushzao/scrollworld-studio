"use client";

import React from "react";
import { Loader2, AlertCircle, RefreshCw } from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { useTranslation } from "@/lib/i18n/context";

interface WizardStep4Props {
  progress: number;
  statusMessage: string;
  errorMessage?: string | null;
  onRetry?: () => void;
}

export function WizardStep4({
  progress,
  statusMessage,
  errorMessage,
  onRetry,
}: WizardStep4Props) {
  const { dict } = useTranslation();

  return (
    <div className="py-8 px-4 text-center space-y-6 animate-in fade-in-50 duration-300">
      {errorMessage ? (
        <div className="space-y-4 max-w-md mx-auto">
          <div className="w-12 h-12 rounded-2xl bg-red-500/15 text-red-600 dark:text-[#ff453a] flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h4 className="text-sm font-semibold text-[#1d1d1f] dark:text-white">
              {dict.wizard.step4ErrorTitle}
            </h4>
            <p className="text-xs text-[#6e6e73] dark:text-[#86868b] leading-relaxed">
              {errorMessage}
            </p>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="apple-button-primary px-5 py-2 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{dict.wizard.step4RetryButton}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6 max-w-md mx-auto">
          <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
            <div className="absolute inset-0 rounded-full bg-[#0071e3]/20 dark:bg-[#00f3ff]/20 animate-ping" />
            <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-[#0071e3] to-[#00f3ff] flex items-center justify-center text-white dark:text-black shadow-lg shadow-[#0071e3]/25 dark:shadow-[#00f3ff]/25">
              <Loader2 className="w-7 h-7 animate-spin" />
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-[#1d1d1f] dark:text-white flex items-center justify-center gap-1.5">
              <OrbitFlowIcon size={16} />
              <span>{dict.wizard.step4SynthesizingTitle}</span>
            </h4>
            <p className="text-xs text-[#6e6e73] dark:text-[#86868b] min-h-[36px] transition-all">
              {statusMessage || dict.wizard.step4DefaultStatus}
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono text-[#6e6e73] dark:text-[#86868b]">
              <span>{dict.wizard.step4ProgressLabel}</span>
              <span className="font-semibold text-[#0071e3] dark:text-[#00f3ff]">
                {Math.round(progress)}%
              </span>
            </div>
            <div className="h-2 w-full bg-black/[0.06] dark:bg-white/[0.08] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#0071e3] to-[#00f3ff] rounded-full transition-all duration-300"
                style={{ width: `${Math.max(5, Math.min(100, progress))}%` }}
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.03] border border-black/[0.08] dark:border-white/[0.08] text-[10px] text-[#6e6e73] dark:text-[#86868b] font-mono">
            {dict.wizard.step4PipelineFlow}
          </div>
        </div>
      )}
    </div>
  );
}
