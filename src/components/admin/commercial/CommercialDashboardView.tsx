"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useTranslation } from "@/lib/i18n/context";
import {
  Bot,
  RefreshCw,
  ArrowLeft,
  BarChart3,
  Inbox,
  FileCode2,
} from "lucide-react";
import {
  CommercialStatusBadge,
  CommercialHeartbeatData,
} from "./CommercialStatusBadge";
import {
  CommercialMetricsGrid,
  CommercialMetricsData,
} from "./CommercialMetricsGrid";
import {
  CommercialApprovalsSection,
  ApprovalItem,
} from "./CommercialApprovalsSection";
import {
  CommercialLogsSection,
  AgentLogItem,
} from "./CommercialLogsSection";

export interface CommercialDashboardData {
  metrics: CommercialMetricsData | null;
  heartbeat: CommercialHeartbeatData | null;
  pendingApprovals: ApprovalItem[];
  logs: AgentLogItem[];
}

export interface CommercialDashboardViewProps {
  initialData?: CommercialDashboardData | null;
  isLoading?: boolean;
  onRefresh?: () => Promise<void>;
  onDecideApproval?: (approvalId: string, status: "APPROVED" | "REJECTED") => Promise<void>;
}

export function CommercialDashboardView({
  initialData,
  isLoading = false,
  onRefresh,
  onDecideApproval,
}: CommercialDashboardViewProps) {
  const { dict } = useTranslation();
  const pageDict = dict.adminCommercial.page;
  const [activeTab, setActiveTab] = useState<"overview" | "approvals" | "logs">("overview");

  const metrics = initialData?.metrics || null;
  const heartbeat = initialData?.heartbeat || null;
  const approvals = initialData?.pendingApprovals || [];
  const logs = initialData?.logs || [];

  const pendingApprovalsCount = approvals.filter((a) => a.status === "PENDING").length;

  return (
    <div className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in duration-300">
      {/* =================================================================== */}
      {/* Top Header & Autonomous Commercial Status                           */}
      {/* =================================================================== */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-black/[0.06] dark:border-white/[0.08]">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono text-[#0077b6] dark:text-[#00f3ff] uppercase tracking-wider font-semibold">
            <Bot className="w-3.5 h-3.5" />
            <span>{pageDict.badge}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1d1d1f] dark:text-white">
            {pageDict.title}
          </h1>
          <p className="text-xs text-[#6e6e73] dark:text-[#86868b]">
            {pageDict.subtitle}
          </p>
        </div>

        {/* Right Action Bar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <CommercialStatusBadge heartbeat={heartbeat} isLoading={isLoading} />

          <Link
            href="/admin"
            className="apple-button-secondary h-9 px-3.5 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{pageDict.backToAdmin}</span>
          </Link>

          {onRefresh && (
            <button
              onClick={onRefresh}
              disabled={isLoading}
              className="apple-button-primary h-9 px-3.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
              <span>{pageDict.refreshButton}</span>
            </button>
          )}
        </div>
      </div>

      {/* =================================================================== */}
      {/* Navigation Tabs Bar                                                 */}
      {/* =================================================================== */}
      <div
        role="tablist"
        aria-label={pageDict.tablistLabel}
        className="flex items-center gap-2 border-b border-black/[0.06] dark:border-white/[0.08] pb-1 overflow-x-auto"
      >
        <button
          role="tab"
          aria-selected={activeTab === "overview"}
          onClick={() => setActiveTab("overview")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
            activeTab === "overview"
              ? "bg-[#2997ff] text-white dark:bg-[#00f3ff] dark:text-black shadow-xs font-semibold"
              : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span>{pageDict.tabOverview}</span>
        </button>

        <button
          role="tab"
          aria-selected={activeTab === "approvals"}
          onClick={() => setActiveTab("approvals")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
            activeTab === "approvals"
              ? "bg-[#2997ff] text-white dark:bg-[#00f3ff] dark:text-black shadow-xs font-semibold"
              : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
          }`}
        >
          <Inbox className="w-3.5 h-3.5" />
          <span>{pageDict.tabApprovals}</span>
          {pendingApprovalsCount > 0 && (
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                activeTab === "approvals"
                  ? "bg-white text-[#0071e3]"
                  : "bg-amber-600 text-white"
              }`}
            >
              {pendingApprovalsCount}
            </span>
          )}
        </button>

        <button
          role="tab"
          aria-selected={activeTab === "logs"}
          onClick={() => setActiveTab("logs")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
            activeTab === "logs"
              ? "bg-[#2997ff] text-white dark:bg-[#00f3ff] dark:text-black shadow-xs font-semibold"
              : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
          }`}
        >
          <FileCode2 className="w-3.5 h-3.5" />
          <span>{pageDict.tabLogs}</span>
        </button>
      </div>

      {/* =================================================================== */}
      {/* Active Tab Panel Content                                            */}
      {/* =================================================================== */}
      {activeTab === "overview" && (
        <div className="space-y-8">
          <CommercialMetricsGrid metrics={metrics} isLoading={isLoading} />
          <CommercialApprovalsSection
            approvals={approvals}
            isLoading={isLoading}
            onDecide={onDecideApproval}
          />
          <CommercialLogsSection logs={logs} isLoading={isLoading} />
        </div>
      )}

      {activeTab === "approvals" && (
        <CommercialApprovalsSection
          approvals={approvals}
          isLoading={isLoading}
          onDecide={onDecideApproval}
        />
      )}

      {activeTab === "logs" && (
        <CommercialLogsSection logs={logs} isLoading={isLoading} />
      )}
    </div>
  );
}
