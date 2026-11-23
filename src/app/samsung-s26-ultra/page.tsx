"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Zap,
  Layers,
  Check,
  Copy,
  Code2,
  Globe,
  Award,
  Smartphone,
  Box,
  FileCode,
  Gauge,
} from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { S26ScrubStage } from "@/components/showcase/S26ScrubStage";
import { S26StarterDownloadsBar } from "@/components/showcase/S26StarterDownloadsBar";
import { useTranslation } from "@/lib/i18n/context";
import {
  buildS26CodeSnippets,
  DEFAULT_PUBLIC_ORIGIN,
} from "@/lib/showcase/s26-code-snippets";

const ARCH_ICONS = [Zap, Layers, Gauge] as const;
const ARCH_COLORS = [
  "text-[#0077b6] dark:text-[#00f3ff]",
  "text-[#0071e3] dark:text-[#2997ff]",
  "text-emerald-600 dark:text-emerald-400",
] as const;

const DIFFERENTIAL_ICONS = [Smartphone, Zap, Code2, Globe] as const;

type CaseStudyCodeTab = "web-component" | "react" | "shopify" | "standalone" | "api";

function getSnippetByTab(
  snippets: ReturnType<typeof buildS26CodeSnippets>,
  tab: string
): string {
  switch (tab) {
    case "react":
      return snippets.reactNext;
    case "shopify":
      return snippets.shopifyWebflow;
    case "standalone":
      return snippets.standaloneHtml;
    case "api":
      return snippets.apiIntegration;
    default:
      return snippets.webComponent;
  }
}

