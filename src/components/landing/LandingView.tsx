"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Play, FileArchive } from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { useTranslation } from "@/lib/i18n/context";
import { STARTER_KIT_ZIP_FILENAME, STARTER_KIT_ZIP_HREF } from "@/lib/showcase/s26-code-snippets";
import { LANDING_FAQ_ITEMS } from "@/services/seo/structured-data";
import { HeroScrubStage } from "./HeroScrubStage";
import { CommercialTransitionBridge } from "./CommercialTransitionBridge";
import { CommercialScrubStage } from "./CommercialScrubStage";
import { EmbedSdkShowcase } from "./EmbedSdkShowcase";
import { PricingSection } from "./PricingSection";

export function LandingView() {
  const { dict } = useTranslation();
  const h = dict.hero;

  return (
    <div className="flex flex-col min-h-screen w-full max-w-full overflow-x-clip bg-background text-foreground transition-colors duration-200">
      {/* 1. S26 Ultra 60 FPS Native Scrubbing Stage */}
      <HeroScrubStage />

      {/* 2. Transition Bridge & B2B Commercial Showcase */}
      <CommercialTransitionBridge />
      <CommercialScrubStage />

      {/* 3. Embed SDK Code Playground */}
      <EmbedSdkShowcase />

      {/* 4. Pricing & Stripe Billing Plans */}
      <PricingSection id="pricing" />

      {/* 5. Final Call To Action */}
      <section className="py-24 bg-background border-t border-black/[0.06] dark:border-white/[0.08] relative overflow-hidden w-full max-w-full">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="p-1.5 rounded-[2.5rem] bg-gradient-to-b from-[#2997ff]/25 via-[#00f3ff]/10 to-transparent border border-[#2997ff]/35 dark:border-[#00f3ff]/30">
            <div className="rounded-[calc(2.5rem-0.375rem)] bg-white dark:bg-[#121214] p-6 sm:p-10 md:p-20 text-center space-y-6 shadow-xl relative overflow-hidden">
              <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[280px] sm:w-[500px] h-[200px] sm:h-[300px] bg-[#2997ff]/10 dark:bg-[#00f3ff]/12 blur-[100px] sm:blur-[120px] pointer-events-none rounded-full" />

              <div className="inline-flex items-center gap-2 rounded-full bg-[#0071e3]/10 dark:bg-[#00f3ff]/10 border border-[#0071e3]/25 dark:border-[#00f3ff]/35 px-4 py-1.5 text-xs text-[#0077b6] dark:text-[#00f3ff] font-mono">
                <OrbitFlowIcon size={14} />
                <span>{h.finalCtaBadge}</span>
              </div>

              <h2 className="text-3xl sm:text-6xl font-extrabold text-[#1d1d1f] dark:text-white tracking-tight max-w-3xl mx-auto leading-tight">
                {h.finalCtaTitle}
              </h2>

              <p className="text-[#6e6e73] dark:text-[#86868b] text-base sm:text-lg max-w-xl mx-auto leading-relaxed font-normal">
                {h.finalCtaDesc}
              </p>

              <div className="pt-4 flex flex-col sm:flex-row sm:flex-wrap items-center justify-center gap-4 w-full">
                <Link
                  href="/studio"
                  className="apple-button-primary group w-full sm:w-auto h-[54px] sm:h-[58px] px-5 sm:px-7 text-[13px] sm:text-base flex items-center justify-center gap-2.5 whitespace-nowrap shadow-xl shadow-[#00f3ff]/20 cursor-pointer"
                >
                  <span>{h.finalCtaPrimary}</span>
                  <div className="w-6 h-6 sm:w-7 sm:h-7 shrink-0 rounded-full bg-current/15 flex items-center justify-center group-hover:translate-x-1 transition-transform">
                    <ArrowRight className="h-4 w-4" />
                  </div>
                </Link>

                <Link
                  href="/samsung-s26-ultra"
                  className="apple-button-secondary w-full sm:w-auto h-[54px] sm:h-[58px] px-5 sm:px-7 text-[13px] sm:text-base flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <Play className="h-4 w-4 text-[#0077b6] dark:text-[#00f3ff] shrink-0" />
                  <span>{h.finalCtaSecondary}</span>
                </Link>

                <a
                  href={STARTER_KIT_ZIP_HREF}
                  download={STARTER_KIT_ZIP_FILENAME}
                  className="w-full sm:w-auto h-[54px] sm:h-[58px] px-5 sm:px-7 text-[13px] sm:text-base rounded-full border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-medium flex items-center justify-center gap-2.5 whitespace-nowrap transition-all cursor-pointer"
                >
                  <FileArchive className="h-4 w-4 shrink-0" />
                  <span>{h.ctaDownloadStarterKitShort}</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Visible FAQ aligned 1:1 with FAQPage JSON-LD */}
      <section aria-labelledby="landing-faq-heading" className="w-full py-12 sm:py-16 px-4 sm:px-6 lg:px-8 border-t border-black/[0.06] dark:border-white/[0.06]">
        <div className="mx-auto max-w-5xl space-y-6">
          <h2 id="landing-faq-heading" className="text-2xl sm:text-3xl font-bold tracking-tight text-center">
            Frequently Asked Questions
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {LANDING_FAQ_ITEMS.map((item) => (
              <div
                key={item.question}
                className="p-5 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.02] space-y-2"
              >
                <h3 className="text-sm sm:text-base font-semibold">{item.question}</h3>
                <p className="text-xs sm:text-sm text-[#6e6e73] dark:text-[#a1a1aa] leading-relaxed">
                  {item.answer}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
