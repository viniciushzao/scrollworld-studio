"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { StudioProject } from "@/lib/types/studio";
import { AutosaveStatus } from "@/lib/api/studio-client";
import { downloadProjectZip } from "@/lib/api/studio-export";
import { useTranslation } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";
import {
  Plus,
  Download,
  ChevronDown,
  Coins,
  Cloud,
  Check,
  Loader2,
  AlertCircle,
  Eye,
  Edit3,
  FileArchive,
  ArrowLeft,
  Monitor,
  Smartphone,
  X,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

const HEADER_COPY = {
  "pt-BR": { backToWorlds: "Meus Mundos", desktopShort: "Desktop (16:9)", mobileShort: "Mobile (9:16)", viewportGroup: "Formato de visualização" },
  en: { backToWorlds: "My Worlds", desktopShort: "Desktop (16:9)", mobileShort: "Mobile (9:16)", viewportGroup: "Viewport mode" },
  "zh-CN": { backToWorlds: "我的世界", desktopShort: "桌面端 (16:9)", mobileShort: "移动端 (9:16)", viewportGroup: "视图模式" },
} as const;

interface StudioHeaderBarProps {
  projects: StudioProject[];
  activeProject: StudioProject | null;
  autosaveStatus: AutosaveStatus;
  userCredits: number | null;
  isProjectReady: boolean;
  viewMode: "hub" | "create" | "preview";
  viewportMode: "desktop" | "mobile";
  onViewportModeChange: (mode: "desktop" | "mobile") => void;
  onOpenHub: () => void;
  onSelectProject: (proj: StudioProject) => void;
  onStartNewWorld: () => void;
  onToggleViewMode: () => void;
  onOpenExportModal: () => void;
  onExportConflict?: (projectId: string) => void;
}

export function StudioHeaderBar({
  projects,
  activeProject,
  autosaveStatus,
  userCredits,
  isProjectReady,
  viewMode,
  viewportMode,
  onViewportModeChange,
  onOpenHub,
  onSelectProject,
  onStartNewWorld,
  onToggleViewMode,
  onOpenExportModal,
  onExportConflict,
}: StudioHeaderBarProps) {
  const { locale, dict } = useTranslation();
  const copy = HEADER_COPY[locale === "es" ? "en" : locale] ?? HEADER_COPY["pt-BR"];
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const isMountedRef = useRef(true);
  const activeProjectRef = useRef<StudioProject | null>(activeProject);
  activeProjectRef.current = activeProject;
  const errTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (errTimerRef.current) clearTimeout(errTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setZipError(null);
    if (errTimerRef.current) {
      clearTimeout(errTimerRef.current);
      errTimerRef.current = null;
    }
  }, [activeProject?.id, viewMode]);

  const handleDownloadZip = async () => {
    const reqId = activeProject?.id;
    if (!reqId || isDownloadingZip) return;
    setIsDownloadingZip(true);
    setZipError(null);
    const res = await downloadProjectZip(reqId);
    if (!isMountedRef.current) return;
    setIsDownloadingZip(false);
    if (!res.ok) {
      if (res.status === 409) onExportConflict?.(reqId);
      if (activeProjectRef.current?.id === reqId) {
        setZipError(res.error || "Erro ao baixar .ZIP.");
        if (errTimerRef.current) clearTimeout(errTimerRef.current);
        errTimerRef.current = setTimeout(() => {
          if (isMountedRef.current) setZipError(null);
        }, 6000);
      }
    }
  };

  return (
    <>
      <header className="relative h-12 border-b border-black/[0.08] dark:border-white/[0.08] bg-white/90 dark:bg-[#0c0c0e]/90 backdrop-blur-2xl px-2 sm:px-4 flex items-center justify-between gap-1.5 sm:gap-2 z-30 shrink-0 transition-colors duration-200 overflow-x-clip">
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenHub}
            aria-label={copy.backToWorlds}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 h-8 px-2 sm:px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer",
              viewMode === "hub"
                ? "bg-[#0071e3]/10 text-[#0071e3] dark:bg-[#00f3ff]/15 dark:text-[#00f3ff] font-semibold"
                : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
            )}
            title={copy.backToWorlds}
          >
            {viewMode !== "hub" && <ArrowLeft className="h-3.5 w-3.5" />}
            <span className={cn(viewMode !== "hub" ? "hidden sm:inline" : "inline")}>{copy.backToWorlds}</span>
          </button>

          {viewMode !== "hub" && projects.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={activeProject?.title || dict.studio.newWorld}
                  className="inline-flex items-center gap-1 sm:gap-1.5 h-8 px-2 sm:px-2.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.04] border border-black/[0.08] dark:border-white/[0.08] hover:bg-black/[0.08] dark:hover:bg-white/[0.08] text-xs font-medium text-[#1d1d1f] dark:text-white transition-all cursor-pointer min-w-0"
                >
                  <span className="max-w-[72px] sm:max-w-[150px] truncate">
                    {activeProject?.title || dict.studio.newWorld}
                  </span>
                  <ChevronDown className="h-3 w-3 text-[#6e6e73] dark:text-[#86868b] shrink-0" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="w-60 bg-white/95 dark:bg-[#18181b]/95 border-black/[0.08] dark:border-white/10 backdrop-blur-xl text-xs text-[#1d1d1f] dark:text-white"
              >
                <DropdownMenuItem
                  onClick={onStartNewWorld}
                  className="flex items-center gap-2 cursor-pointer font-medium text-[#0071e3] dark:text-[#2997ff]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{dict.studio.createNewWorld}</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-black/[0.08] dark:bg-white/10" />
                {projects.map((p) => (
                  <DropdownMenuItem
                    key={p.id}
                    aria-current={p.id === activeProject?.id ? "true" : undefined}
                    onClick={() => onSelectProject(p)}
                    className="flex items-center justify-between cursor-pointer"
                  >
                    <span className="truncate">{p.title}</span>
                    {p.id === activeProject?.id && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#0071e3] dark:bg-[#2997ff]" />
                    )}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {viewMode !== "hub" && activeProject && (
            <div role="status" aria-live="polite" className="hidden xl:flex items-center gap-1.5 h-6 px-2.5 rounded-full bg-black/[0.04] dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/[0.06] text-[10px] font-mono text-[#6e6e73] dark:text-[#86868b] whitespace-nowrap shrink-0">
              {autosaveStatus === "saving" && (
                <>
                  <Loader2 className="h-2.5 w-2.5 animate-spin text-[#0071e3] dark:text-[#2997ff]" />
                  <span className="text-[#0071e3] dark:text-[#2997ff]">{dict.studio.autosaveSaving}</span>
                </>
              )}
              {autosaveStatus === "saved" && (
                <>
                  <Check className="h-2.5 w-2.5 text-emerald-700 dark:text-[#30d158]" />
                  <span className="text-emerald-700 dark:text-[#30d158]">{dict.studio.autosaveSaved}</span>
                </>
              )}
              {autosaveStatus === "error" && (
                <>
                  <AlertCircle className="h-2.5 w-2.5 text-red-600 dark:text-[#ff453a]" />
                  <span className="text-red-600 dark:text-[#ff453a]">{dict.studio.autosaveError}</span>
                </>
              )}
              {autosaveStatus === "idle" && (
                <>
                  <Cloud className="h-2.5 w-2.5 opacity-60" />
                  <span>{dict.studio.autosaveIdle}</span>
                </>
              )}
            </div>
          )}
        </div>

        {viewMode === "preview" && (
          <div role="group" aria-label={copy.viewportGroup} className="hidden md:flex items-center gap-1 rounded-full bg-black/[0.04] dark:bg-white/[0.05] p-0.5 border border-black/[0.08] dark:border-white/[0.08]">
            <button
              type="button"
              aria-pressed={viewportMode === "desktop"}
              onClick={() => onViewportModeChange("desktop")}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium transition-all cursor-pointer",
                viewportMode === "desktop"
                  ? "bg-[#0071e3] text-white dark:bg-[#00f3ff] dark:text-black font-semibold shadow-sm"
                  : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
              )}
            >
              <Monitor className="h-3 w-3" />
              <span>{copy.desktopShort}</span>
            </button>
            <button
              type="button"
              aria-pressed={viewportMode === "mobile"}
              onClick={() => onViewportModeChange("mobile")}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium transition-all cursor-pointer",
                viewportMode === "mobile"
                  ? "bg-[#0071e3] text-white dark:bg-[#00f3ff] dark:text-black font-semibold shadow-sm"
                  : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
              )}
            >
              <Smartphone className="h-3 w-3" />
              <span>{copy.mobileShort}</span>
            </button>
          </div>
        )}

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <Link
            href="/dashboard"
            aria-label={dict.studio.creditsTooltip}
            className="inline-flex items-center justify-center gap-1.5 h-8 px-2 sm:px-2.5 rounded-full bg-black/[0.04] dark:bg-white/[0.04] border border-black/[0.08] dark:border-white/[0.08] hover:bg-black/[0.08] dark:hover:bg-white/[0.08] text-xs font-mono text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white whitespace-nowrap transition-all"
            title={dict.studio.creditsTooltip}
          >
            <Coins className="h-3 w-3 text-amber-600 dark:text-amber-400" />
            <span>${userCredits !== null ? userCredits.toFixed(2) : "..."}</span>
          </Link>

          {isProjectReady && viewMode !== "hub" && (
            <button
              type="button"
              onClick={onToggleViewMode}
              title={viewMode === "preview" ? dict.studio.editPhotos : dict.studio.viewPreview}
              aria-label={viewMode === "preview" ? dict.studio.editPhotos : dict.studio.viewPreview}
              className="apple-button-secondary h-8 px-2 sm:px-3 text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              {viewMode === "preview" ? (
                <>
                  <Edit3 className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                  <span className="hidden sm:inline">{dict.studio.editPhotos}</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5 text-emerald-700 dark:text-[#30d158]" />
                  <span className="hidden sm:inline">{dict.studio.viewPreview}</span>
                </>
              )}
            </button>
          )}

          {(viewMode === "preview" || viewMode === "hub") && (
            <button
              type="button"
              onClick={onStartNewWorld}
              aria-label={dict.studio.newWorld}
              className="apple-button-secondary h-8 px-2 sm:px-3 text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              title={dict.studio.newWorldTooltip}
            >
              <Plus className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
              <span className="hidden sm:inline">{dict.studio.newWorld}</span>
            </button>
          )}

          {viewMode === "preview" && isProjectReady && activeProject && (
            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={isDownloadingZip}
              aria-busy={isDownloadingZip}
              aria-label={dict.studio.downloadZipBtn}
              className="apple-button-secondary h-8 px-2 sm:px-3 text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer hover:border-emerald-500/40 text-emerald-700 dark:text-[#30d158] transition-all disabled:opacity-60"
              title={dict.studio.downloadZipBtn}
            >
              {isDownloadingZip ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileArchive className="h-3.5 w-3.5" />}
              <span className="hidden lg:inline">{dict.studio.downloadZipBtn}</span>
              <span className="hidden sm:inline lg:hidden">.ZIP</span>
            </button>
          )}

          {viewMode === "preview" && isProjectReady && (
            <button
              type="button"
              onClick={onOpenExportModal}
              aria-label={dict.studio.exportCodeBtn}
              title={dict.studio.exportCodeBtn}
              className="apple-button-primary h-8 px-2 sm:px-3 text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{dict.studio.exportCodeBtn}</span>
            </button>
          )}
        </div>
      </header>

      {zipError && (
        <div role="alert" className="fixed top-16 left-4 right-4 sm:left-auto sm:right-4 z-50 max-w-sm flex items-center justify-between gap-2 p-3 rounded-xl bg-white dark:bg-[#1c1c1e] border border-red-500/30 shadow-xl text-red-700 dark:text-[#ff453a] text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{zipError}</span>
          </div>
          <button type="button" onClick={() => setZipError(null)} aria-label="Fechar" className="p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
