"use client";

import React from "react";
import { useTranslation, interpolateTranslation } from "@/lib/i18n/context";
import { FunnelMetricsReport } from "@/lib/analytics/types";
import {
  TrendingUp,
  TrendingDown,
  Clock,
  Zap,
  BarChart2,
  Loader2,
} from "lucide-react";

interface FunnelAnalyticsPanelProps {
  metrics: FunnelMetricsReport | null;
  isLoading?: boolean;
}

export function FunnelAnalyticsPanel({
  metrics,
  isLoading = false,
}: FunnelAnalyticsPanelProps) {
  const { dict } = useTranslation();

  if (isLoading || !metrics) {
    return (
      <div className="py-20 flex flex-col items-center justify-center text-[#6e6e73] dark:text-[#86868b] gap-2">
        <Loader2 className="w-6 h-6 animate-spin text-[#0071e3]" />
        <span className="text-xs">{dict.funnel.loading}</span>
      </div>
    );
  }

  const { wizard, renderPerformance } = metrics;

  return (
    <div className="space-y-6">
      {/* Executive KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        {/* Completion Rate */}
        <div className="p-4 rounded-2xl bg-white dark:bg-[#121214] border border-black/[0.08] dark:border-white/10 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#86868b]">
            <span>{dict.funnel.kpis.completionRate.label}</span>
            <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <div className="text-2xl font-extrabold tracking-tight text-emerald-600 dark:text-emerald-400">
            {wizard.completionRatePct}%
          </div>
          <p className="text-[10px] text-[#6e6e73] dark:text-[#86868b]">
            {interpolateTranslation(dict.funnel.kpis.completionRate.sub, {
              completed: wizard.completed,
              started: wizard.started,
            })}
          </p>
        </div>

        {/* Global Drop-Off */}
        <div className="p-4 rounded-2xl bg-white dark:bg-[#121214] border border-black/[0.08] dark:border-white/10 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#86868b]">
            <span>{dict.funnel.kpis.dropOffRate.label}</span>
            <TrendingDown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="text-2xl font-extrabold tracking-tight text-amber-700 dark:text-amber-400">
            {wizard.dropOffRatePct}%
          </div>
          <p className="text-[10px] text-[#6e6e73] dark:text-[#86868b]">
            {interpolateTranslation(dict.funnel.kpis.dropOffRate.sub, {
              count: wizard.started - wizard.completed,
            })}
          </p>
        </div>

        {/* Median TTFR (p50) */}
        <div className="p-4 rounded-2xl bg-white dark:bg-[#121214] border border-black/[0.08] dark:border-white/10 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#86868b]">
            <span>{dict.funnel.kpis.medianTtfr.label}</span>
            <Clock className="w-3.5 h-3.5 text-[#0071e3]" />
          </div>
          <div className="text-2xl font-extrabold tracking-tight text-[#1d1d1f] dark:text-white">
            {renderPerformance.medianTtfrSeconds}s
          </div>
          <p className="text-[10px] text-[#6e6e73] dark:text-[#86868b]">
            {dict.funnel.kpis.medianTtfr.sub}
          </p>
        </div>

        {/* 95th Percentile TTFR (p95) */}
        <div className="p-4 rounded-2xl bg-white dark:bg-[#121214] border border-black/[0.08] dark:border-white/10 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#86868b]">
            <span>{dict.funnel.kpis.p95Ttfr.label}</span>
            <Zap className="w-3.5 h-3.5 text-[#0077b6] dark:text-[#00f3ff]" />
          </div>
          <div className="text-2xl font-extrabold tracking-tight text-[#0077b6] dark:text-[#00f3ff]">
            {renderPerformance.p95TtfrSeconds}s
          </div>
          <p className="text-[10px] text-[#6e6e73] dark:text-[#86868b]">
            {dict.funnel.kpis.p95Ttfr.sub}
          </p>
        </div>
      </div>

      {/* Step-by-Step Funnel Drop-Off Visualizer */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#121214] border border-black/[0.08] dark:border-white/10 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-[#0071e3]" />
            <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-white">
              {dict.funnel.wizardFunnelTitle}
            </h3>
          </div>
          <span className="text-[11px] font-mono text-[#6e6e73] dark:text-[#86868b]">
            {dict.funnel.groupedSessionsBadge}
          </span>
        </div>

        <div className="space-y-4">
          {wizard.steps.map((step) => {
            const completionPct = step.views > 0 ? Math.round((step.completions / step.views) * 100) : 0;
            const avgSeconds = (step.averageDurationMs / 1000).toFixed(1);

            return (
              <div key={step.step} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between text-xs gap-2">
                  <span className="font-semibold text-[#1d1d1f] dark:text-white">
                    {interpolateTranslation(dict.funnel.stepLabel, { step: step.step })}{" "}
                    <span className="uppercase font-mono text-[11px] text-[#0071e3]">{step.stepName}</span>
                  </span>
                  <div className="flex items-center gap-3 text-[11px] text-[#6e6e73] dark:text-[#86868b]">
                    <span>{interpolateTranslation(dict.funnel.viewsLabel, { count: step.views })}</span>
                    <span>•</span>
                    <span>{interpolateTranslation(dict.funnel.completedLabel, { count: step.completions })}</span>
                    <span>•</span>
                    <span className="text-amber-700 dark:text-amber-400 font-medium">
                      {interpolateTranslation(dict.funnel.dropOffLabel, { pct: step.dropOffRatePct })}
                    </span>
                    <span>•</span>
                    <span>~{avgSeconds}s</span>
                  </div>
                </div>

                {/* Drop-Off Progress Bar */}
                <div className="h-3 w-full bg-black/[0.04] dark:bg-white/[0.06] rounded-full overflow-hidden flex">
                  <div
                    className="h-full bg-gradient-to-r from-[#2997ff] to-[#00f3ff] transition-all duration-500"
                    style={{ width: `${completionPct}%` }}
                    title={interpolateTranslation(dict.funnel.tooltipCompletion, { pct: completionPct })}
                  />
                  <div
                    className="h-full bg-amber-500/80 transition-all duration-500"
                    style={{ width: `${step.dropOffRatePct}%` }}
                    title={interpolateTranslation(dict.funnel.tooltipDropOff, { pct: step.dropOffRatePct })}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Latency Percentiles Detail Card */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#121214] border border-black/[0.08] dark:border-white/10 shadow-xs space-y-3">
        <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-white flex items-center gap-2">
          <Clock className="w-4 h-4 text-[#0077b6] dark:text-[#00f3ff]" />
          {dict.funnel.latencyDetailTitle}
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2">
          <div className="p-2.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] text-center space-y-0.5">
            <span className="text-[10px] text-[#6e6e73] dark:text-[#86868b] uppercase font-mono">
              {dict.funnel.avgLabel}
            </span>
            <p className="text-sm font-bold text-[#1d1d1f] dark:text-white">{renderPerformance.averageTtfrSeconds}s</p>
          </div>
          <div className="p-2.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] text-center space-y-0.5">
            <span className="text-[10px] text-[#6e6e73] dark:text-[#86868b] uppercase font-mono">
              {dict.funnel.medianLabel}
            </span>
            <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">{renderPerformance.medianTtfrSeconds}s</p>
          </div>
          <div className="p-2.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] text-center space-y-0.5">
            <span className="text-[10px] text-[#6e6e73] dark:text-[#86868b] uppercase font-mono">
              {dict.funnel.p95Label}
            </span>
            <p className="text-sm font-bold text-[#0077b6] dark:text-[#00f3ff]">{renderPerformance.p95TtfrSeconds}s</p>
          </div>
          <div className="p-2.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] text-center space-y-0.5">
            <span className="text-[10px] text-[#6e6e73] dark:text-[#86868b] uppercase font-mono">
              {dict.funnel.minLabel}
            </span>
            <p className="text-sm font-bold text-[#1d1d1f] dark:text-white">{renderPerformance.minTtfrSeconds}s</p>
          </div>
          <div className="p-2.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] text-center space-y-0.5">
            <span className="text-[10px] text-[#6e6e73] dark:text-[#86868b] uppercase font-mono">
              {dict.funnel.samplesLabel}
            </span>
            <p className="text-sm font-bold text-[#1d1d1f] dark:text-white">{renderPerformance.totalMeasurements}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
