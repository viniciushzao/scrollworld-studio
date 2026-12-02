"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Check, Zap, ShieldCheck, CreditCard, ArrowRight, Loader2, Flame, Building } from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { analyticsTracker } from "@/lib/analytics/tracker";
import { useTranslation } from "@/lib/i18n/context";
import { CreditTopupGrid, TopUpPlanId } from "./CreditTopupGrid";

interface PricingProps {
  id?: string;
}

export function PricingSection({ id = "pricing" }: PricingProps) {
  const router = useRouter();
  const { dict } = useTranslation();
  const p = dict.pricing;
  const [billingInterval, setBillingInterval] = useState<"month" | "year">("month");
  const [selectedTopUp, setSelectedTopUp] = useState<TopUpPlanId>("starter-25");
  const [loadingPlanId, setLoadingPlanId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    analyticsTracker.trackPricingView({ defaultInterval: "month" });
  }, []);

  const handleCheckout = async (planId: string) => {
    setLoadingPlanId(planId);
    setErrorMessage(null);
    analyticsTracker.trackCheckoutInitiate(planId, billingInterval);

    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, interval: billingInterval }),
      });
      const data = await response.json();

      if (response.status === 401) {
        router.push(`/login?callbackUrl=${encodeURIComponent(`/#${id}`)}`);
        return;
      }

      if (data.success && data.url) {
        window.location.href = data.url;
      } else {
        setErrorMessage(data.message || data.error || p.checkoutErrorDefault);
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : p.checkoutConnectionError);
    } finally {
      setLoadingPlanId(null);
    }
  };

  const proFeatures = p.pro.features.map((feat) =>
    feat.replaceAll("<scroll-world>", "<orbit-flow>")
  );
  const teamFeatures = p.team.features.map((feat) =>
    feat.replaceAll("<scroll-world>", "<orbit-flow>")
  );

  return (
    <section id={id} className="py-24 relative overflow-hidden w-full max-w-full bg-background border-t border-black/[0.06] dark:border-white/[0.08]">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[320px] sm:w-[800px] h-[300px] sm:h-[400px] bg-[#2997ff]/10 dark:bg-[#00f3ff]/10 blur-[100px] sm:blur-[140px] pointer-events-none rounded-full" />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="text-center max-w-3xl mx-auto space-y-4 mb-14">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#0071e3]/10 dark:bg-[#00f3ff]/10 border border-[#0071e3]/25 dark:border-[#00f3ff]/30 px-3.5 py-1 text-xs text-[#0077b6] dark:text-[#00f3ff] font-mono">
            <CreditCard className="h-3.5 w-3.5" />
            <span>{p.badge}</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#1d1d1f] dark:text-white">
            {p.title}
          </h2>
          <p className="text-[#6e6e73] dark:text-[#86868b] text-base sm:text-lg leading-relaxed">
            {p.subtitle}
          </p>

          <div className="pt-4 grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center justify-center gap-2.5 sm:gap-4 max-w-xl mx-auto">
            <button
              type="button"
              onClick={() => setBillingInterval("month")}
              className={`text-xs sm:text-sm font-medium cursor-pointer justify-self-center sm:justify-self-end sm:text-right transition-colors ${
                billingInterval === "month"
                  ? "text-[#1d1d1f] dark:text-white"
                  : "text-[#6e6e73] dark:text-[#a1a1aa] hover:text-[#1d1d1f] dark:hover:text-zinc-200"
              }`}
            >
              {p.monthly}
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={billingInterval === "year"}
              aria-label={p.annual}
              onClick={() => setBillingInterval(billingInterval === "month" ? "year" : "month")}
              className={`relative justify-self-center inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-1 ring-1 ring-inset transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071e3] dark:focus-visible:ring-[#00f3ff] focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                billingInterval === "year"
                  ? "bg-[#0071e3] ring-[#0071e3] dark:bg-[#00f3ff] dark:ring-[#00f3ff]"
                  : "bg-[#d2d2d7] ring-black/10 dark:bg-zinc-700 dark:ring-white/15"
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none block h-5 w-5 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.3)] ring-1 ring-black/5 transition-transform duration-200 ${
                  billingInterval === "year" ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() => setBillingInterval("year")}
              className={`text-xs sm:text-sm font-medium inline-flex items-center justify-center sm:justify-start justify-self-center sm:justify-self-start gap-1.5 cursor-pointer transition-colors ${
                billingInterval === "year"
                  ? "text-[#1d1d1f] dark:text-white"
                  : "text-[#6e6e73] dark:text-[#a1a1aa] hover:text-[#1d1d1f] dark:hover:text-zinc-200"
              }`}
            >
              <span>{p.annual}</span>
              <span className="text-[10px] sm:text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full whitespace-nowrap">
                {p.annualSaveBadge}
              </span>
            </button>
          </div>
          {errorMessage && <div className="mt-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs max-w-md mx-auto">{errorMessage}</div>}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-stretch">
          <CreditTopupGrid selectedTopUp={selectedTopUp} onSelectTopUp={setSelectedTopUp} onCheckout={handleCheckout} loadingPlanId={loadingPlanId} />

          {/* Card 2: Creator Pro */}
          <div className="relative flex flex-col justify-between rounded-[2rem] bg-gradient-to-b from-[#2997ff]/10 via-white to-white dark:from-[#00f3ff]/10 dark:via-[#181c24] dark:to-[#121214] border-2 border-[#2997ff] dark:border-[#00f3ff] p-8 shadow-2xl transition-all">
            <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-[#2997ff] to-[#00f3ff] text-black px-3.5 py-1 text-[11px] font-bold tracking-wide shadow-md flex items-center gap-1.5">
              <OrbitFlowIcon size={12} />
              <span>{p.mostPopularBadge}</span>
            </div>
            <div>
              <div className="flex items-center justify-between mb-4 mt-2">
                <span className="text-xs font-mono uppercase tracking-wider text-[#0071e3] dark:text-[#2997ff] font-bold px-2.5 py-1 rounded-full bg-[#0071e3]/15">{p.pro.badge}</span>
                <Flame className="h-5 w-5 text-[#0071e3]" />
              </div>
              <h3 className="text-2xl font-bold text-[#1d1d1f] dark:text-white mb-2">{p.pro.title}</h3>
              <p className="text-xs text-[#6e6e73] dark:text-[#86868b] mb-6">{p.pro.desc}</p>
              <div className="mb-6 flex items-baseline gap-1">
                <span className="text-4xl sm:text-5xl font-extrabold text-[#1d1d1f] dark:text-white">${billingInterval === "year" ? p.pro.priceAnnual : p.pro.priceMonthly}</span>
                <span className="text-xs text-[#6e6e73] dark:text-[#86868b]">{billingInterval === "year" ? p.pro.perMonthAnnual : p.pro.perMonth}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#0071e3]/10 dark:bg-[#00f3ff]/10 border border-[#0071e3]/25 dark:border-[#00f3ff]/30 text-[11px] text-[#0077b6] dark:text-[#00f3ff] font-medium mb-6 flex items-center gap-2">
                <OrbitFlowIcon size={16} />
                <span>{p.pro.includedCredits}</span>
              </div>
              <ul className="space-y-2.5 text-xs text-[#424245] dark:text-[#a1a1a6] mb-8">
                {proFeatures.map((feat) => (
                  <li key={feat} className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500 shrink-0" /><span>{feat}</span></li>
                ))}
              </ul>
            </div>
            <button type="button" disabled={loadingPlanId !== null} onClick={() => handleCheckout("creator-pro")} className="apple-button-primary w-full h-11 px-4 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shadow-lg shadow-[#0071e3]/30">
              {loadingPlanId === "creator-pro" ? <Loader2 className="h-3.5 w-3.5 animate-spin text-white" /> : <span>{p.pro.cta}</span>}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Card 3: Studio Team */}
          <div className="flex flex-col justify-between rounded-[2rem] bg-white dark:bg-[#151518] border border-black/[0.08] dark:border-white/[0.1] hover:border-black/25 dark:hover:border-white/25 p-8 shadow-sm hover:shadow-xl transition-all">
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-mono uppercase tracking-wider text-[#6e6e73] dark:text-[#86868b] px-2.5 py-1 rounded-full bg-black/[0.04] dark:bg-white/[0.06]">{p.team.badge}</span>
                <Building className="h-5 w-5 text-[#0077b6] dark:text-[#00f3ff]" />
              </div>
              <h3 className="text-2xl font-bold text-[#1d1d1f] dark:text-white mb-2">{p.team.title}</h3>
              <p className="text-xs text-[#6e6e73] dark:text-[#86868b] mb-6">{p.team.desc}</p>
              <div className="mb-6 flex items-baseline gap-1">
                <span className="text-4xl sm:text-5xl font-extrabold text-[#1d1d1f] dark:text-white">${billingInterval === "year" ? p.team.priceAnnual : p.team.priceMonthly}</span>
                <span className="text-xs text-[#6e6e73] dark:text-[#86868b]">{billingInterval === "year" ? p.team.perMonthAnnual : p.team.perMonth}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#2997ff]/10 dark:bg-[#00f3ff]/10 border border-[#2997ff]/25 dark:border-[#00f3ff]/25 text-[11px] text-[#0077b6] dark:text-[#00f3ff] font-medium mb-6 flex items-center gap-2">
                <Zap className="h-4 w-4 shrink-0" />
                <span>{p.team.includedCredits}</span>
              </div>
              <ul className="space-y-2.5 text-xs text-[#424245] dark:text-[#a1a1a6] mb-8">
                {teamFeatures.map((feat) => (
                  <li key={feat} className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-500 shrink-0" /><span>{feat}</span></li>
                ))}
              </ul>
            </div>
            <button type="button" disabled={loadingPlanId !== null} onClick={() => handleCheckout("studio-team")} className="apple-button-secondary w-full h-11 px-4 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap hover:bg-black/[0.05] dark:hover:bg-white/[0.08]">
              {loadingPlanId === "studio-team" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span>{p.team.cta}</span>}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="mt-14 pt-8 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-center gap-8 text-xs text-[#6e6e73] dark:text-[#86868b]">
          <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-500" /><span>{p.trustStripe}</span></div>
          <div className="flex items-center gap-2"><Zap className="h-4 w-4 text-amber-500" /><span>{p.trustWebhook}</span></div>
          <div className="flex items-center gap-2"><CreditCard className="h-4 w-4 text-[#0071e3]" /><span>{p.trustCancel}</span></div>
        </div>
      </div>
    </section>
  );
}
