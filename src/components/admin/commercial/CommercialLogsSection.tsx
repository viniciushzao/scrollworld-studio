"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useTranslation, interpolateTranslation } from "@/lib/i18n/context";
import {
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  Cpu,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
} from "lucide-react";

export interface AgentLogItem {
  id: string;
  interactionId: string;
  previousInteractionId?: string | null;
  agentName: string;
  thinkingLevel: "low" | "medium" | "high" | string;
  eventTrigger: string;
  actionSummary: string;
  outputPayloadJson?: unknown;
  tokensInput: number;
  tokensOutput: number;
  costUsd: number;
  status: "SUCCESS" | "ERROR" | "AWAITING_APPROVAL" | string;
  createdAt: string | Date;
}

export interface CommercialLogsSectionProps {
  logs: AgentLogItem[];
  isLoading?: boolean;
}

export function CommercialLogsSection({
  logs,
  isLoading = false,
}: CommercialLogsSectionProps) {
  const { dict } = useTranslation();
  const lDict = dict.adminCommercial.logs;
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedAgent, setSelectedAgent] = useState("ALL");
  const [selectedLevel, setSelectedLevel] = useState("ALL");
  const [selectedLog, setSelectedLog] = useState<AgentLogItem | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  const agentOptions = useMemo(
    () => [
      { value: "ALL", label: lDict.agentOptions.all },
      { value: "data-analyst", label: lDict.agentOptions.dataAnalyst },
      { value: "growth-pm", label: lDict.agentOptions.growthPm },
      { value: "ux-swe-optimizer", label: lDict.agentOptions.uxSweOptimizer },
      { value: "sales-assist", label: lDict.agentOptions.salesAssist },
      { value: "inside-sales-ae", label: lDict.agentOptions.insideSalesAe },
    ],
    [lDict.agentOptions]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedLog(null);
    };
    if (selectedLog) {
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }
  }, [selectedLog]);

  const normalize = (v: string = "") => v.toLowerCase().replace(/[-_\s]+/g, " ").trim();

  const filteredLogs = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return logs.filter((log) => {
      const interaction = (log.interactionId || "").toLowerCase();
      const agent = (log.agentName || "").toLowerCase();
      const summary = (log.actionSummary || "").toLowerCase();
      const trigger = (log.eventTrigger || "").toLowerCase();

      const matchesSearch =
        q === "" ||
        interaction.includes(q) ||
        agent.includes(q) ||
        summary.includes(q) ||
        trigger.includes(q);

      const matchesAgent =
        selectedAgent === "ALL" ||
        normalize(log.agentName) === normalize(selectedAgent) ||
        normalize(log.agentName).includes(normalize(selectedAgent));

      const matchesLevel =
        selectedLevel === "ALL" ||
        (log.thinkingLevel || "").toLowerCase() === selectedLevel.toLowerCase();

      return matchesSearch && matchesAgent && matchesLevel;
    });
  }, [logs, searchTerm, selectedAgent, selectedLevel]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const paginatedLogs = filteredLogs.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const formatCost = (cost: number) => `$${(Number(cost) || 0).toFixed(6)}`;

  const getThinkingBadgeClass = (level: string = "") => {
    if (level.toLowerCase() === "high") return "bg-[#00f3ff]/10 text-[#0077b6] dark:text-[#00f3ff] border-[#00f3ff]/30";
    if (level.toLowerCase() === "medium") return "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20";
    return "bg-neutral-500/10 text-neutral-600 dark:text-neutral-400 border-neutral-500/20";
  };

  const getStatusBadge = (status: string = "") => {
    if (status === "SUCCESS") {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="w-3 h-3" />
          {lDict.statuses.success}
        </span>
      );
    }
    if (status === "ERROR") {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-600 dark:text-red-400">
          <XCircle className="w-3 h-3" />
          {lDict.statuses.error}
        </span>
      );
    }
    if (status === "AWAITING_APPROVAL") {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
          <Clock className="w-3 h-3" />
          {lDict.statuses.pending}
        </span>
      );
    }
    return <span className="text-[10px] text-[#6e6e73] dark:text-[#86868b]">{status}</span>;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
            <Cpu className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#1d1d1f] dark:text-white flex items-center gap-2">
              {lDict.title}
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-blue-500/15 text-blue-700 dark:text-blue-300">
                {interpolateTranslation(lDict.eventsCount, { count: filteredLogs.length })}
              </span>
            </h2>
            <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
              {lDict.subtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#6e6e73] dark:text-[#86868b]" />
            <input
              type="text"
              placeholder={lDict.searchPlaceholder}
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
              className="pl-8 pr-3 py-1.5 rounded-xl text-xs bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/10 text-[#1d1d1f] dark:text-white placeholder-[#6e6e73] dark:placeholder-[#86868b] focus:outline-none focus:ring-1 focus:ring-[#0071e3]"
            />
          </div>

          <select
            value={selectedAgent}
            onChange={(e) => { setSelectedAgent(e.target.value); setCurrentPage(1); }}
            className="px-2.5 py-1.5 rounded-xl text-xs bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/10 text-[#1d1d1f] dark:text-white focus:outline-none"
          >
            {agentOptions.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-white dark:bg-[#18181b]">{opt.label}</option>
            ))}
          </select>

          <select
            value={selectedLevel}
            onChange={(e) => { setSelectedLevel(e.target.value); setCurrentPage(1); }}
            className="px-2.5 py-1.5 rounded-xl text-xs bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/10 text-[#1d1d1f] dark:text-white focus:outline-none"
          >
            <option value="ALL" className="bg-white dark:bg-[#18181b]">{lDict.levelOptions.all}</option>
            <option value="low" className="bg-white dark:bg-[#18181b]">{lDict.levelOptions.low}</option>
            <option value="medium" className="bg-white dark:bg-[#18181b]">{lDict.levelOptions.medium}</option>
            <option value="high" className="bg-white dark:bg-[#18181b]">{lDict.levelOptions.high}</option>
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="py-12 flex flex-col items-center justify-center text-[#6e6e73] dark:text-[#86868b] gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-[#0071e3]" />
          <span className="text-xs">{lDict.loading}</span>
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="p-8 rounded-2xl bg-black/[0.02] dark:bg-white/[0.02] border border-black/[0.06] dark:border-white/[0.08] text-center text-xs text-[#6e6e73] dark:text-[#86868b]">
          {lDict.empty}
        </div>
      ) : (
        <div className="rounded-2xl border border-black/[0.08] dark:border-white/10 bg-white dark:bg-[#121214] overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-black/[0.02] dark:bg-white/[0.03] border-b border-black/[0.06] dark:border-white/[0.08] text-[11px] text-[#6e6e73] dark:text-[#86868b] font-mono uppercase">
                <tr>
                  <th className="py-2.5 px-3">{lDict.columns.interactionId}</th>
                  <th className="py-2.5 px-3">{lDict.columns.agent}</th>
                  <th className="py-2.5 px-3">{lDict.columns.thinking}</th>
                  <th className="py-2.5 px-3">{lDict.columns.trigger}</th>
                  <th className="py-2.5 px-3">{lDict.columns.summary}</th>
                  <th className="py-2.5 px-3">{lDict.columns.tokens}</th>
                  <th className="py-2.5 px-3">{lDict.columns.cost}</th>
                  <th className="py-2.5 px-3">{lDict.columns.status}</th>
                  <th className="py-2.5 px-3 text-right">{lDict.columns.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.06]">
                {paginatedLogs.map((log) => {
                  const totalTokens = (log.tokensInput || 0) + (log.tokensOutput || 0);
                  return (
                    <tr key={log.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors">
                      <td className="py-3 px-3 font-mono text-[11px] text-[#0071e3] font-medium">{log.interactionId}</td>
                      <td className="py-3 px-3 font-medium text-[#1d1d1f] dark:text-white">{log.agentName}</td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${getThinkingBadgeClass(log.thinkingLevel)}`}>
                          {log.thinkingLevel}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-[#6e6e73] dark:text-[#86868b]">{log.eventTrigger}</td>
                      <td className="py-3 px-3 text-[#1d1d1f] dark:text-[#f5f5f7] max-w-xs truncate" title={log.actionSummary}>{log.actionSummary}</td>
                      <td className="py-3 px-3 font-mono text-[11px] text-[#6e6e73] dark:text-[#86868b]">
                        {(log.tokensInput ?? 0).toLocaleString()} / {(log.tokensOutput ?? 0).toLocaleString()}
                        <span className="text-[9px] block text-[#6e6e73] dark:text-[#86868b]">
                          ({totalTokens.toLocaleString()} {lDict.totalTokensSuffix})
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">{formatCost(log.costUsd)}</td>
                      <td className="py-3 px-3">{getStatusBadge(log.status)}</td>
                      <td className="py-3 px-3 text-right">
                        {log.outputPayloadJson != null && (
                          <button
                            onClick={() => setSelectedLog(log)}
                            className="p-1 rounded-md text-[#6e6e73] dark:text-[#86868b] hover:text-[#0071e3] transition-colors cursor-pointer"
                            title={lDict.viewPayloadTitle}
                            aria-label={lDict.viewPayloadTitle}
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-2.5 border-t border-black/[0.06] dark:border-white/[0.08] text-xs text-[#6e6e73] dark:text-[#86868b]">
              <span>
                {interpolateTranslation(lDict.paginationLabel, {
                  current: currentPage,
                  total: totalPages,
                  count: filteredLogs.length,
                })}
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="p-1 rounded-md hover:bg-black/[0.04] dark:hover:bg-white/[0.06] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="p-1 rounded-md hover:bg-black/[0.04] dark:hover:bg-white/[0.06] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Payload Modal */}
      {selectedLog && (
        <div
          onClick={() => setSelectedLog(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#18181b] border border-black/10 dark:border-white/10 shadow-2xl p-5 space-y-3"
          >
            <div className="flex items-center justify-between pb-2 border-b border-black/[0.06] dark:border-white/[0.08]">
              <span className="font-mono text-xs font-semibold text-[#0071e3]">
                {selectedLog.interactionId} — {lDict.outputPayloadSuffix}
              </span>
              <button
                onClick={() => setSelectedLog(null)}
                className="text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white cursor-pointer"
                aria-label={lDict.modalCloseLabel}
              >
                ✕
              </button>
            </div>
            <pre className="p-3 rounded-xl bg-black/[0.04] dark:bg-white/[0.04] text-[11px] font-mono overflow-auto max-h-80">
              {JSON.stringify(selectedLog.outputPayloadJson, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
