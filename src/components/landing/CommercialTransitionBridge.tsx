"use client";

import React from "react";
import { ArrowDown, TrendingUp, Layers } from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { useTranslation } from "@/lib/i18n/context";

export function CommercialTransitionBridge({ asH1 = false }: { asH1?: boolean } = {}) {
  const { dict } = useTranslation();
  const cb = dict.commercialBridge;
  const HeadingTag = asH1 ? "h1" : "h2";

  return (
    <section className="relative w-full max-w-full bg-black text-white py-16 sm:py-20 px-4 sm:px-6 lg:px-8 border-t border-b border-white/10 overflow-hidden">
      {/* Background radial glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[300px] sm:w-[600px] h-[200px] sm:h-[300px] bg-cyan-500/10 blur-[100px] sm:blur-[140px] pointer-events-none rounded-full" />

      <div className="relative max-w-5xl mx-auto text-center space-y-6">
        <div className="inline-flex items-center gap-2 rounded-full bg-cyan-500/10 border border-cyan-500/30 px-4 py-1.5 text-xs text-cyan-400 font-mono tracking-wide">
          <OrbitFlowIcon size={14} />
          <span>{cb.badge}</span>
        </div>

        <HeadingTag className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight">
          {cb.titleStart} <br />
          <span className="bg-gradient-to-r from-cyan-400 via-teal-300 to-blue-500 bg-clip-text text-transparent">
            {cb.titleHighlight}
          </span>
        </HeadingTag>

        <p className="text-zinc-400 text-sm sm:text-base max-w-2xl mx-auto leading-relaxed">
          {cb.description}
        </p>

        {/* Feature Highlights Pills */}
        <div className="pt-2 flex flex-wrap items-center justify-center gap-3 text-xs font-mono">
          <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/5 border border-white/10 text-zinc-300">
            <TrendingUp className="h-3.5 w-3.5 text-cyan-400" />
            <span>{cb.pillRetention}</span>
          </div>
          <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/5 border border-white/10 text-zinc-300">
            <Layers className="h-3.5 w-3.5 text-blue-400" />
            <span>{cb.pillScenes}</span>
          </div>
          <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/5 border border-white/10 text-zinc-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>{cb.pillNoBuffer}</span>
          </div>
        </div>

        <div className="pt-6 flex items-center justify-center gap-2 text-xs font-mono text-cyan-400/80">
          <ArrowDown className="h-4 w-4 animate-bounce" />
          <span>{cb.scrollPrompt}</span>
        </div>
      </div>
    </section>
  );
}