export default function ScrollWorldCaseStudyPage() {
  const { dict, locale } = useTranslation();
  const s26 = dict.s26Showcase;
  const [copiedTab, setCopiedTab] = useState<string | null>(null);
  const [activeCodeTab, setActiveCodeTab] = useState<CaseStudyCodeTab>("web-component");
  const [origin, setOrigin] = useState(DEFAULT_PUBLIC_ORIGIN);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const snippets = useMemo(
    () => buildS26CodeSnippets(origin, s26.codeSnippets, locale),
    [origin, s26.codeSnippets, locale]
  );

  const comparisonRows = [
    s26.comparison.rows.download,
    s26.comparison.rows.mobileFluidity,
    s26.comparison.rows.seoPageSpeed,
  ];

  const differentials = [
    s26.differentials.mobileFirst,
    s26.differentials.appleInertia,
    s26.differentials.universalEmbed,
    s26.differentials.globalCdn,
  ];

  const handleCopyCode = (codeText: string, tabKey: string) => {
    navigator.clipboard.writeText(codeText);
    setCopiedTab(tabKey);
    setTimeout(() => setCopiedTab(null), 2000);
  };

  return (
    <div className="min-h-screen bg-background text-foreground font-sans transition-colors duration-200 overflow-x-clip">
      <div className="border-b border-black/[0.06] dark:border-white/[0.08] bg-white/60 dark:bg-black/60 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-10 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[#6e6e73] dark:text-[#86868b] shrink-0">{s26.breadcrumbCategory}</span>
            <span className="text-[#6e6e73] dark:text-[#86868b] shrink-0">/</span>
            <span className="font-semibold text-[#1d1d1f] dark:text-white truncate">
              {s26.breadcrumbTitle}
            </span>
          </div>
          <Badge variant="cyan" className="text-[10px] px-2 py-0.5 shrink-0 whitespace-nowrap">
            {s26.breadcrumbBadge}
          </Badge>
        </div>
      </div>

      {/* 60 FPS Native Scrubbing Stage */}
      <S26ScrubStage />

      {/* Deconstruction Architecture */}
      <section id="deconstruction" className="py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-t border-black/[0.06] dark:border-white/10">
        <div className="text-center max-w-3xl mx-auto space-y-4 mb-16">
          <Badge variant="cyan" className="text-xs font-mono uppercase tracking-wider">{s26.deconstruction.badge}</Badge>
          <h2 className="text-3xl sm:text-5xl font-extrabold text-[#1d1d1f] dark:text-white tracking-tight">
            {s26.deconstruction.title}
          </h2>
          <p className="text-[#6e6e73] dark:text-zinc-400 text-sm sm:text-base leading-relaxed">
            {s26.deconstruction.subtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {s26.deconstruction.cards.map((c, idx) => {
            const Icon = ARCH_ICONS[idx] ?? Zap;
            const color = ARCH_COLORS[idx] ?? "text-[#0077b6] dark:text-[#00f3ff]";
            return (
              <Card key={c.step} className="p-8 rounded-3xl bg-white dark:bg-zinc-950/90 border border-black/[0.08] dark:border-white/10 shadow-lg space-y-4">
                <div className="h-12 w-12 rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] flex items-center justify-center">
                  <Icon className={`h-6 w-6 ${color}`} />
                </div>
                <div className={`text-xs font-mono uppercase font-semibold ${color}`}>{c.step}</div>
                <h3 className="text-2xl font-bold text-[#1d1d1f] dark:text-white">{c.title}</h3>
                <p className="text-sm text-[#6e6e73] dark:text-zinc-400 leading-relaxed">{c.desc}</p>
                <div className="pt-2 text-[11px] font-mono text-[#6e6e73] dark:text-zinc-400 border-t border-black/[0.06] dark:border-white/5">{c.meta}</div>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Features & Differentials */}
      <section id="features" className="py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-t border-black/[0.06] dark:border-white/10">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <Card className="p-8 rounded-3xl bg-white dark:bg-zinc-950 border border-black/[0.08] dark:border-white/10 shadow-lg space-y-6">
            <h3 className="text-xl font-bold text-[#1d1d1f] dark:text-white flex items-center gap-2">
              <Award className="h-5 w-5 text-[#2997ff] dark:text-[#00f3ff]" />
              <span>{s26.comparison.title}</span>
            </h3>
            <div className="space-y-4 text-xs sm:text-sm">
              <div className="grid grid-cols-3 py-2 border-b border-black/[0.08] dark:border-white/10 font-mono uppercase text-[11px] text-[#6e6e73] dark:text-[#86868b]">
                <span>{s26.comparison.headerCriteria}</span>
                <span className="text-[#0077b6] dark:text-[#00f3ff] font-bold">{s26.comparison.headerOrbitFlow}</span>
                <span>{s26.comparison.headerWebgl}</span>
              </div>
              {comparisonRows.map((row, idx) => (
                <div
                  key={row.criteria}
                  className={`grid grid-cols-3 py-2 ${
                    idx < comparisonRows.length - 1 ? "border-b border-black/[0.06] dark:border-white/[0.08]" : ""
                  }`}
                >
                  <span className="font-medium text-[#1d1d1f] dark:text-white">{row.criteria}</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">{row.sw}</span>
                  <span className="text-red-600 dark:text-red-400 font-mono">{row.other}</span>
                </div>
              ))}
            </div>
          </Card>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {differentials.map((d, idx) => {
              const Icon = DIFFERENTIAL_ICONS[idx] ?? Smartphone;
              return (
                <div key={d.title} className="p-6 rounded-2xl bg-white dark:bg-zinc-950/80 border border-black/[0.08] dark:border-white/10 shadow-sm space-y-2">
                  <div className="h-10 w-10 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] flex items-center justify-center text-[#0077b6] dark:text-[#00f3ff]"><Icon className="h-5 w-5" /></div>
                  <h4 className="font-bold text-[#1d1d1f] dark:text-white text-base">{d.title}</h4>
                  <p className="text-xs text-[#6e6e73] dark:text-zinc-400 leading-relaxed">{d.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Code Embed Section */}
      <section id="code-embed" className="py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-t border-black/[0.06] dark:border-white/10 space-y-6">
        <div className="max-w-3xl space-y-2">
          <Badge variant="cyan" className="text-xs font-mono uppercase tracking-wider">{s26.embedSection.badge}</Badge>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-[#1d1d1f] dark:text-white tracking-tight">
            {s26.embedSection.title}
          </h2>
          <p className="text-sm text-[#6e6e73] dark:text-zinc-400 leading-relaxed">
            {s26.embedSection.desc}
          </p>
        </div>

        <S26StarterDownloadsBar />

        <Tabs
          defaultValue="web-component"
          className="w-full"
          onValueChange={(value) => setActiveCodeTab(value as CaseStudyCodeTab)}
        >
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 mb-6">
            <TabsList className="bg-black/[0.04] dark:bg-zinc-900 border border-black/[0.08] dark:border-white/10 p-1 rounded-2xl grid grid-cols-2 sm:inline-flex h-auto w-full lg:w-auto gap-1">
              <TabsTrigger value="web-component" className="gap-1.5 text-[11px] sm:text-xs py-2 px-3 rounded-xl cursor-pointer justify-center"><Globe className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{s26.embedSection.tabs.webComponent}</span></TabsTrigger>
              <TabsTrigger value="react" className="gap-1.5 text-[11px] sm:text-xs py-2 px-3 rounded-xl cursor-pointer justify-center"><FileCode className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{s26.embedSection.tabs.react}</span></TabsTrigger>
              <TabsTrigger value="shopify" className="gap-1.5 text-[11px] sm:text-xs py-2 px-3 rounded-xl cursor-pointer justify-center"><Box className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{s26.embedSection.tabs.shopify}</span></TabsTrigger>
              <TabsTrigger value="standalone" className="gap-1.5 text-[11px] sm:text-xs py-2 px-3 rounded-xl cursor-pointer justify-center"><Code2 className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{s26.embedSection.tabs.standalone}</span></TabsTrigger>
              <TabsTrigger value="api" className="col-span-2 sm:col-span-1 gap-1.5 text-[11px] sm:text-xs py-2 px-3 rounded-xl cursor-pointer justify-center"><Code2 className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{s26.embedSection.tabs.apiRest}</span></TabsTrigger>
            </TabsList>
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleCopyCode(getSnippetByTab(snippets, activeCodeTab), activeCodeTab)}
              className="gap-2 text-xs h-9 border-black/[0.1] dark:border-white/15 bg-white dark:bg-zinc-900 text-[#1d1d1f] dark:text-white hover:bg-black/[0.05] dark:hover:bg-zinc-800 hover:text-[#1d1d1f] dark:hover:text-white hover:border-black/25 dark:hover:border-white/30 cursor-pointer shrink-0 self-start lg:self-auto"
            >
              {copiedTab === activeCodeTab ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{s26.embedSection.copied}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>{s26.embedSection.copyCode}</span>
                </>
              )}
            </Button>
          </div>
          {(["web-component", "react", "shopify", "standalone", "api"] as const).map((tab) => (
            <TabsContent key={tab} value={tab} className="mt-0">
              <div className="rounded-3xl bg-[#f5f5f7] dark:bg-zinc-950 border border-black/[0.08] dark:border-white/10 p-4 sm:p-6 overflow-hidden">
                <pre className="text-xs sm:text-sm font-mono text-[#0077b6] dark:text-[#00f3ff] overflow-x-auto leading-relaxed max-h-[420px]">
                  <code>{getSnippetByTab(snippets, tab)}</code>
                </pre>
              </div>
            </TabsContent>
          ))}
        </Tabs>
      </section>

      {/* CTA Box */}
      <section className="py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-t border-black/[0.06] dark:border-white/10">
        <div className="rounded-3xl bg-gradient-to-br from-[#2997ff]/10 via-white to-[#00f3ff]/10 dark:from-[#00f3ff]/10 dark:via-[#181c24] dark:to-[#2997ff]/15 border border-[#2997ff]/25 dark:border-[#00f3ff]/25 p-10 sm:p-16 text-center space-y-6 shadow-xl">
          <h2 className="text-3xl sm:text-5xl font-extrabold text-[#1d1d1f] dark:text-white tracking-tight">{s26.finalCta.title}</h2>
          <p className="text-[#6e6e73] dark:text-[#e2e2e8]/80 text-sm sm:text-base max-w-xl mx-auto">{s26.finalCta.subtitle}</p>
          <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link href="/studio">
              <Button variant="applePrimary" size="lg" className="h-12 px-8 rounded-full shadow-xl gap-2 text-base cursor-pointer">
                <OrbitFlowIcon size={18} /><span>{s26.finalCta.button}</span>
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
