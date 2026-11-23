"use client";

import React from "react";
import { Cpu, Layers, Camera, Gauge } from "lucide-react";
import { useTranslation } from "@/lib/i18n/context";

export function ArchitectureBentoSection() {
  const { dict } = useTranslation();
  const b = dict.bento;

  const metrics = [
    { ...b.metrics.videoSize, color: "text-[#0077b6] dark:text-[#00f3ff]" },
    { ...b.metrics.monotonicFluidity, color: "text-[#0071e3] dark:text-[#2997ff]" },
    { ...b.metrics.moreRetention, color: "text-[#0077b6] dark:text-[#00f3ff]" },
    { ...b.metrics.googlePageSpeed, color: "text-emerald-600 dark:text-emerald-400" },
  ];

  const bentoCards = [
    {
      icon: Cpu,
      ...b.cards.gemini,
      accent: "text-[#0077b6] dark:text-[#00f3ff]",
      bg: "bg-[#2997ff]/10 dark:bg-[#00f3ff]/10 border-[#2997ff]/25 dark:border-[#00f3ff]/25",
      hover: "hover:border-[#2997ff]/50 dark:hover:border-[#00f3ff]/50",
    },
    {
      icon: Layers,
      ...b.cards.nanoBanana,
      accent: "text-[#0071e3] dark:text-[#2997ff]",
      bg: "bg-[#2997ff]/10 border-[#2997ff]/20",
      hover: "hover:border-[#2997ff]/45",
    },
    {
      icon: Camera,
      ...b.cards.seedance,
      accent: "text-[#0077b6] dark:text-[#00f3ff]",
      bg: "bg-[#00f3ff]/10 border-[#00f3ff]/25",
      hover: "hover:border-[#00f3ff]/50",
    },
    {
      icon: Gauge,
      ...b.cards.transcode,
      accent: "text-emerald-600 dark:text-emerald-400",
      bg: "bg-emerald-500/10 border-emerald-500/20",
      hover: "hover:border-emerald-500/40",
    },
  ];

  const comparisonRows = [
    { ...b.comparisonRows.downloadWeight, highlight: "green" as const },
    { ...b.comparisonRows.mobileFluidity, highlight: "green" as const },
    { ...b.comparisonRows.visualFidelity, highlight: "blue" as const },
    { ...b.comparisonRows.devTime, highlight: "green" as const },
    { ...b.comparisonRows.seoImpact, highlight: "green" as const },
  ];

  return (
    <>
      {/* Key Metrics Strip */}
      <section className="py-20 bg-background border-t border-black/[0.06] dark:border-white/[0.08] relative">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
            {metrics.map((m) => (
              <div key={m.label} className="p-1 rounded-[1.75rem] bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.08]">
                <div className="p-6 rounded-[calc(1.75rem-0.25rem)] bg-white dark:bg-[#121214] text-center space-y-1.5 shadow-sm">
                  <div className={`text-3xl sm:text-4xl font-extrabold ${m.color} tracking-tight`}>{m.value}</div>
                  <div className="text-xs font-semibold text-[#1d1d1f] dark:text-white uppercase tracking-wider">{m.label}</div>
                  <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">{m.sub}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bento Grid */}
      <section className="py-24 bg-[#fbfbfd] dark:bg-[#09090b] border-t border-black/[0.06] dark:border-white/[0.08] relative">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16 space-y-3">
            <span className="text-[11px] font-mono font-semibold uppercase tracking-widest text-[#0077b6] dark:text-[#00f3ff] px-3.5 py-1 rounded-full bg-[#0071e3]/10 dark:bg-[#00f3ff]/10 border border-[#0071e3]/25 dark:border-[#00f3ff]/30">
              {b.pipelineTag}
            </span>
            <h2 className="text-3xl sm:text-5xl font-extrabold text-[#1d1d1f] dark:text-white tracking-tight pt-2">
              {b.pipelineTitle}
            </h2>
            <p className="text-[#6e6e73] dark:text-[#86868b] text-sm sm:text-base max-w-xl mx-auto leading-relaxed">
              {b.pipelineSubtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {bentoCards.map((card) => {
              const Icon = card.icon;
              return (
                <div key={card.title} className={`p-1 rounded-[2rem] bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.08] ${card.hover} transition-colors`}>
                  <div className="p-6 rounded-[calc(2rem-0.25rem)] bg-white dark:bg-[#121214] h-full flex flex-col justify-between space-y-4 shadow-sm">
                    <div>
                      <div className={`p-3 rounded-2xl ${card.bg} ${card.accent} w-fit mb-4 border`}>
                        <Icon className="h-6 w-6" />
                      </div>
                      <h3 className="font-bold text-[#1d1d1f] dark:text-white text-lg mb-2 tracking-tight">{card.title}</h3>
                      <p className="text-xs text-[#6e6e73] dark:text-[#86868b] leading-relaxed">{card.description}</p>
                    </div>
                    <div className={`text-[11px] font-mono ${card.accent} pt-2 border-t border-black/[0.05] dark:border-white/[0.05]`}>
                      {card.tag}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Comparison Matrix */}
      <section className="py-24 bg-background border-t border-black/[0.06] dark:border-white/[0.08] relative">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mb-14 space-y-3">
            <span className="text-[11px] font-mono font-semibold uppercase tracking-widest text-[#0077b6] dark:text-[#00f3ff] px-3.5 py-1 rounded-full bg-[#0071e3]/10 dark:bg-[#00f3ff]/10 border border-[#0071e3]/25 dark:border-[#00f3ff]/30">
              {b.comparisonTag}
            </span>
            <h2 className="text-3xl sm:text-5xl font-extrabold text-[#1d1d1f] dark:text-white tracking-tight pt-2">
              {b.comparisonTitle}
            </h2>
            <p className="text-[#6e6e73] dark:text-[#e2e2e8]/75 text-sm sm:text-base">
              {b.comparisonSubtitle}
            </p>
          </div>

          <div className="p-1 rounded-[2rem] bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.08]">
            <div className="p-6 md:p-8 rounded-[calc(2rem-0.25rem)] bg-white dark:bg-[#121214] shadow-sm overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-black/[0.08] dark:border-white/10 font-mono text-[#6e6e73] dark:text-[#86868b] uppercase text-[11px]">
                    <th className="pb-4 font-semibold">{b.tableHeaderCriteria}</th>
                    <th className="pb-4 font-bold text-[#0077b6] dark:text-[#00f3ff]">{b.tableHeaderOrbitFlow}</th>
                    <th className="pb-4 font-medium text-[#6e6e73] dark:text-[#86868b]">{b.tableHeaderWebgl}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/5">
                  {comparisonRows.map((row) => (
                    <tr key={row.criteria} className="py-4">
                      <td className="py-4 font-medium text-[#1d1d1f] dark:text-white">{row.criteria}</td>
                      <td className={`py-4 font-bold ${row.highlight === "green" ? "text-emerald-600 dark:text-emerald-400" : "text-[#0077b6] dark:text-[#00f3ff]"}`}>{row.sw}</td>
                      <td className="py-4 text-red-600 dark:text-red-400 font-mono">{row.other}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
