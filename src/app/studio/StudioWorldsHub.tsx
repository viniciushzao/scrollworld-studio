"use client";

import React, { useState, useEffect, useRef } from "react";
import { StudioProject } from "@/lib/types/studio";
import { isProjectReadyForPlayback } from "@/lib/api/studio-storage";
import { downloadProjectZip } from "@/lib/api/studio-export";
import { useTranslation } from "@/lib/i18n/context";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import {
  Plus,
  Play,
  Edit3,
  FileArchive,
  Trash2,
  Loader2,
  AlertCircle,
  Monitor,
  Smartphone,
  Layers,
  Calendar,
  Coins,
  X,
} from "lucide-react";

interface StudioWorldsHubProps {
  projects: StudioProject[];
  userCredits: number | null;
  isLoading?: boolean;
  onSelectProject: (proj: StudioProject) => void;
  onStartNewWorld: () => void;
  onDeleteProject: (id: string) => Promise<void>;
  onExportConflict?: (projectId: string) => void;
}

const HUB_COPY = {
  "pt-BR": {
    title: "Meus Mundos Criados",
    subtitle: "Escolha um mundo para visualizar no player a 60 FPS, baixe o pacote completo (.ZIP) ou crie uma nova experiência.",
    createNew: "Criar Novo Mundo",
    createFirst: "Criar Meu Primeiro Mundo",
    emptyTitle: "Nenhum mundo criado ainda",
    emptyDesc: "Envie de 2 a 6 fotos para gerar transições contínuas interativas a 60 FPS em segundos.",
    loading: "Carregando seus mundos...",
    openPlayer: "Abrir Player",
    continueEdit: "Continuar e Gerar Mundo",
    retryEdit: "Revisar e Tentar Novamente",
    zipLabel: ".ZIP",
    readyBadge: "PRONTO",
    generatingBadge: "GERANDO",
    failedBadge: "FALHOU",
    draftBadge: "RASCUNHO",
  },
  en: {
    title: "My Created Worlds",
    subtitle: "Pick a world to open the 60 FPS interactive player, download the full package (.ZIP), or create a new experience.",
    createNew: "Create New World",
    createFirst: "Create My First World",
    emptyTitle: "No worlds created yet",
    emptyDesc: "Upload 2 to 6 photos to generate seamless 60 FPS interactive transitions in seconds.",
    loading: "Loading your worlds...",
    openPlayer: "Open Player",
    continueEdit: "Continue & Generate World",
    retryEdit: "Review & Retry",
    zipLabel: ".ZIP",
    readyBadge: "READY",
    generatingBadge: "GENERATING",
    failedBadge: "FAILED",
    draftBadge: "DRAFT",
  },
  "zh-CN": {
    title: "我创建的世界",
    subtitle: "选择一个世界打开 60 FPS 交互播放器、下载完整包 (.ZIP)，或创建全新体验。",
    createNew: "创建新世界",
    createFirst: "创建我的第一个世界",
    emptyTitle: "暂无已创建的世界",
    emptyDesc: "上传 2 到 6 张照片，即刻生成流畅的 60 FPS 交互体验。",
    loading: "正在加载您的世界...",
    openPlayer: "打开播放器",
    continueEdit: "继续并生成世界",
    retryEdit: "检查并重试",
    zipLabel: ".ZIP",
    readyBadge: "就绪",
    generatingBadge: "生成中",
    failedBadge: "失败",
    draftBadge: "草稿",
  },
} as const;

