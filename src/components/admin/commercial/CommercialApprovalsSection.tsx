"use client";

import React, { useState } from "react";
import { useTranslation, interpolateTranslation } from "@/lib/i18n/context";
import {
  Inbox,
  Mail,
  Send,
  XCircle,
  Eye,
  CheckCircle2,
  Clock,
  Loader2,
  AlertCircle,
} from "lucide-react";

interface ParsedApprovalPayload {
  to?: string;
  subject?: string;
  bodyText?: string;
  raw?: string;
}

export interface ApprovalItem {
  id: string;
  agentName: string;
  actionType: "EMAIL_DISPATCH" | "SALES_PROPOSAL" | "GITHUB_PR" | string;
  title: string;
  description: string;
  payloadJson: unknown;
  status: "PENDING" | "APPROVED" | "REJECTED" | string;
  decidedAt?: string | Date | null;
  executedByLocalPc?: boolean;
  createdAt: string | Date;
}

export interface CommercialApprovalsSectionProps {
  approvals: ApprovalItem[];
  isLoading?: boolean;
  onDecide?: (approvalId: string, status: "APPROVED" | "REJECTED") => Promise<void>;
}

export function CommercialApprovalsSection({
  approvals,
  isLoading = false,
  onDecide,
}: CommercialApprovalsSectionProps) {
  const { locale, dict } = useTranslation();
  const aDict = dict.adminCommercial.approvals;
  const [selectedApproval, setSelectedApproval] = useState<ApprovalItem | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const pendingList = approvals.filter((a) => a.status === "PENDING");

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedApproval(null);
      }
    };
    if (selectedApproval) {
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }
  }, [selectedApproval]);

  const formatCreatedAt = (dateVal: string | Date) => {
    try {
      const d = new Date(dateVal);
      return isNaN(d.getTime()) ? aDict.recentDate : d.toLocaleString(locale);
    } catch {
      return aDict.recentDate;
    }
  };

  const handleAction = async (id: string, status: "APPROVED" | "REJECTED") => {
    if (!onDecide) return;
    setProcessingId(id);
    setActionError(null);
    try {
      await onDecide(id, status);
      if (selectedApproval?.id === id) {
        setSelectedApproval(null);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "";
      setActionError(message || aDict.actionErrorFallback);
    } finally {
      setProcessingId(null);
    }
  };

  const parsePayload = (payload: unknown): ParsedApprovalPayload => {
    if (!payload) return {};
    if (typeof payload === "string") {
      try {
        const parsed: unknown = JSON.parse(payload);
        if (typeof parsed === "object" && parsed !== null) {
          return parsed as ParsedApprovalPayload;
        }
        return { raw: payload };
      } catch {
        return { raw: payload };
      }
    }
    if (typeof payload === "object") {
      return payload as ParsedApprovalPayload;
    }
    return {};
  };

  const selectedPayload = selectedApproval ? parsePayload(selectedApproval.payloadJson) : null;

  return (
    <div className="space-y-4">
      {/* Header & Counter */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400">
            <Inbox className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#1d1d1f] dark:text-white flex items-center gap-2">
              {aDict.title}
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-600 text-white">
                {interpolateTranslation(
                  pendingList.length === 1 ? aDict.pendingSingular : aDict.pendingPlural,
                  { count: pendingList.length }
                )}
              </span>
            </h2>
            <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
              {aDict.subtitle}
            </p>
          </div>
        </div>
      </div>

      {actionError && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Loading State */}
      {isLoading ? (
        <div className="py-12 flex flex-col items-center justify-center text-[#6e6e73] dark:text-[#86868b] gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-[#0071e3]" />
          <span className="text-xs">{aDict.loading}</span>
        </div>
      ) : pendingList.length === 0 ? (
        /* Empty State */
        <div className="p-8 rounded-2xl bg-black/[0.02] dark:bg-white/[0.02] border border-black/[0.06] dark:border-white/[0.08] text-center space-y-2">
          <div className="w-10 h-10 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <h3 className="text-xs font-semibold text-[#1d1d1f] dark:text-white">
            {aDict.emptyTitle}
          </h3>
          <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b] max-w-md mx-auto">
            {aDict.emptySubtitle}
          </p>
        </div>
      ) : (
        /* Approvals List */
        <div className="grid grid-cols-1 gap-3">
          {pendingList.map((item) => {
            const payload = parsePayload(item.payloadJson);
            const isProcessing = processingId === item.id;

            return (
              <div
                key={item.id}
                className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#121214] border border-black/[0.08] dark:border-white/10 shadow-xs hover:border-[#0071e3]/30 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-[#00f3ff]/10 text-[#0077b6] dark:text-[#00f3ff] border border-[#00f3ff]/30">
                      {item.agentName}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                      {item.actionType}
                    </span>
                    <span className="text-[10px] text-[#6e6e73] dark:text-[#86868b] flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatCreatedAt(item.createdAt)}
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-white truncate">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[#6e6e73] dark:text-[#86868b] line-clamp-2">
                    {item.description}
                  </p>

                  {payload.to && (
                    <div className="text-[11px] font-mono text-[#6e6e73] dark:text-[#86868b] flex items-center gap-1.5 pt-0.5">
                      <Mail className="w-3 h-3 text-[#0071e3]" />
                      <span>{aDict.recipientLabel}</span>
                      <span className="text-[#1d1d1f] dark:text-white font-medium">{payload.to}</span>
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => setSelectedApproval(item)}
                    className="apple-button-secondary px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    title={aDict.detailsTitle}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{aDict.detailsButton}</span>
                  </button>

                  <button
                    onClick={() => handleAction(item.id, "REJECTED")}
                    disabled={isProcessing}
                    className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 border border-red-500/20 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>{aDict.rejectButton}</span>
                  </button>

                  <button
                    onClick={() => handleAction(item.id, "APPROVED")}
                    disabled={isProcessing}
                    className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isProcessing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>{aDict.approveAndDispatchButton}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Preview */}
      {selectedApproval && selectedPayload && (
        <div
          onClick={() => setSelectedApproval(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#18181b] border border-black/10 dark:border-white/10 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-black/[0.06] dark:border-white/[0.08]">
              <div>
                <span className="text-[10px] font-mono text-[#0077b6] dark:text-[#00f3ff] uppercase font-semibold">
                  {selectedApproval.agentName} • {selectedApproval.actionType}
                </span>
                <h3 className="text-base font-bold text-[#1d1d1f] dark:text-white">
                  {selectedApproval.title}
                </h3>
              </div>
              <button
                onClick={() => setSelectedApproval(null)}
                className="p-1 rounded-lg text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white cursor-pointer"
                aria-label={aDict.modalCloseLabel}
              >
                ✕
              </button>
            </div>

            {actionError && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{actionError}</span>
              </div>
            )}

            <div className="space-y-3 max-h-[60vh] overflow-y-auto text-xs">
              <div>
                <span className="font-semibold text-[#6e6e73] dark:text-[#86868b]">{aDict.modalDescriptionLabel}</span>
                <p className="text-[#1d1d1f] dark:text-white mt-0.5">{selectedApproval.description}</p>
              </div>
              {selectedPayload.to && (
                <div>
                  <span className="font-semibold text-[#6e6e73] dark:text-[#86868b]">{aDict.modalRecipientLabel}</span>
                  <p className="font-mono text-[#0071e3] mt-0.5">{selectedPayload.to}</p>
                </div>
              )}
              {selectedPayload.subject && (
                <div>
                  <span className="font-semibold text-[#6e6e73] dark:text-[#86868b]">{aDict.modalSubjectLabel}</span>
                  <p className="font-medium text-[#1d1d1f] dark:text-white mt-0.5">{selectedPayload.subject}</p>
                </div>
              )}
              {selectedPayload.bodyText && (
                <div>
                  <span className="font-semibold text-[#6e6e73] dark:text-[#86868b]">{aDict.modalBodyLabel}</span>
                  <div className="p-3 mt-1 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.08] font-mono text-[11px] whitespace-pre-wrap">
                    {selectedPayload.bodyText}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]">
              <button
                onClick={() => handleAction(selectedApproval.id, "REJECTED")}
                disabled={processingId === selectedApproval.id}
                className="px-4 py-2 rounded-full text-xs font-semibold bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-all cursor-pointer disabled:opacity-50"
              >
                {aDict.rejectButton}
              </button>
              <button
                onClick={() => handleAction(selectedApproval.id, "APPROVED")}
                disabled={processingId === selectedApproval.id}
                className="px-4 py-2 rounded-full text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                {processingId === selectedApproval.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>{aDict.approveAndDispatchButton}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
