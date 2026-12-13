"use client";

import React from "react";
import { ShieldAlert, Ban, HardDriveDownload, Timer } from "lucide-react";
import type { BotDefenseTelemetryReport } from "@/lib/db/bot-defense-repository";

interface BotDefenseTelemetryCardProps {
  data: BotDefenseTelemetryReport | null;
  isLoading: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

export function BotDefenseTelemetryCard({
  data,
  isLoading,
}: BotDefenseTelemetryCardProps) {
  const mitigated = data?.mitigatedSessions ?? 0;
  const blockedProbes = data?.blockedProbes ?? 0;
  const savedBytes = formatBytes(data?.estimatedSavedMp4Bytes ?? 0);
  const tarpitSlots = data?.activeTarpitSlots ?? 0;
  const incidents = data?.recentIncidents ?? [];

  return (
    <section className="rounded-2xl border border-black/[0.08] dark:border-white/10 bg-white dark:bg-[#121214] p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[#1d1d1f] dark:text-white flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#0071e3] dark:text-[#00f3ff]" />
            <span>Bot Defense Telemetry (System-One $0)</span>
          </h2>
          <p className="text-xs text-[#6e6e73] dark:text-[#86868b] mt-0.5">
            {data
              ? `${data.verifiedHumanSessions} humanos verificados de ${data.trackedSessions} sessões ativas`
              : isLoading
              ? "Carregando telemetria..."
              : "Sem dados registrados ainda."}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6e6e73] dark:text-[#86868b]">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Sessões Mitigadas</span>
          </div>
          <div className="text-xl font-bold text-[#1d1d1f] dark:text-white mt-1">
            {mitigated}
          </div>
        </div>

        <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6e6e73] dark:text-[#86868b]">
            <Ban className="w-3.5 h-3.5" />
            <span>Probes Bloqueados</span>
          </div>
          <div className="text-xl font-bold text-[#1d1d1f] dark:text-white mt-1">
            {blockedProbes}
          </div>
        </div>

        <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6e6e73] dark:text-[#86868b]">
            <HardDriveDownload className="w-3.5 h-3.5" />
            <span>Banda .mp4 Economizada</span>
          </div>
          <div className="text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
            {savedBytes}
          </div>
        </div>

        <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6e6e73] dark:text-[#86868b]">
            <Timer className="w-3.5 h-3.5" />
            <span>Slots Tarpit Ativos</span>
          </div>
          <div className="text-xl font-bold text-[#1d1d1f] dark:text-white mt-1">
            {tarpitSlots} / 50
          </div>
        </div>
      </div>

      {incidents.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-black/[0.06] dark:border-white/[0.08]">
          <table className="w-full text-left text-xs">
            <thead className="bg-black/[0.03] dark:bg-white/[0.04] text-[#6e6e73] dark:text-[#86868b]">
              <tr>
                <th className="px-3 py-2 font-medium">Sessão</th>
                <th className="px-3 py-2 font-medium">Classe</th>
                <th className="px-3 py-2 font-medium">Decisão</th>
                <th className="px-3 py-2 font-medium">Rota</th>
                <th className="px-3 py-2 font-medium text-right">.mp4</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {incidents.map((item) => (
                <tr key={item.id}>
                  <td className="px-3 py-2 font-mono text-[11px]">{item.sessionHash}</td>
                  <td className="px-3 py-2">{item.classification}</td>
                  <td className="px-3 py-2 font-semibold">{item.decision}</td>
                  <td className="px-3 py-2 font-mono text-[11px] truncate max-w-[200px]">
                    {item.pathname}
                  </td>
                  <td className="px-3 py-2 text-right">{formatBytes(item.mp4Bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
