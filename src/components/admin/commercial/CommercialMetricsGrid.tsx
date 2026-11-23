"use client";

import React from "react";
import { useTranslation } from "@/lib/i18n/context";
import {
  Clock,
  TrendingUp,
  Award,
  DollarSign,
  Briefcase,
  Target,
  ShieldCheck,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";

export interface CommercialMetricsData {
  ttvMinutes: number;
  freeToPaidRate: number;
  winRate: number;
  newMrrUsd: number;
  acvUsd: number;
  cacUsd: number;
  ltvCacRatio: number;
  fixedToolsCostUsd?: number;
  updatedAt?: string | Date;
}

export interface CommercialMetricsGridProps {
  metrics: CommercialMetricsData | null;
  isLoading?: boolean;
}

function safeNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function CommercialMetricsGrid({
  metrics,
  isLoading = false,
}: CommercialMetricsGridProps) {
  const { dict } = useTranslation();
  const mDict = dict.adminCommercial.metrics;

  if (isLoading || !metrics) {
    return (
      <div className="py-16 flex flex-col items-center justify-center text-[#6e6e73] dark:text-[#86868b] gap-2">
        <Loader2 className="w-6 h-6 animate-spin text-[#0077b6] dark:text-[#00f3ff]" />
        <span className="text-xs">{mDict.loading}</span>
      </div>
    );
  }

  const ttvMinutes = safeNumber(metrics.ttvMinutes);
  const freeToPaidRate = safeNumber(metrics.freeToPaidRate);
  const winRate = safeNumber(metrics.winRate);
  const newMrrUsd = safeNumber(metrics.newMrrUsd);
  const acvUsd = safeNumber(metrics.acvUsd);
  const cacUsd = safeNumber(metrics.cacUsd);
  const ltvCacRatio = safeNumber(metrics.ltvCacRatio);

  const isLtvCacHealthy = ltvCacRatio >= 3.0;

  const formatCurrency = (val: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(Number.isFinite(val) ? val : 0);

  return (
    <div className="space-y-6">
      {/* ===================================================================== */}
      {/* CLUSTER 1: Growth (PLG)                                               */}
      {/* ===================================================================== */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-mono font-semibold uppercase tracking-wider text-[#0077b6] dark:text-[#00f3ff]">
          <OrbitFlowIcon size={15} />
          <span>{mDict.clusterGrowthTitle}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Card 1: Time-to-Value (TTV) */}
          <div className="p-5 rounded-2xl bg-white dark:bg-[#121214] border border-black/[0.08] dark:border-white/10 shadow-xs hover:border-[#2997ff]/40 dark:hover:border-[#00f3ff]/40 transition-all space-y-2">
            <div className="flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#86868b]">
              <span className="font-medium">{mDict.ttv.label}</span>
              <Clock className="w-4 h-4 text-[#0077b6] dark:text-[#00f3ff]" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tracking-tight text-[#1d1d1f] dark:text-white">
                {ttvMinutes.toFixed(1)}
              </span>
              <span className="text-sm font-medium text-[#6e6e73] dark:text-[#86868b]">
                {mDict.ttvUnit}
              </span>
            </div>
            <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
              {mDict.ttv.desc}
            </p>
          </div>

          {/* Card 2: Free-to-Paid Conversion */}
          <div className="p-5 rounded-2xl bg-white dark:bg-[#121214] border border-black/[0.08] dark:border-white/10 shadow-xs hover:border-[#2997ff]/40 dark:hover:border-[#00f3ff]/40 transition-all space-y-2">
            <div className="flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#86868b]">
              <span className="font-medium">{mDict.freeToPaid.label}</span>
              <TrendingUp className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tracking-tight text-emerald-600 dark:text-emerald-400">
                {freeToPaidRate.toFixed(1)}%
              </span>
            </div>
            <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
              {mDict.freeToPaid.desc}
            </p>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* CLUSTER 2: Sales (Low-Touch)                                          */}
      {/* ===================================================================== */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-mono font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
          <Briefcase className="w-3.5 h-3.5" />
          <span>{mDict.clusterSalesTitle}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Card 3: Win Rate */}
          <div className="p-5 rounded-2xl bg-white dark:bg-[#121214] border border-black/[0.08] dark:border-white/10 shadow-xs hover:border-[#2997ff]/40 dark:hover:border-[#00f3ff]/40 transition-all space-y-2">
            <div className="flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#86868b]">
              <span className="font-medium">{mDict.winRate.label}</span>
              <Award className="w-4 h-4 text-blue-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tracking-tight text-blue-600 dark:text-blue-400">
                {winRate.toFixed(1)}%
              </span>
            </div>
            <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
              {mDict.winRate.desc}
            </p>
          </div>

          {/* Card 4: New MRR */}
          <div className="p-5 rounded-2xl bg-white dark:bg-[#121214] border border-black/[0.08] dark:border-white/10 shadow-xs hover:border-[#2997ff]/40 dark:hover:border-[#00f3ff]/40 transition-all space-y-2">
            <div className="flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#86868b]">
              <span className="font-medium">{mDict.newMrr.label}</span>
              <DollarSign className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tracking-tight text-[#1d1d1f] dark:text-white">
                {formatCurrency(newMrrUsd)}
              </span>
            </div>
            <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
              {mDict.newMrr.desc}
            </p>
          </div>

          {/* Card 5: ACV */}
          <div className="p-5 rounded-2xl bg-white dark:bg-[#121214] border border-black/[0.08] dark:border-white/10 shadow-xs hover:border-[#2997ff]/40 dark:hover:border-[#00f3ff]/40 transition-all space-y-2">
            <div className="flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#86868b]">
              <span className="font-medium">{mDict.acv.label}</span>
              <Target className="w-4 h-4 text-amber-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tracking-tight text-[#1d1d1f] dark:text-white">
                {formatCurrency(acvUsd)}
              </span>
            </div>
            <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
              {mDict.acv.desc}
            </p>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* CLUSTER 3: Executive (Global)                                         */}
      {/* ===================================================================== */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-mono font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>{mDict.clusterBoardTitle}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Card 6: CAC */}
          <div className="p-5 rounded-2xl bg-white dark:bg-[#121214] border border-black/[0.08] dark:border-white/10 shadow-xs hover:border-[#2997ff]/40 dark:hover:border-[#00f3ff]/40 transition-all space-y-2">
            <div className="flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#86868b]">
              <span className="font-medium">{mDict.cac.label}</span>
              <DollarSign className="w-4 h-4 text-neutral-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tracking-tight text-[#1d1d1f] dark:text-white">
                {formatCurrency(cacUsd)}
              </span>
            </div>
            <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
              {mDict.cac.desc}
            </p>
          </div>

          {/* Card 7: LTV / CAC */}
          <div className="p-5 rounded-2xl bg-white dark:bg-[#121214] border border-black/[0.08] dark:border-white/10 shadow-xs hover:border-[#2997ff]/40 dark:hover:border-[#00f3ff]/40 transition-all space-y-2">
            <div className="flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#86868b]">
              <span className="font-medium">{mDict.ltvCac.label}</span>
              {isLtvCacHealthy ? (
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              )}
            </div>
            <div className="flex items-baseline gap-3">
              <span
                className={`text-3xl font-extrabold tracking-tight ${
                  isLtvCacHealthy
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-amber-700 dark:text-amber-400"
                }`}
              >
                {ltvCacRatio.toFixed(1)}x
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                  isLtvCacHealthy
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                    : "bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20"
                }`}
              >
                {isLtvCacHealthy ? mDict.healthyBadge : mDict.warningBadge}
              </span>
            </div>
            <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
              {mDict.ltvCac.desc}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
