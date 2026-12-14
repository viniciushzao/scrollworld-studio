"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useTranslation } from "@/lib/i18n/context";
import { useSessionUser } from "@/components/layout/UserNav";
import { FunnelMetricsReport } from "@/lib/analytics/types";
import { FunnelAnalyticsPanel } from "@/components/admin/FunnelAnalyticsPanel";
import { SystemHealthPanel, SystemHealthData } from "@/components/admin/SystemHealthPanel";
import { BotDefenseTelemetryCard } from "@/components/admin/BotDefenseTelemetryCard";
import { GrowthApprovalPanel } from "@/components/admin/GrowthApprovalPanel";
import type { BotDefenseTelemetryReport } from "@/lib/db/bot-defense-repository";
import {
  Shield,
  Activity,
  BarChart3,
  ArrowLeft,
  RefreshCw,
  Bot,
  Rocket,
  Mail,
  ExternalLink,
} from "lucide-react";

export default function AdminPage() {
  const { dict } = useTranslation();
  const sessionUser = useSessionUser();
  const isMailHubOwner =
    sessionUser?.role === "ADMIN" &&
    sessionUser?.email?.trim().toLowerCase() === "vihsp14@gmail.com";
  const [funnelData, setFunnelData] = useState<FunnelMetricsReport | null>(null);
  const [healthData, setHealthData] = useState<SystemHealthData | null>(null);
  const [botDefenseData, setBotDefenseData] = useState<BotDefenseTelemetryReport | null>(null);
  const [activeTab, setActiveTab] = useState<"funnel" | "health" | "growth">("funnel");
  const [isLoading, setIsLoading] = useState(true);

  const fetchAdminData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [funnelRes, healthRes, botDefenseRes] = await Promise.all([
        fetch("/api/analytics/funnel", { cache: "no-store" }).catch(() => null),
        fetch("/api/health", { cache: "no-store" }).catch(() => null),
        fetch("/api/admin/bot-defense", { cache: "no-store" }).catch(() => null),
      ]);

      if (funnelRes && funnelRes.ok) {
        const json = await funnelRes.json();
        if (json.success && json.data) {
          setFunnelData(json.data);
        }
      }

      if (healthRes && healthRes.ok) {
        const json: SystemHealthData = await healthRes.json();
        setHealthData(json);
      }

      if (botDefenseRes && botDefenseRes.ok) {
        const json = (await botDefenseRes.json()) as {
          success?: boolean;
          data?: BotDefenseTelemetryReport;
        };
        if (json.success && json.data) {
          setBotDefenseData(json.data);
        }
      }
    } catch (err) {
      console.warn("[AdminPage] Error loading admin telemetry:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAdminData();
  }, [fetchAdminData]);

  return (
    <div className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in duration-300">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/[0.06] dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-[#0077b6] dark:text-[#00f3ff] uppercase tracking-wider font-semibold">
            <Shield className="w-3.5 h-3.5" />
            <span>{dict.admin.badge}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1d1d1f] dark:text-white mt-1">
            {dict.admin.title}
          </h1>
          <p className="text-xs text-[#6e6e73] dark:text-[#86868b] mt-0.5">
            {dict.admin.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isMailHubOwner && (
            <>
              <Link
                href="/admin/mail/hub"
                target="_blank"
                rel="noopener noreferrer"
                className="apple-button-primary h-9 px-3.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Abrir Mail Hub (Gmail)</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
              <Link
                href="/admin/mail"
                className="apple-button-secondary h-9 px-3.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap border border-[#0071e3]/40 dark:border-[#00f3ff]/30 text-[#0077b6] dark:text-[#00f3ff] hover:bg-[#0071e3]/10 dark:hover:bg-[#00f3ff]/10 transition-all"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Email & Prospecção</span>
              </Link>
            </>
          )}

          <Link
            href="/admin/comercial"
            className="apple-button-secondary h-9 px-3.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap border border-[#0071e3]/40 dark:border-[#00f3ff]/30 text-[#0077b6] dark:text-[#00f3ff] hover:bg-[#0071e3]/10 dark:hover:bg-[#00f3ff]/10 transition-all"
          >
            <Bot className="w-3.5 h-3.5" />
            <span>{dict.admin.ctaAutonomousCommercial}</span>
          </Link>

          <Link
            href="/dashboard"
            className="apple-button-secondary h-9 px-3.5 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{dict.admin.ctaBackToDashboard}</span>
          </Link>

          <button
            onClick={fetchAdminData}
            disabled={isLoading}
            className="apple-button-primary h-9 px-3.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span>{dict.admin.refreshButton}</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-black/[0.06] dark:border-white/[0.08] pb-2 overflow-x-auto">
        <button
          onClick={() => setActiveTab("funnel")}
          className={`inline-flex items-center gap-2 h-9 px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
            activeTab === "funnel"
              ? "bg-[#2997ff] text-white dark:bg-[#00f3ff] dark:text-black shadow-sm font-semibold"
              : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span>{dict.admin.tabFunnel}</span>
        </button>

        <button
          onClick={() => setActiveTab("health")}
          className={`inline-flex items-center gap-2 h-9 px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
            activeTab === "health"
              ? "bg-[#2997ff] text-white dark:bg-[#00f3ff] dark:text-black shadow-sm font-semibold"
              : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>{dict.admin.tabHealth}</span>
        </button>

        <button
          onClick={() => setActiveTab("growth")}
          className={`inline-flex items-center gap-2 h-9 px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
            activeTab === "growth"
              ? "bg-[#2997ff] text-white dark:bg-[#00f3ff] dark:text-black shadow-sm font-semibold"
              : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
          }`}
        >
          <Rocket className="w-3.5 h-3.5" />
          <span>Parasite SEO</span>
        </button>
      </div>

      {/* Main Panels */}
      {activeTab === "funnel" ? (
        <FunnelAnalyticsPanel metrics={funnelData} isLoading={isLoading} />
      ) : activeTab === "growth" ? (
        <GrowthApprovalPanel />
      ) : (
        <div className="space-y-6">
          <SystemHealthPanel
            health={healthData}
            onRefresh={fetchAdminData}
            isLoading={isLoading}
          />
          <BotDefenseTelemetryCard data={botDefenseData} isLoading={isLoading} />
        </div>
      )}
    </div>
  );
}
