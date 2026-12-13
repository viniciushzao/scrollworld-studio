"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, FileText, ShieldCheck } from "lucide-react";
import { useTranslation } from "@/lib/i18n/context";
import { getLegalDocumentBundle, type LegalDocTab } from "./legal-content";
import { LegalSectionsList } from "./LegalModalContext";

export function LegalDocumentPage({ tab }: { tab: LegalDocTab }) {
  const { locale, dict } = useTranslation();
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  const effectiveLocale = hasMounted ? (locale === "es" ? "en" : locale) : "pt-BR";
  const bundle = getLegalDocumentBundle(effectiveLocale);
  const isTerms = tab === "terms";
  const sections = isTerms ? bundle.termsSections : bundle.privacySections;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{dict.auth.backToHome}</span>
        </Link>

        <div className="inline-flex rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.03] dark:bg-white/[0.04] p-1 text-xs">
          <Link
            href="/termos"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
              isTerms
                ? "bg-[#0071e3] text-white dark:bg-[#00f3ff] dark:text-black font-semibold"
                : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>{bundle.termsTabLabel}</span>
          </Link>
          <Link
            href="/privacidade"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
              !isTerms
                ? "bg-[#0071e3] text-white dark:bg-[#00f3ff] dark:text-black font-semibold"
                : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{bundle.privacyTabLabel}</span>
          </Link>
        </div>
      </div>

      <div className="rounded-3xl border border-black/[0.08] dark:border-white/[0.1] bg-white/80 dark:bg-[#121214]/85 backdrop-blur-2xl p-6 sm:p-8 shadow-xl space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1d1d1f] dark:text-white">
            {isTerms ? bundle.termsTabLabel : bundle.privacyTabLabel}
          </h1>
          <p className="text-xs sm:text-sm text-[#6e6e73] dark:text-[#86868b]">
            {bundle.modalSubtitle} • {bundle.lastUpdatedLabel}: {bundle.lastUpdatedDate}
          </p>
        </div>

        <LegalSectionsList sections={sections} />

        <div className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08] text-xs text-[#6e6e73] dark:text-[#86868b]">
          {bundle.contactLabel}:{" "}
          <a
            href={`mailto:${bundle.contactEmail}`}
            className="font-medium text-[#0071e3] dark:text-[#00f3ff] hover:underline"
          >
            {bundle.contactEmail}
          </a>
        </div>
      </div>
    </div>
  );
}
