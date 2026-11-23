"use client";

import React from "react";
import { useTranslation } from "@/lib/i18n/context";
import {
  Activity,
  Database,
  Layers,
  Cloud,
  Sparkles,
  Video,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  Loader2,
  LucideIcon,
} from "lucide-react";

export type HealthCheckStatus = "healthy" | "warning" | "unhealthy";

export interface ServiceCheckDetail {
  status?: HealthCheckStatus;
  message?: string;
  latencyMs?: number;
  balanceUsd?: number;
}

export interface SystemHealthData {
  healthy?: boolean;
  timestamp?: string;
  checks?: {
    database?: ServiceCheckDetail;
    redis?: ServiceCheckDetail;
    storage?: ServiceCheckDetail;
    gemini?: ServiceCheckDetail;
    monid?: ServiceCheckDetail;
  };
}

interface ServiceItem {
  id: string;
  name: string;
  category: string;
  status: HealthCheckStatus;
  message: string;
  meta?: string;
  icon: LucideIcon;
}

interface SystemHealthPanelProps {
  health: SystemHealthData | null;
  onRefresh: () => Promise<void> | void;
  isLoading?: boolean;
}

export function SystemHealthPanel({
  health,
  onRefresh,
  isLoading = false,
}: SystemHealthPanelProps) {
  const { locale, dict } = useTranslation();
  const checks = health?.checks || {};
  const svcDict = dict.systemHealth.services;

  // Build service status array mapping
  const services: ServiceItem[] = [
    {
      id: "database",
      name: svcDict.database.name,
      category: svcDict.database.category,
      status: checks.database?.status || "healthy",
      message: checks.database?.message || svcDict.database.defaultMsg,
      meta: svcDict.database.meta,
      icon: Database,
    },
    {
      id: "queue",
      name: svcDict.queue.name,
      category: svcDict.queue.category,
      status: checks.redis?.status || "healthy",
      message: checks.redis?.message || svcDict.queue.defaultMsg,
      meta: svcDict.queue.meta,
      icon: Layers,
    },
    {
      id: "storage",
      name: svcDict.storage.name,
      category: svcDict.storage.category,
      status: checks.storage?.status || "healthy",
      message: checks.storage?.message || svcDict.storage.defaultMsg,
      meta: svcDict.storage.meta,
      icon: Cloud,
    },
    {
      id: "gemini",
      name: svcDict.gemini.name,
      category: svcDict.gemini.category,
      status:
        checks.gemini?.status === "healthy"
          ? "healthy"
          : checks.gemini?.status === "warning"
            ? "warning"
            : "unhealthy",
      message: checks.gemini?.message || svcDict.gemini.defaultMsg,
      meta: checks.gemini?.latencyMs
        ? `${checks.gemini.latencyMs}${svcDict.gemini.latencySuffix}`
        : "Gemini 3.8 Flash",
      icon: Sparkles,
    },
    {
      id: "monid",
      name: svcDict.monid.name,
      category: svcDict.monid.category,
      status:
        checks.monid?.status === "healthy"
          ? "healthy"
          : checks.monid?.status === "warning"
            ? "warning"
            : "unhealthy",
      message: checks.monid?.message || svcDict.monid.defaultMsg,
      meta:
        checks.monid?.balanceUsd !== undefined
          ? `${svcDict.monid.balancePrefix} $${checks.monid.balanceUsd.toFixed(2)}`
          : "Seedance 2.0",
      icon: Video,
    },
  ];

  const getStatusBadge = (status: HealthCheckStatus) => {
    switch (status) {
      case "healthy":
        return {
          bg: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
          icon: CheckCircle2,
          label: dict.systemHealth.statuses.healthy,
        };
      case "warning":
        return {
          bg: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30",
          icon: AlertTriangle,
          label: dict.systemHealth.statuses.warning,
        };
      case "unhealthy":
        return {
          bg: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30",
          icon: XCircle,
          label: dict.systemHealth.statuses.unhealthy,
        };
    }
  };

  return (
    <div className="space-y-6">
      {/* Panel Header with Refresh Button */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#0077b6] dark:text-[#00f3ff]" />
            {dict.systemHealth.title}
          </h3>
          <p className="text-xs text-[#6e6e73] dark:text-[#86868b] mt-0.5">
            {dict.systemHealth.subtitle}
          </p>
        </div>

        <button
          onClick={onRefresh}
          disabled={isLoading}
          className="apple-button-secondary px-3.5 py-1.5 text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {isLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0077b6] dark:text-[#00f3ff]" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5 text-[#0077b6] dark:text-[#00f3ff]" />
          )}
          <span>{dict.systemHealth.refreshButton}</span>
        </button>
      </div>

      {/* Services Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {services.map((service) => {
          const badge = getStatusBadge(service.status);
          const BadgeIcon = badge.icon;
          const ServiceIcon = service.icon;

          return (
            <div
              key={service.id}
              className="rounded-2xl border border-black/[0.08] dark:border-white/10 bg-white dark:bg-[#121214] p-4 flex flex-col justify-between shadow-xs space-y-3"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="w-8 h-8 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center text-[#1d1d1f] dark:text-white">
                    <ServiceIcon className="w-4 h-4 text-[#0077b6] dark:text-[#00f3ff]" />
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-mono uppercase font-semibold px-2 py-0.5 rounded-full border ${badge.bg}`}
                  >
                    <BadgeIcon className="w-3 h-3" />
                    <span>{badge.label}</span>
                  </span>
                </div>

                <div>
                  <h4 className="text-xs font-bold text-[#1d1d1f] dark:text-white tracking-tight">
                    {service.name}
                  </h4>
                  <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b] mt-0.5">
                    {service.category}
                  </p>
                </div>

                <p className="text-xs text-[#6e6e73] dark:text-[#86868b] leading-relaxed line-clamp-2">
                  {service.message}
                </p>
              </div>

              {service.meta && (
                <div className="pt-2 border-t border-black/[0.04] dark:border-white/[0.06] flex items-center justify-between text-[10px] font-mono text-[#6e6e73] dark:text-[#86868b]">
                  <span>{dict.systemHealth.detailsLabel}</span>
                  <span className="font-medium text-[#1d1d1f] dark:text-white">{service.meta}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Global Status Banner */}
      <div className="p-4 rounded-2xl bg-black/[0.02] dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#86868b]">
        <span>
          {dict.systemHealth.lastCheckLabel}{" "}
          {health?.timestamp
            ? new Date(health.timestamp).toLocaleTimeString(locale)
            : dict.systemHealth.justNow}
        </span>
        <span
          className={`font-mono font-semibold ${
            health?.healthy
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-amber-700 dark:text-amber-400"
          }`}
        >
          {health?.healthy
            ? dict.systemHealth.globalHealthy
            : dict.systemHealth.globalWarning}
        </span>
      </div>
    </div>
  );
}
