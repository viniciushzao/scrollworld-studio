"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { StudioProject } from "@/lib/types/studio";
import { StudioClient } from "@/lib/api/studio-client";
import { downloadProjectZip } from "@/lib/api/studio-export";
import { getPlayableProjectScenes, isProjectOwnedVideoUrl } from "@/lib/api/studio-storage";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Code, Copy, Check, Download, ExternalLink, Layers, Globe, FileCode, FileArchive, Loader2, AlertCircle } from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { useTranslation } from "@/lib/i18n/context";

interface ExportModalProps {
  project: StudioProject;
  isOpen: boolean;
  onClose: () => void;
  onExportConflict?: (projectId: string) => void;
}

export function serializeSafeJsonForScript(data: unknown): string {
  return JSON.stringify(data, null, 2)
    .replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export function escapeHtml(str: string): string {
  return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function resolveAbsoluteUrl(url: string | undefined, originUrl: string): string | undefined {
  if (!url || typeof url !== "string") return url;
  const trimmed = url.trim();
  if (!trimmed) return url;
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return trimmed;
  return trimmed.startsWith("/") ? `${originUrl.replace(/\/+$/, "")}${trimmed}` : trimmed;
}

export function ExportModal({ project, isOpen, onClose, onExportConflict }: ExportModalProps) {
  const [copiedTab, setCopiedTab] = useState<string | null>(null);
  const [zipDownloading, setZipDownloading] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const zipAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);
  const { dict } = useTranslation();

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
      if (zipAbortRef.current) { try { zipAbortRef.current.abort(); } catch {} zipAbortRef.current = null; }
    };
  }, []);

  useEffect(() => {
    if (zipAbortRef.current) { try { zipAbortRef.current.abort(); } catch {} zipAbortRef.current = null; }
    setZipDownloading(false);
    setZipError(null);
    if (isOpen) {
      StudioClient.flushAutosave().catch(() => {});
    }
  }, [isOpen, project.id]);

  const handleCopy = (key: string, text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedTab(key);
    if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
    copyTimeoutRef.current = setTimeout(() => {
      if (isMountedRef.current) setCopiedTab(null);
    }, 2000);
  };

  const handleZipDownload = async () => {
    if (zipDownloading) return;
    const reqId = project.id;
    if (zipAbortRef.current) { try { zipAbortRef.current.abort(); } catch {} }
    const controller = new AbortController();
    zipAbortRef.current = controller;
    setZipDownloading(true);
    setZipError(null);
    const res = await downloadProjectZip(reqId, { signal: controller.signal });
    if (!isMountedRef.current || controller.signal.aborted) return;
    if (zipAbortRef.current === controller) zipAbortRef.current = null;
    setZipDownloading(false);
    if (!res.ok) {
      if (res.status === 409) onExportConflict?.(reqId);
      setZipError(res.error || "Erro ao exportar pacote .ZIP.");
    }
  };

  const originUrl = typeof window !== "undefined" ? window.location.origin : "https://orbitflow.studio";
  const previewUrl = `${originUrl}/preview/${project.id}`;
  const damping = Number(project.settings?.dampingFactor) || 0.18;
  const linger = Number(project.settings?.lingerFactor ?? 0.3);

  const { normalizedScenes, jsonScenes } = useMemo(() => {
    const sourceScenes = getPlayableProjectScenes(project);
    const ownVideo = (url?: string) => (isProjectOwnedVideoUrl(url, project.id) ? resolveAbsoluteUrl(url, originUrl) : undefined);
    const normalized = sourceScenes.map((scene) => ({
      ...scene,
      stillUrl: resolveAbsoluteUrl(scene.stillUrl, originUrl),
      stillPosterUrl: resolveAbsoluteUrl(scene.stillPosterUrl, originUrl),
      stillDesktop: resolveAbsoluteUrl(scene.stillDesktop, originUrl),
      stillMobile: resolveAbsoluteUrl(scene.stillMobile, originUrl),
      firstFramePosterUrl: resolveAbsoluteUrl(scene.firstFramePosterUrl, originUrl),
      lastFramePosterUrl: resolveAbsoluteUrl(scene.lastFramePosterUrl, originUrl),
      videoDesktopUrl: ownVideo(scene.videoDesktopUrl) || "",
      videoMobileUrl: ownVideo(scene.videoMobileUrl),
      clipDesktop: ownVideo(scene.clipDesktop),
      clipMobile: ownVideo(scene.clipMobile),
      videoUrl: ownVideo(scene.videoUrl),
      connectorVideoUrl: ownVideo(scene.connectorVideoUrl),
    }));
    return { normalizedScenes: normalized, jsonScenes: serializeSafeJsonForScript(normalized) };
  }, [project, originUrl]);
  const safeProjectId = escapeHtml(project.id);
  const safeTitle = escapeHtml(project.title);

  const embedCode = `<!-- OrbitFlow Studio Universal Embed (<12KB) -->
<div id="orbitflow-${safeProjectId}" style="width: 100%; height: 100vh; position: relative;"></div>
<script src="${originUrl}/embed/scroll-world.js" async></script>
<script>
  window.addEventListener('load', function() {
    var runtime = window.OrbitFlow || window.ScrollWorld;
    if (runtime) {
      runtime.mount('#orbitflow-${safeProjectId}', {
        projectId: '${safeProjectId}',
        apiHost: '${originUrl}',
        dampingFactor: ${damping},
        lingerFactor: ${linger},
        mode: 'desktop',
        scenes: ${jsonScenes}
      });
    }
  });
</script>`;

  const webComponentCode = `<!-- OrbitFlow Studio Native Web Component (Shadow DOM) -->
<script type="module" src="${originUrl}/embed/scroll-world.js"></script>

<scroll-world
  project-id="${safeProjectId}"
  api-host="${originUrl}"
  damping="${damping}"
  linger="${linger}"
  style="width: 100%; height: 100vh; display: block;"
>
  <script type="application/json">
    ${jsonScenes}
  </script>
</scroll-world>`;

  const reactCode = `import React from 'react';
import { ScrollWorldPlayer } from '@scrollworld/react';

const scenes = ${jsonScenes};

export default function ExperiencePage() {
  return (
    <main className="w-full h-screen bg-black">
      <ScrollWorldPlayer
        scenes={scenes}
        dampingFactor={${damping}}
        lingerFactor={${linger}}
        lingerEasePower={3.0}
        showControls={true}
        showProgressDots={true}
      />
    </main>
  );
}`;

  const handleDownloadStandaloneHTML = () => {
    const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle} | OrbitFlow Studio</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { background: #000; color: #fff; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif; overflow-x: hidden; }
    #player-root { width: 100vw; height: 100vh; position: relative; }
  </style>
</head>
<body>
  <div id="player-root"></div>
  <script src="${originUrl}/embed/scroll-world.js"></script>
  <script>
    window.addEventListener('DOMContentLoaded', () => {
      var runtime = window.OrbitFlow || window.ScrollWorld;
      if (runtime) {
        runtime.mount('#player-root', {
          projectId: '${safeProjectId}',
          apiHost: '${originUrl}',
          dampingFactor: ${damping},
          lingerFactor: ${linger},
          scenes: ${jsonScenes}
        });
      }
    });
  </script>
</body>
</html>`;

    const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${project.id}-standalone-world.html`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[calc(100%-1.5rem)] max-w-3xl max-h-[90vh] overflow-y-auto bg-white/95 dark:bg-[#121214]/95 border-black/[0.08] dark:border-white/[0.12] backdrop-blur-3xl rounded-[28px] p-4 sm:p-6 shadow-2xl dark:shadow-apple-modal text-foreground">
        <DialogHeader>
          <div className="flex items-center gap-2 text-xs font-mono text-[#0071e3] dark:text-[#00f3ff] font-semibold">
            <OrbitFlowIcon size={16} />
            <span>{dict.exportModal.tag}</span>
          </div>
          <DialogTitle className="text-xl text-[#1d1d1f] dark:text-white font-bold tracking-tight">
            {dict.exportModal.title} — {project.title}
          </DialogTitle>
          <DialogDescription className="text-xs text-[#6e6e73] dark:text-[#86868b]">
            {dict.exportModal.subtitle}
          </DialogDescription>
        </DialogHeader>

        <div className="p-3.5 rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.08] dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <span className="text-[10px] font-mono text-[#0071e3] dark:text-[#00f3ff] block uppercase tracking-wider font-semibold">
              {dict.exportModal.previewUrlLabel}
            </span>
            <p className="text-xs text-[#1d1d1f] dark:text-[#f5f5f7] font-mono truncate pt-0.5">{previewUrl}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={() => handleCopy("share_url", previewUrl)} className="apple-button-secondary px-3.5 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer">
              {copiedTab === "share_url" ? <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-[#30d158]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedTab === "share_url" ? dict.exportModal.copied : dict.exportModal.copyLink}</span>
            </button>
            <a href={`/preview/${project.id}`} target="_blank" rel="noreferrer" aria-label={dict.exportModal.previewUrlLabel || "Preview"} className="inline-flex items-center gap-1 text-xs text-[#0071e3] dark:text-[#2997ff] hover:text-[#0077ed] dark:hover:text-[#64d2ff] p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5">
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>

        <Tabs defaultValue="zip" className="w-full mt-2">
          <TabsList className="flex w-full overflow-x-auto sm:grid sm:grid-cols-5 h-auto min-h-10 rounded-2xl sm:rounded-full bg-black/[0.04] dark:bg-white/[0.05] p-1 border border-black/[0.08] dark:border-white/[0.08]">
            <TabsTrigger value="zip" className="shrink-0 gap-1.5 text-xs rounded-full data-[state=active]:bg-[#0071e3] data-[state=active]:text-white dark:data-[state=active]:bg-[#00f3ff] dark:data-[state=active]:text-black">
              <FileArchive className="h-3.5 w-3.5" /><span>Starter Kit (.ZIP)</span>
            </TabsTrigger>
            <TabsTrigger value="embed" className="shrink-0 gap-1.5 text-xs rounded-full data-[state=active]:bg-[#0071e3] data-[state=active]:text-white dark:data-[state=active]:bg-[#00f3ff] dark:data-[state=active]:text-black">
              <Globe className="h-3.5 w-3.5" /><span>{dict.exportModal.tabUniversalJs}</span>
            </TabsTrigger>
            <TabsTrigger value="webcomponent" className="shrink-0 gap-1.5 text-xs rounded-full data-[state=active]:bg-[#0071e3] data-[state=active]:text-white dark:data-[state=active]:bg-[#00f3ff] dark:data-[state=active]:text-black">
              <Layers className="h-3.5 w-3.5" /><span>{dict.exportModal.tabWebComponent}</span>
            </TabsTrigger>
            <TabsTrigger value="react" className="shrink-0 gap-1.5 text-xs rounded-full data-[state=active]:bg-[#0071e3] data-[state=active]:text-white dark:data-[state=active]:bg-[#00f3ff] dark:data-[state=active]:text-black">
              <Code className="h-3.5 w-3.5" /><span>{dict.exportModal.tabReact}</span>
            </TabsTrigger>
            <TabsTrigger value="html" className="shrink-0 gap-1.5 text-xs rounded-full data-[state=active]:bg-[#0071e3] data-[state=active]:text-white dark:data-[state=active]:bg-[#00f3ff] dark:data-[state=active]:text-black">
              <FileCode className="h-3.5 w-3.5" /><span>{dict.exportModal.tabStandalone}</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="zip" className="space-y-4 pt-2">
            <div className="p-4 rounded-2xl bg-black/[0.02] dark:bg-white/[0.03] border border-black/[0.08] dark:border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-[#1d1d1f] dark:text-white flex items-center gap-2">
                  <FileArchive className="h-4 w-4 text-emerald-600 dark:text-[#30d158]" />
                  <span>Pacote Completo de Produção (.ZIP)</span>
                </h4>
                <span className="text-[10px] font-mono text-emerald-700 dark:text-[#30d158] bg-emerald-500/10 dark:bg-[#30d158]/10 px-2 py-0.5 rounded-full font-semibold">
                  Zero Dependências
                </span>
              </div>
              <p className="text-xs text-[#6e6e73] dark:text-[#86868b] leading-relaxed">
                Inclui todos os arquivos de vídeo H.264 sem B-frames (<code className="font-mono text-[11px]">01-media/</code>), motor em JavaScript e TypeScript (<code className="font-mono text-[11px]">02-engine/</code>), exemplos para HTML, Web Component e React/Next.js (<code className="font-mono text-[11px]">03-examples/</code>) e manual de integração para IA (<code className="font-mono text-[11px]">AI_AGENT_GUIDE.md</code>).
              </p>
            </div>

            {zipError && (
              <div role="alert" className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-700 dark:text-[#ff453a] text-xs">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{zipError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleZipDownload}
              disabled={zipDownloading}
              aria-busy={zipDownloading}
              className="apple-button-primary w-full py-3 text-xs flex items-center justify-center gap-2 font-semibold cursor-pointer shadow-lg shadow-[#0071e3]/25 disabled:opacity-60"
            >
              {zipDownloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              <span>{zipDownloading ? "Preparando .ZIP..." : "Baixar Pacote Completo (.ZIP)"}</span>
            </button>
          </TabsContent>

          {[
            { value: "embed", desc: dict.exportModal.tabUniversalJsDesc, badge: dict.exportModal.gzipBadge, badgeClass: "text-[#0071e3] dark:text-[#00f3ff]", code: embedCode, key: "embed", copied: dict.exportModal.copied, copy: dict.exportModal.copyLink },
            { value: "webcomponent", desc: dict.exportModal.webCompDesc, badge: dict.exportModal.webCompBadge, badgeClass: "text-emerald-700 dark:text-[#30d158]", code: webComponentCode, key: "webcomp", copied: dict.exportModal.copiedWebComp, copy: dict.exportModal.copyWebComp },
            { value: "react", desc: dict.exportModal.reactDesc, badge: dict.exportModal.reactBadge, badgeClass: "text-[#0071e3] dark:text-[#00f3ff]", code: reactCode, key: "react", copied: dict.exportModal.copiedReact, copy: dict.exportModal.copyReact },
          ].map((tab) => (
            <TabsContent key={tab.value} value={tab.value} className="space-y-3 pt-2">
              <div className="flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#86868b]">
                <span>{tab.desc}</span>
                <span className={`text-[10px] font-mono shrink-0 ${tab.badgeClass}`}>{tab.badge}</span>
              </div>
              <div className="relative rounded-2xl bg-[#f5f5f7] dark:bg-[#0c0c0e] p-4 border border-black/[0.08] dark:border-white/10 font-mono text-xs text-[#1d1d1f] dark:text-[#d1d1d6] overflow-x-auto max-h-56">
                <pre>{tab.code}</pre>
              </div>
              <button
                type="button"
                className="apple-button-primary w-full py-2.5 text-xs flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-[#0071e3]/20"
                onClick={() => handleCopy(tab.key, tab.code)}
              >
                {copiedTab === tab.key ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedTab === tab.key ? tab.copied : tab.copy}</span>
              </button>
            </TabsContent>
          ))}

          <TabsContent value="html" className="space-y-3 pt-2">
            <div className="p-4 rounded-2xl bg-black/[0.02] dark:bg-white/[0.03] border border-black/[0.08] dark:border-white/[0.08] space-y-1.5">
              <h4 className="text-sm font-semibold text-[#1d1d1f] dark:text-white">{dict.exportModal.standaloneTitle}</h4>
              <p className="text-xs text-[#6e6e73] dark:text-[#86868b] leading-relaxed">
                {dict.exportModal.standaloneDesc}
              </p>
            </div>

            <button
              type="button"
              className="apple-button-primary w-full py-3 text-xs flex items-center justify-center gap-2 font-semibold cursor-pointer shadow-lg shadow-[#0071e3]/25"
              onClick={handleDownloadStandaloneHTML}
            >
              <Download className="h-4 w-4" />
              <span>{dict.exportModal.downloadStandaloneWorld}</span>
            </button>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