export function StudioWorldsHub({
  projects,
  userCredits,
  isLoading = false,
  onSelectProject,
  onStartNewWorld,
  onDeleteProject,
  onExportConflict,
}: StudioWorldsHubProps) {
  const { locale, dict } = useTranslation();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [downloadingZipId, setDownloadingZipId] = useState<string | null>(null);
  const [zipErrorState, setZipErrorState] = useState<{ projectId: string; message: string } | null>(null);
  const isMountedRef = useRef(true);
  const copy = HUB_COPY[locale === "es" ? "en" : locale] ?? HUB_COPY["pt-BR"];

  useEffect(() => {
    isMountedRef.current = true;
    return () => { isMountedRef.current = false; };
  }, []);

  const handleDownloadZip = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (downloadingZipId) return;
    setDownloadingZipId(id);
    setZipErrorState(null);
    const res = await downloadProjectZip(id);
    if (!isMountedRef.current) return;
    setDownloadingZipId(null);
    if (!res.ok) {
      if (res.status === 409) onExportConflict?.(id);
      setZipErrorState({ projectId: id, message: res.error || "Erro ao baixar o pacote .ZIP." });
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!window.confirm(dict.projectGrid.deleteConfirm)) return;
    setDeletingId(id);
    try {
      await onDeleteProject(id);
    } catch (err) {
      console.error("[StudioWorldsHub] Failed to delete project:", err);
    } finally {
      if (isMountedRef.current) setDeletingId(null);
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status.toLowerCase()) {
      case "ready": return copy.readyBadge;
      case "generating": return copy.generatingBadge;
      case "error":
      case "failed": return copy.failedBadge;
      default: return copy.draftBadge;
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-in fade-in duration-300 select-text">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/[0.08] dark:border-white/[0.08]">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1d1d1f] dark:text-white">{copy.title}</h1>
          <p className="text-xs sm:text-sm text-[#6e6e73] dark:text-[#86868b] max-w-2xl">{copy.subtitle}</p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] text-xs font-mono text-[#1d1d1f] dark:text-white" title={dict.studio.creditsTooltip}>
            <Coins className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            <span>${userCredits !== null ? userCredits.toFixed(2) : "..."}</span>
          </div>
          <button
            type="button"
            onClick={onStartNewWorld}
            className="apple-button-primary h-10 px-5 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer shadow-lg shadow-[#0071e3]/20 dark:shadow-[#00f3ff]/15"
          >
            <Plus className="h-4 w-4" />
            <span>{copy.createNew}</span>
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="py-24 flex flex-col items-center justify-center gap-3 text-[#6e6e73] dark:text-[#86868b]">
          <Loader2 className="h-7 w-7 animate-spin text-[#0071e3] dark:text-[#00f3ff]" />
          <span className="text-xs font-medium">{copy.loading}</span>
        </div>
      ) : projects.length === 0 ? (
        <div className="py-20 px-6 rounded-3xl border border-dashed border-black/[0.12] dark:border-white/15 bg-white/60 dark:bg-white/[0.02] text-center space-y-5 max-w-xl mx-auto">
          <div className="h-14 w-14 rounded-2xl bg-[#0071e3]/10 dark:bg-[#00f3ff]/10 flex items-center justify-center mx-auto">
            <OrbitFlowIcon size={28} />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-[#1d1d1f] dark:text-white">{copy.emptyTitle}</h2>
            <p className="text-xs sm:text-sm text-[#6e6e73] dark:text-[#86868b]">{copy.emptyDesc}</p>
          </div>
          <button type="button" onClick={onStartNewWorld} className="apple-button-primary h-11 px-6 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer">
            <Plus className="h-4 w-4" />
            <span>{copy.createFirst}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {projects.map((proj) => {
            const firstScene = proj.scenes?.[0];
            const thumbUrl = firstScene?.stillPosterUrl || firstScene?.stillUrl || "";
            const isMobile = proj.settings?.aspectRatio === "9:16";
            const sceneCount = proj.scenes?.length || 0;
            const dateStr = new Date(proj.updatedAt || proj.createdAt).toLocaleDateString(locale, { day: "2-digit", month: "short", year: "numeric" });
            const isReady = isProjectReadyForPlayback(proj);
            const effectiveStatus = isReady ? "ready" : proj.status === "ready" ? "draft" : proj.status;
            const actionLabel = isReady ? copy.openPlayer : effectiveStatus === "error" ? copy.retryEdit : copy.continueEdit;

            return (
              <article
                key={proj.id}
                className="group rounded-2xl border border-black/[0.08] dark:border-white/10 bg-white dark:bg-[#121216] overflow-hidden flex flex-col justify-between shadow-sm hover:shadow-xl hover:border-[#0071e3]/40 dark:hover:border-[#00f3ff]/40 transition-all"
              >
                <button
                  type="button"
                  onClick={() => onSelectProject(proj)}
                  aria-label={`${isReady ? copy.openPlayer : copy.continueEdit}: ${proj.title}`}
                  className="w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0071e3]"
                >
                  <span className="block relative aspect-video w-full bg-zinc-900 overflow-hidden">
                    {thumbUrl ? (
                      <img src={thumbUrl} alt={proj.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                    ) : (
                      <span className="w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-900 to-black">
                        <OrbitFlowIcon size={32} />
                      </span>
                    )}
                    <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/30 pointer-events-none" />
                    <span className="absolute top-3 left-3 flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-black/75 text-white border border-white/15 backdrop-blur-md">
                        {getStatusLabel(effectiveStatus)}
                      </span>
                      {isReady && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 backdrop-blur-md">
                          {dict.studio.fpsBadge}
                        </span>
                      )}
                    </span>
                    <span className="absolute top-3 right-3 px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/75 text-zinc-200 border border-white/15 backdrop-blur-md inline-flex items-center gap-1">
                      {isMobile ? <Smartphone className="h-3 w-3" /> : <Monitor className="h-3 w-3" />}
                      <span>{isMobile ? "9:16" : "16:9"}</span>
                    </span>
                  </span>

                  <span className="block p-4 space-y-2">
                    <span className="block text-sm font-bold text-[#1d1d1f] dark:text-white truncate group-hover:text-[#0071e3] dark:group-hover:text-[#00f3ff] transition-colors">
                      {proj.title}
                    </span>
                    <span className="flex items-center justify-between text-[11px] text-[#6e6e73] dark:text-[#86868b]">
                      <span className="inline-flex items-center gap-1">
                        <Layers className="h-3 w-3" />
                        {sceneCount} {sceneCount === 1 ? dict.projectGrid.sceneSingular : dict.projectGrid.scenePlural}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {dateStr}
                      </span>
                    </span>
                  </span>
                </button>

                <div>
                  {zipErrorState?.projectId === proj.id && (
                    <div role="alert" className="mx-4 mb-2 flex items-center justify-between gap-2 p-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-700 dark:text-[#ff453a] text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span className="leading-snug">{zipErrorState.message}</span>
                      </div>
                      <button type="button" onClick={() => setZipErrorState(null)} aria-label="Fechar" className="p-0.5 rounded hover:bg-red-500/10 shrink-0 cursor-pointer">
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )}

                  <div className="px-4 pb-4 pt-2 flex items-center gap-2 border-t border-black/[0.05] dark:border-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => onSelectProject(proj)}
                      aria-label={`${actionLabel}: ${proj.title}`}
                      className="flex-1 apple-button-primary h-9 px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {isReady ? <Play className="h-3.5 w-3.5 fill-current" /> : <Edit3 className="h-3.5 w-3.5" />}
                      <span>{actionLabel}</span>
                    </button>

                    {isReady && (
                      <button
                        type="button"
                        onClick={(e) => handleDownloadZip(e, proj.id)}
                        disabled={Boolean(downloadingZipId)}
                        aria-busy={downloadingZipId === proj.id}
                        aria-label={`${dict.studio.downloadZipBtn}: ${proj.title}`}
                        className="apple-button-secondary h-9 px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 text-emerald-700 dark:text-[#30d158] hover:border-emerald-500/40 transition-colors cursor-pointer disabled:opacity-60"
                        title={dict.studio.downloadZipBtn}
                      >
                        {downloadingZipId === proj.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileArchive className="h-3.5 w-3.5" />}
                        <span>{copy.zipLabel}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={(e) => handleDelete(e, proj.id)}
                      disabled={deletingId === proj.id}
                      className="h-9 w-9 rounded-xl border border-black/[0.08] dark:border-white/10 hover:bg-red-500/10 text-[#6e6e73] dark:text-[#86868b] hover:text-red-600 dark:hover:text-red-400 inline-flex items-center justify-center transition-colors cursor-pointer"
                      title={dict.projectGrid.deleteTitle}
                      aria-label={`${dict.projectGrid.deleteTitle}: ${proj.title}`}
                    >
                      {deletingId === proj.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
