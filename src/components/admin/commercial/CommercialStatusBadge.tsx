"use client";

import React from "react";
import { useTranslation, interpolateTranslation } from "@/lib/i18n/context";
import { Cpu, DollarSign } from "lucide-react";

export interface CommercialHeartbeatData {
  isOnline: boolean;
  machineName?: string | null;
  lastPingAt?: string | Date | null;
  monthlySpendUsd: number;
  spendCeilingUsd?: number;
}

export interface CommercialStatusBadgeProps {
  heartbeat: CommercialHeartbeatData | null;
  isLoading?: boolean;
}

export function CommercialStatusBadge({
  heartbeat,
  isLoading = false,
}: CommercialStatusBadgeProps) {
  const { dict } = useTranslation();
  const badgeDict = dict.adminCommercial.statusBadge;

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08] animate-pulse">
        <div className="w-2 h-2 rounded-full bg-neutral-400" />
        <span className="text-xs text-[#6e6e73] dark:text-[#86868b]">
          {badgeDict.loading}
        </span>
      </div>
    );
  }

  const computeIsOnline = (): boolean => {
    if (!heartbeat) return false;
    if (heartbeat.lastPingAt) {
      const pingTime = new Date(heartbeat.lastPingAt).getTime();
      if (!isNaN(pingTime)) {
        const diffSeconds = (Date.now() - pingTime) / 1000;
        return diffSeconds >= 0 && diffSeconds < 120;
      }
    }
    return Boolean(heartbeat.isOnline);
  };

  const isOnline = computeIsOnline();
  const machineName = heartbeat?.machineName || badgeDict.noActiveWorker;
  const monthlySpend = Number(heartbeat?.monthlySpendUsd || 0);
  const spendCeiling = Number(heartbeat?.spendCeilingUsd || 100.0);

  const formattedSpend = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(Number.isFinite(monthlySpend) ? monthlySpend : 0);

  const formattedCeiling = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(spendCeiling) ? spendCeiling : 100);

  return (
    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
      {/* Online / Offline Status Badge */}
      <div
        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold tracking-wide border shadow-xs transition-all ${
          isOnline
            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
            : "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20"
        }`}
      >
        <span className="relative flex h-2 w-2">
          {isOnline && (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          )}
          <span
            className={`relative inline-flex rounded-full h-2 w-2 ${
              isOnline ? "bg-emerald-500" : "bg-red-500"
            }`}
          />
        </span>
        <span className="font-mono">{isOnline ? badgeDict.online : badgeDict.offline}</span>
      </div>

      {/* Machine / Worker Identifier */}
      <div className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08] text-[#1d1d1f] dark:text-[#f5f5f7]">
        <Cpu className="w-3.5 h-3.5 text-[#6e6e73] dark:text-[#86868b]" />
        <span className="font-mono text-[11px] text-[#6e6e73] dark:text-[#86868b]">
          {badgeDict.workerLabel}
        </span>
        <span className="font-mono font-medium">{machineName}</span>
      </div>

      {/* Monthly AI Spend Badge & Budget Ceiling */}
      <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08] text-[#1d1d1f] dark:text-[#f5f5f7]">
        <DollarSign className="w-3.5 h-3.5 text-blue-500" />
        <span className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
          {badgeDict.monthlySpendLabel}
        </span>
        <span className="font-mono font-semibold text-[#1d1d1f] dark:text-white">
          {formattedSpend}
        </span>
        <span className="text-[10px] text-[#6e6e73] dark:text-[#86868b] border-l border-black/[0.08] dark:border-white/10 pl-2">
          {interpolateTranslation(badgeDict.ceilingLabel, { amount: formattedCeiling })}
        </span>
      </div>
    </div>
  );
}
