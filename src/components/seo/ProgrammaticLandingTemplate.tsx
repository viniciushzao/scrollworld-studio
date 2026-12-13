import React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Sparkles, Zap } from "lucide-react";
import { SITE_URL } from "@/constants/seo";
import { ProgrammaticSeoPageData } from "@/lib/seo/programmatic-pages";

interface ProgrammaticLandingTemplateProps {
  data: ProgrammaticSeoPageData;
}

export function ProgrammaticLandingTemplate({
  data,
}: ProgrammaticLandingTemplateProps) {
  const canonical = `${SITE_URL}/${data.kind}/${data.slug}`;
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${canonical}#faq`,
    mainEntity: data.faqs.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };

  const studioHref = `/studio?utm_source=seo&utm_medium=programmatic&utm_campaign=${data.slug}`;

  return (
    <main className="min-h-screen bg-[#fbfbfd] text-[#1d1d1f] dark:bg-[#08080a] dark:text-white transition-colors duration-200">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c"),
        }}
      />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-16 space-y-16">
        <section className="text-center space-y-6">
          <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#0071e3]/10 text-[#0071e3] dark:bg-[#2997ff]/15 dark:text-[#2997ff] border border-[#0071e3]/20">
            <Sparkles className="w-3.5 h-3.5" />
            {data.badge}
          </span>

          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-balance">
            {data.headline}
          </h1>

          <p className="text-base sm:text-lg text-[#6e6e73] dark:text-zinc-400 max-w-2xl mx-auto leading-relaxed">
            {data.subheadline}
          </p>

          <p className="text-xs font-mono text-[#6e6e73] dark:text-zinc-400">
            Reviewed by{" "}
            <Link href="/about" className="underline underline-offset-2 hover:text-foreground">
              {data.reviewedBy}
            </Link>{" "}
            • Updated {data.updatedAt}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href={studioHref}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm bg-[#0071e3] hover:bg-[#0077ed] text-white shadow-lg shadow-[#0071e3]/25 transition-all"
            >
              <span>{data.ctaLabel}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/samsung-s26-ultra"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl font-semibold text-sm border border-black/10 dark:border-white/15 bg-white dark:bg-white/5 hover:bg-black/5 dark:hover:bg-white/10 transition-all"
            >
              <Zap className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
              <span>View 60 FPS Live Benchmark</span>
            </Link>
          </div>
        </section>

        <section className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-zinc-900/60 overflow-hidden shadow-sm">
          <div className="px-6 py-4 border-b border-black/10 dark:border-white/10">
            <h2 className="text-lg font-semibold">
              OrbitFlow Studio vs {data.competitorName}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-black/[0.03] dark:bg-white/[0.04] text-xs uppercase tracking-wider text-[#6e6e73] dark:text-zinc-400">
                <tr>
                  <th className="px-6 py-3.5">Metric</th>
                  <th className="px-6 py-3.5 text-[#0071e3] dark:text-[#2997ff]">
                    OrbitFlow Studio
                  </th>
                  <th className="px-6 py-3.5">{data.competitorName}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/10 dark:divide-white/10">
                {data.comparisonRows.map((row) => (
                  <tr key={row.metric}>
                    <td className="px-6 py-4 font-medium">{row.metric}</td>
                    <td className="px-6 py-4 font-semibold text-emerald-700 dark:text-emerald-400">
                      {row.orbitflow}
                    </td>
                    <td className="px-6 py-4 text-[#6e6e73] dark:text-zinc-400">
                      {row.competitor}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="grid sm:grid-cols-3 gap-4">
          {data.highlights.map((item) => (
            <div
              key={item}
              className="p-5 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-zinc-900/50 flex items-start gap-3"
            >
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <p className="text-sm leading-relaxed text-[#1d1d1f] dark:text-zinc-200">
                {item}
              </p>
            </div>
          ))}
        </section>

        <section className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-6 space-y-5">
          <div className="space-y-2">
            <h2 className="text-xl font-bold">Engineering Verdict &amp; Honest Trade-Offs</h2>
            <p className="text-sm text-[#6e6e73] dark:text-zinc-400 leading-relaxed">
              {data.verdictSummary}
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04] space-y-2">
              <h3 className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                Where OrbitFlow Excels
              </h3>
              <ul className="space-y-1.5 text-sm text-[#1d1d1f] dark:text-zinc-300 list-disc pl-4">
                {data.pros.map((pro) => (
                  <li key={pro}>{pro}</li>
                ))}
              </ul>
            </div>
            <div className="p-4 rounded-xl border border-amber-500/20 bg-amber-500/[0.04] space-y-2">
              <h3 className="text-sm font-semibold text-amber-700 dark:text-amber-400">
                Honest Limitations (When to Use {data.competitorName})
              </h3>
              <ul className="space-y-1.5 text-sm text-[#1d1d1f] dark:text-zinc-300 list-disc pl-4">
                {data.cons.map((con) => (
                  <li key={con}>{con}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-bold">Frequently Asked Questions</h2>
          <div className="space-y-3">
            {data.faqs.map((faq) => (
              <div
                key={faq.question}
                className="p-5 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-zinc-900/50 space-y-2"
              >
                <h3 className="font-semibold text-base">{faq.question}</h3>
                <p className="text-sm text-[#6e6e73] dark:text-zinc-400 leading-relaxed">
                  {faq.answer}
                </p>
              </div>
            ))}
          </div>
        </section>

        <footer className="pt-6 border-t border-black/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-[#6e6e73] dark:text-zinc-500">
          <span>Canonical: {canonical}</span>
          <div className="flex flex-wrap items-center gap-4">
            {data.ecosystemLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="underline underline-offset-2 hover:text-foreground transition-colors"
              >
                {link.label}
              </Link>
            ))}
          </div>
        </footer>
      </div>
    </main>
  );
}
