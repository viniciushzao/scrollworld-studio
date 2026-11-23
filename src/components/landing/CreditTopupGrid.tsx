"use client";

import React from "react";
import { Zap, Check, ArrowRight, Loader2 } from "lucide-react";
import { useTranslation } from "@/lib/i18n/context";

export type TopUpPlanId = "starter-10" | "starter-25" | "starter-50";

interface CreditTopupGridProps {
  selectedTopUp: TopUpPlanId;
  onSelectTopUp: (topUp: TopUpPlanId) => void;
  onCheckout: (planId: string) => void;
  loadingPlanId: string | null;
}

export function CreditTopupGrid({
  selectedTopUp,
  onSelectTopUp,
  onCheckout,
  loadingPlanId,
}: CreditTopupGridProps) {
  const { dict } = useTranslation();
  const c = dict.creditTopup;

  return (
    <div className="flex flex-col justify-between rounded-[2rem] bg-white dark:bg-[#151518] border border-black/[0.08] dark:border-white/[0.1] hover:border-black/25 dark:hover:border-white/25 p-8 shadow-sm hover:shadow-xl transition-all duration-300">
      <div>
        <div className="flex items-center justify-between mb-4">
          <span className="text-xs font-mono uppercase tracking-wider text-[#6e6e73] dark:text-[#86868b] px-2.5 py-1 rounded-full bg-black/[0.04] dark:bg-white/[0.06]">
            {c.badge}
          </span>
          <Zap className="h-5 w-5 text-amber-500" />
        </div>

        <h3 className="text-2xl font-bold text-[#1d1d1f] dark:text-white mb-2">
          {c.title}
        </h3>
        <p className="text-xs text-[#6e6e73] dark:text-[#86868b] mb-6">
          {c.desc}
        </p>

        {/* Top-up pack picker */}
        <div className="space-y-2 mb-6">
          <button
            type="button"
            onClick={() => onSelectTopUp("starter-10")}
            className={`w-full p-3 rounded-xl text-left border flex items-center justify-between transition-all cursor-pointer ${
              selectedTopUp === "starter-10"
                ? "border-[#2997ff] dark:border-[#00f3ff] bg-[#2997ff]/10 dark:bg-[#00f3ff]/10"
                : "border-black/[0.06] dark:border-white/[0.08] hover:border-black/25 dark:hover:border-white/25"
            }`}
          >
            <div>
              <div className="text-xs font-semibold text-[#1d1d1f] dark:text-white">
                {c.packs.starter10.name}
              </div>
              <div className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
                {c.packs.starter10.creditsDesc}
              </div>
            </div>
            <span className="text-sm font-bold text-[#1d1d1f] dark:text-white">
              {c.packs.starter10.price}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTopUp("starter-25")}
            className={`w-full p-3 rounded-xl text-left border flex items-center justify-between transition-all cursor-pointer ${
              selectedTopUp === "starter-25"
                ? "border-[#2997ff] dark:border-[#00f3ff] bg-[#2997ff]/10 dark:bg-[#00f3ff]/10 ring-1 ring-[#2997ff] dark:ring-[#00f3ff]"
                : "border-black/[0.06] dark:border-white/[0.08] hover:border-black/25 dark:hover:border-white/25"
            }`}
          >
            <div>
              <div className="text-xs font-semibold text-[#1d1d1f] dark:text-white flex items-center gap-1.5">
                <span>{c.packs.starter25.name}</span>
                <span className="text-[9px] bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 px-1.5 py-0.2 rounded-full font-bold">
                  {c.packs.starter25.bonusBadge}
                </span>
              </div>
              <div className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
                {c.packs.starter25.creditsDesc}
              </div>
            </div>
            <span className="text-sm font-bold text-[#1d1d1f] dark:text-white">
              {c.packs.starter25.price}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTopUp("starter-50")}
            className={`w-full p-3 rounded-xl text-left border flex items-center justify-between transition-all cursor-pointer ${
              selectedTopUp === "starter-50"
                ? "border-[#2997ff] dark:border-[#00f3ff] bg-[#2997ff]/10 dark:bg-[#00f3ff]/10"
                : "border-black/[0.06] dark:border-white/[0.08] hover:border-black/25 dark:hover:border-white/25"
            }`}
          >
            <div>
              <div className="text-xs font-semibold text-[#1d1d1f] dark:text-white flex items-center gap-1.5">
                <span>{c.packs.starter50.name}</span>
                <span className="text-[9px] bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 px-1.5 py-0.2 rounded-full font-bold">
                  {c.packs.starter50.bonusBadge}
                </span>
              </div>
              <div className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
                {c.packs.starter50.creditsDesc}
              </div>
            </div>
            <span className="text-sm font-bold text-[#1d1d1f] dark:text-white">
              {c.packs.starter50.price}
            </span>
          </button>
        </div>

        {/* Features list */}
        <ul className="space-y-2.5 text-xs text-[#424245] dark:text-[#a1a1a6] mb-8">
          {c.features.map((feat) => (
            <li key={feat} className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>{feat}</span>
            </li>
          ))}
        </ul>
      </div>

      <button
        type="button"
        disabled={loadingPlanId !== null}
        onClick={() => onCheckout(selectedTopUp)}
        className="apple-button-secondary w-full h-11 px-4 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
      >
        {loadingPlanId === selectedTopUp ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>{c.connectingStripe}</span>
          </>
        ) : (
          <>
            <span>{c.cta}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </>
        )}
      </button>
    </div>
  );
}
