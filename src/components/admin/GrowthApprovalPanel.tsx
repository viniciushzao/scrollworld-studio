"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Rocket,
  XCircle,
  RefreshCw,
} from "lucide-react";
import type {
  GrowthDashboardPayload,
  GrowthOpportunityDTO,
  GrowthStatusName,
} from "@/lib/db/growth-opportunity-repository";
import type { GrowthChannelName } from "@/lib/growth/direct-publishers";

const CHANNEL_OPTIONS: Array<GrowthChannelName | "ALL"> = [
  "ALL",
  "DEVTO",
  "GITHUB",
  "HUGGING_FACE",
  "KAGGLE",
  "REDDIT",
];

const STATUS_OPTIONS: Array<{ value: GrowthStatusName | "ALL"; label: string }> = [
  { value: "PENDING_APPROVAL", label: "Pendentes" },
  { value: "APPROVED", label: "Aprovados" },
  { value: "PUBLISHED", label: "Publicados" },
  { value: "FAILED", label: "Falhos" },
  { value: "ALL", label: "Todos" },
];

export function GrowthApprovalPanel() {
  const [payload, setPayload] = useState<GrowthDashboardPayload | null>(null);
  const [statusFilter, setStatusFilter] = useState<GrowthStatusName | "ALL">("PENDING_APPROVAL");
  const [channelFilter, setChannelFilter] = useState<GrowthChannelName | "ALL">("ALL");
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      if (channelFilter !== "ALL") qs.set("channel", channelFilter);
      const res = await fetch(`/api/admin/growth?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { success?: boolean; data?: GrowthDashboardPayload };
        if (json.success && json.data) {
          setPayload(json.data);
        }
      }
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, channelFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleDecision = async (
    item: GrowthOpportunityDTO,
    nextStatus: "APPROVED" | "REJECTED",
    publishNow: boolean
  ) => {
    setBusyId(item.id);
    setFeedback(null);
    try {
      const edited = draftEdits[item.id] ?? item.generatedAnswer ?? "";
      const res = await fetch("/api/admin/growth", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          status: nextStatus,
          generatedAnswer: edited.length >= 80 ? edited : undefined,
          publishNow,
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        directPublish?: {
          attempted?: boolean;
          success?: boolean;
          publishedUrl?: string;
          queuedForLocalSync?: boolean;
          message?: string;
          error?: string;
        };
      };

      if (!res.ok || !json.success) {
        setFeedback(`Erro: ${json.error || `HTTP ${res.status}`}`);
      } else if (json.directPublish?.success && json.directPublish.publishedUrl) {
        setFeedback(`Publicado em ${item.channel}: ${json.directPublish.publishedUrl}`);
      } else if (json.directPublish?.queuedForLocalSync) {
        setFeedback(
          json.directPublish.message ||
            `Aprovado para ${item.channel}. Execute --sync no PC local para concluir.`
        );
      } else if (json.directPublish?.error) {
        setFeedback(`Falha na publicacao (${item.channel}): ${json.directPublish.error}`);
      } else {
        setFeedback(`Status atualizado para ${nextStatus}.`);
      }
      await loadData();
    } catch {
      setFeedback("Erro de rede ao atualizar oportunidade.");
    } finally {
      setBusyId(null);
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback("Texto copiado para a area de transferencia.");
    } catch {
      setFeedback("Nao foi possivel copiar automaticamente.");
    }
  };

  const counts = payload?.counts ?? { pending: 0, approved: 0, published: 0, rejected: 0, total: 0 };
  const items = payload?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Pendentes", value: counts.pending, tone: "text-amber-600 dark:text-amber-400" },
          { label: "Aprovados (Fila)", value: counts.approved, tone: "text-[#0071e3] dark:text-[#00f3ff]" },
          { label: "Publicados", value: counts.published, tone: "text-emerald-600 dark:text-emerald-400" },
          { label: "Total Mapeado", value: counts.total, tone: "text-[#1d1d1f] dark:text-white" },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-zinc-900/60 p-4"
          >
            <div className="text-xs font-medium text-[#6e6e73] dark:text-[#86868b]">{kpi.label}</div>
            <div className={`text-2xl font-extrabold mt-1 ${kpi.tone}`}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {feedback && (
        <div className="rounded-xl border border-[#0071e3]/30 bg-[#0071e3]/10 dark:border-[#00f3ff]/30 dark:bg-[#00f3ff]/10 px-4 py-3 text-xs font-medium text-[#1d1d1f] dark:text-white break-all">
          {feedback}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setStatusFilter(opt.value)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                statusFilter === opt.value
                  ? "bg-[#1d1d1f] text-white dark:bg-white dark:text-black"
                  : "bg-black/[0.04] dark:bg-white/[0.06] text-[#6e6e73] dark:text-[#a1a1aa]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CHANNEL_OPTIONS.map((ch) => (
            <button
              key={ch}
              onClick={() => setChannelFilter(ch)}
              className={`h-8 px-2.5 rounded-lg text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                channelFilter === ch
                  ? "bg-[#0071e3] text-white dark:bg-[#00f3ff] dark:text-black"
                  : "bg-black/[0.04] dark:bg-white/[0.06] text-[#6e6e73] dark:text-[#a1a1aa]"
              }`}
            >
              {ch}
            </button>
          ))}
          <button
            onClick={() => void loadData()}
            disabled={isLoading}
            className="h-8 px-2.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] text-xs inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="text-xs text-[#6e6e73] dark:text-[#86868b] py-8 text-center">
          Carregando pautas de Parasite SEO...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-black/15 dark:border-white/15 p-8 text-center text-xs text-[#6e6e73] dark:text-[#86868b]">
          Nenhuma oportunidade neste filtro. Execute <code>growth-daemon.ts</code> para sincronizar pautas.
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const isDirectChannel =
              item.channel === "DEVTO" ||
              item.channel === "GITHUB" ||
              item.channel === "HUGGING_FACE";
            const currentText = draftEdits[item.id] ?? item.generatedAnswer ?? "";
            const isBusy = busyId === item.id;

            return (
              <div
                key={item.id}
                className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-zinc-900/60 p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-[#0071e3]/10 text-[#0071e3] dark:bg-[#00f3ff]/15 dark:text-[#00f3ff]">
                      {item.channel}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-black/[0.05] dark:bg-white/[0.08]">
                      {item.language}
                    </span>
                    <span className="text-[11px] font-mono text-[#6e6e73] dark:text-[#86868b]">
                      Score {item.intentScore} • {item.status}
                    </span>
                  </div>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0071e3] dark:text-[#00f3ff] hover:underline"
                  >
                    <span>{item.status === "PUBLISHED" ? "Ver Publicado" : "Destino"}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-white">{item.title}</h3>

                <textarea
                  value={currentText}
                  disabled={item.status === "PUBLISHED"}
                  onChange={(e) =>
                    setDraftEdits((prev) => ({ ...prev, [item.id]: e.target.value }))
                  }
                  rows={4}
                  className="w-full rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-black/30 p-3 text-xs text-[#1d1d1f] dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[#0071e3]"
                />

                <div className="flex flex-wrap items-center gap-2">
                  {item.status !== "PUBLISHED" && (
                    <button
                      disabled={isBusy}
                      onClick={() => void handleDecision(item, "APPROVED", isDirectChannel)}
                      className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isDirectChannel ? (
                        <Rocket className="w-3.5 h-3.5" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isBusy
                          ? "Publicando..."
                          : isDirectChannel
                            ? "Aprovar e Publicar Agora"
                            : "Aprovar (Sync Local)"}
                      </span>
                    </button>
                  )}

                  <button
                    onClick={() => void handleCopy(currentText)}
                    className="h-8 px-3 rounded-lg bg-black/[0.05] dark:bg-white/[0.08] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar Texto</span>
                  </button>

                  {item.status !== "PUBLISHED" && item.status !== "REJECTED" && (
                    <button
                      disabled={isBusy}
                      onClick={() => void handleDecision(item, "REJECTED", false)}
                      className="h-8 px-3 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Rejeitar</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
