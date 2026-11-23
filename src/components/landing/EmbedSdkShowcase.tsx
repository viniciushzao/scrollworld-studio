"use client";

import React, { useState, useCallback, useEffect, useMemo } from "react";
import { Check, Copy, Code2, Globe, Box, FileCode, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { S26StarterDownloadsBar } from "@/components/showcase/S26StarterDownloadsBar";
import { useTranslation } from "@/lib/i18n/context";
import {
  buildS26CodeSnippets,
  DEFAULT_PUBLIC_ORIGIN,
} from "@/lib/showcase/s26-code-snippets";

export function EmbedSdkShowcase() {
  const { dict, locale } = useTranslation();
  const sdk = dict.embedSdk;
  const [activeCodeTab, setActiveCodeTab] = useState("web-component");
  const [copiedTab, setCopiedTab] = useState<string | null>(null);
  const [origin, setOrigin] = useState(DEFAULT_PUBLIC_ORIGIN);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const snippets = useMemo(
    () => buildS26CodeSnippets(origin, dict.s26Showcase.codeSnippets, locale),
    [origin, dict.s26Showcase.codeSnippets, locale]
  );

  const handleCopyCode = useCallback((codeText: string, tabKey: string) => {
    navigator.clipboard.writeText(codeText);
    setCopiedTab(tabKey);
    setTimeout(() => setCopiedTab(null), 2500);
  }, []);

  const handleDownloadStandaloneHtml = useCallback(() => {
    const blob = new Blob([snippets.standaloneHtml], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "galaxy-s26-ultra-orbitflow.html";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [snippets.standaloneHtml]);

  const getCurrentSnippet = () => {
    switch (activeCodeTab) {
      case "react": return snippets.reactNext;
      case "shopify": return snippets.shopifyWebflow;
      case "standalone": return snippets.standaloneHtml;
      default: return snippets.webComponent;
    }
  };

  const fileLabelByTab: Record<"web-component" | "react" | "shopify" | "standalone", string> = {
    "web-component": sdk.fileLabels.webComponent,
    react: sdk.fileLabels.react,
    shopify: sdk.fileLabels.shopify,
    standalone: sdk.fileLabels.standalone,
  };

  return (
    <section id="code-embed-section" className="py-24 bg-[#fbfbfd] dark:bg-[#09090b] border-t border-black/[0.06] dark:border-white/[0.08] relative">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mb-10 space-y-3">
          <span className="inline-block text-[11px] font-mono font-semibold uppercase tracking-widest text-[#0077b6] dark:text-[#00f3ff] px-3.5 py-1 rounded-full bg-[#0071e3]/10 dark:bg-[#00f3ff]/10 border border-[#0071e3]/25 dark:border-[#00f3ff]/30">
            {sdk.badge}
          </span>
          <h2 className="text-3xl sm:text-5xl font-extrabold text-[#1d1d1f] dark:text-white tracking-tight pt-2">
            {sdk.title}
          </h2>
          <p className="text-[#6e6e73] dark:text-[#86868b] text-sm sm:text-base leading-relaxed">
            {sdk.description}
          </p>
        </div>

        <S26StarterDownloadsBar />

        <Tabs defaultValue="web-component" className="w-full" onValueChange={setActiveCodeTab}>
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 mb-6">
            <TabsList className="bg-black/[0.04] dark:bg-zinc-900 border border-black/[0.08] dark:border-white/10 p-1 rounded-2xl grid grid-cols-2 sm:inline-flex h-auto w-full lg:w-auto gap-1">
              <TabsTrigger value="web-component" className="gap-1.5 text-[11px] sm:text-xs py-2 px-3 rounded-xl cursor-pointer justify-center">
                <Globe className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{sdk.tabs.webComponent}</span>
              </TabsTrigger>
              <TabsTrigger value="react" className="gap-1.5 text-[11px] sm:text-xs py-2 px-3 rounded-xl cursor-pointer justify-center">
                <FileCode className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{sdk.tabs.react}</span>
              </TabsTrigger>
              <TabsTrigger value="shopify" className="gap-1.5 text-[11px] sm:text-xs py-2 px-3 rounded-xl cursor-pointer justify-center">
                <Box className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{sdk.tabs.shopify}</span>
              </TabsTrigger>
              <TabsTrigger value="standalone" className="gap-1.5 text-[11px] sm:text-xs py-2 px-3 rounded-xl cursor-pointer justify-center">
                <Code2 className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{sdk.tabs.standalone}</span>
              </TabsTrigger>
            </TabsList>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              {activeCodeTab === "standalone" && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleDownloadStandaloneHtml}
                  className="gap-2 text-xs border-black/[0.1] dark:border-white/15 bg-white dark:bg-zinc-900 text-[#1d1d1f] dark:text-white hover:bg-black/[0.05] dark:hover:bg-zinc-800 hover:text-[#1d1d1f] dark:hover:text-white hover:border-black/25 dark:hover:border-white/30 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-[#0077b6] dark:text-[#00f3ff]" />
                  <span>{sdk.downloadIndexHtml}</span>
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleCopyCode(getCurrentSnippet(), activeCodeTab)}
                className="gap-2 text-xs border-black/[0.1] dark:border-white/15 bg-white dark:bg-zinc-900 text-[#1d1d1f] dark:text-white hover:bg-black/[0.05] dark:hover:bg-zinc-800 hover:text-[#1d1d1f] dark:hover:text-white hover:border-black/25 dark:hover:border-white/30 cursor-pointer"
              >
                {copiedTab === activeCodeTab ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span className="text-emerald-700 dark:text-emerald-400 font-bold">{sdk.copiedCode}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>{sdk.copyCode}</span>
                  </>
                )}
              </Button>
            </div>
          </div>

          {(["web-component", "react", "shopify", "standalone"] as const).map((tab) => (
            <TabsContent key={tab} value={tab} className="mt-0">
              <div className="p-1 rounded-[2rem] bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/10">
                <div className="rounded-[calc(2rem-0.25rem)] bg-[#f5f5f7] dark:bg-zinc-950 p-4 sm:p-6 overflow-hidden">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[#6e6e73] dark:text-zinc-400 font-mono border-b border-black/[0.06] dark:border-white/5 pb-3 mb-4">
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      {fileLabelByTab[tab]}
                    </span>
                    <span>{sdk.preloadBadge}</span>
                  </div>
                  <pre className="text-xs sm:text-sm font-mono text-[#0077b6] dark:text-[#00f3ff] overflow-x-auto leading-relaxed max-h-[500px]">
                    <code>{getCurrentSnippet()}</code>
                  </pre>
                </div>
              </div>
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </section>
  );
}
