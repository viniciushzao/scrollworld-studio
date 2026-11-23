"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useTranslation } from "@/lib/i18n/context";
import {
  Search,
  ExternalLink,
  Trash2,
  Film,
  Layers,
  Calendar,
  Monitor,
  Smartphone,
  Play,
  Loader2,
  FileArchive,
} from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { Input } from "@/components/ui/input";

export interface DashboardProjectItem {
  id: string;
  slug?: string | null;
  title: string;
  description?: string | null;
  status: string;
  aspectRatio?: string;
  sceneCount?: number;
  scenes?: unknown[];
  createdAt?: string | Date;
  updatedAt: string | Date;
}

interface ProjectGridProps {
  projects: DashboardProjectItem[];
  onDeleteProject: (id: string) => Promise<void> | void;
  isLoading?: boolean;
}

export function ProjectGrid({
  projects,
  onDeleteProject,
  isLoading = false,
}: ProjectGridProps) {
  const { locale, dict } = useTranslation();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filteredProjects = useMemo(() => {
    return projects.filter((project) => {
      const matchesSearch =
        project.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (project.description || "").toLowerCase().includes(searchTerm.toLowerCase());
      
      const normalizedStatus = (project.status || "DRAFT").toUpperCase();
      const matchesStatus =
        statusFilter === "ALL" || normalizedStatus === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [projects, searchTerm, statusFilter]);

  const handleDelete = async (id: string) => {
    if (!confirm(dict.projectGrid.deleteConfirm)) return;
    setDeletingId(id);
    try {
      await onDeleteProject(id);
    } finally {
      setDeletingId(null);
    }
  };

  const getStatusLabel = (status: string): string => {
    const normalized = (status || "DRAFT").toUpperCase();
    const statuses = dict.projectGrid.statuses;
    if (normalized in statuses) {
      return statuses[normalized as keyof typeof statuses];
    }
    return normalized;
  };

  const getStatusBadge = (status: string) => {
    const s = (status || "").toUpperCase();
    switch (s) {
      case "READY":
        return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20";
      case "GENERATING":
      case "PROCESSING":
        return "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20 animate-pulse";
      case "FAILED":
      case "ERROR":
        return "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20";
      default:
        return "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20";
    }
  };

  return (
    <div className="space-y-4">
      {/* Search & Status Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6e6e73] dark:text-[#86868b]" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={dict.projectGrid.searchPlaceholder}
            className="pl-9 h-9 text-xs rounded-xl bg-white dark:bg-black/40 border-black/[0.08] dark:border-white/10"
          />
        </div>

        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/[0.08] overflow-x-auto">
          {["ALL", "READY", "GENERATING", "DRAFT", "FAILED"].map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                statusFilter === status
                  ? "bg-[#2997ff] text-white dark:bg-[#00f3ff] dark:text-black shadow-xs font-semibold"
                  : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
              }`}
            >
              {status === "ALL" ? dict.projectGrid.filterAll : getStatusLabel(status)}
            </button>
          ))}
        </div>
      </div>

      {/* Grid */}
      {isLoading ? (
        <div className="py-16 flex flex-col items-center justify-center text-center text-[#6e6e73] dark:text-[#86868b] gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-[#2997ff] dark:text-[#00f3ff]" />
          <span className="text-xs">{dict.projectGrid.loadingProjects}</span>
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="py-16 text-center rounded-2xl border border-dashed border-black/[0.08] dark:border-white/10 p-8 space-y-3">
          <div className="w-10 h-10 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] flex items-center justify-center mx-auto text-[#6e6e73] dark:text-[#86868b]">
            <Film className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-[#1d1d1f] dark:text-white">
              {dict.projectGrid.emptyTitle}
            </h4>
            <p className="text-xs text-[#6e6e73] dark:text-[#86868b] mt-1">
              {searchTerm || statusFilter !== "ALL"
                ? dict.projectGrid.emptyFilteredSubtitle
                : dict.projectGrid.emptyDefaultSubtitle}
            </p>
          </div>
          <Link
            href="/studio?new=1"
            className="apple-button-primary px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <OrbitFlowIcon size={15} />
            <span>{dict.projectGrid.emptyCta}</span>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProjects.map((project) => {
            const scenesCount = project.sceneCount ?? project.scenes?.length ?? 4;
            const isMobile = project.aspectRatio === "9:16";
            const updatedDate = new Date(project.updatedAt).toLocaleDateString(locale, {
              day: "2-digit",
              month: "short",
              year: "numeric",
            });

            return (
              <div
                key={project.id}
                className="rounded-2xl border border-black/[0.08] dark:border-white/10 bg-white dark:bg-[#121214] p-4 flex flex-col justify-between shadow-xs hover:shadow-md transition-all group"
              >
                <div className="space-y-3">
                  {/* Status & Format */}
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-full border font-semibold ${getStatusBadge(
                        project.status
                      )}`}
                    >
                      {getStatusLabel(project.status || "DRAFT")}
                    </span>
                    <span className="flex items-center gap-1 text-[11px] font-mono text-[#6e6e73] dark:text-[#86868b]">
                      {isMobile ? (
                        <>
                          <Smartphone className="w-3 h-3" /> 9:16
                        </>
                      ) : (
                        <>
                          <Monitor className="w-3 h-3" /> 16:9
                        </>
                      )}
                    </span>
                  </div>

                  {/* Title & Desc */}
                  <div>
                    <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-white tracking-tight line-clamp-1 group-hover:text-[#0077b6] dark:group-hover:text-[#00f3ff] transition-colors">
                      {project.title}
                    </h3>
                    <p className="text-xs text-[#6e6e73] dark:text-[#86868b] line-clamp-2 mt-1">
                      {project.description || dict.projectGrid.noDescription}
                    </p>
                  </div>

                  {/* Scene Count & Date */}
                  <div className="flex items-center justify-between text-[11px] text-[#6e6e73] dark:text-[#86868b] pt-1 border-t border-black/[0.04] dark:border-white/[0.06]">
                    <span className="flex items-center gap-1">
                      <Layers className="w-3 h-3" /> {scenesCount}{" "}
                      {scenesCount === 1
                        ? dict.projectGrid.sceneSingular
                        : dict.projectGrid.scenePlural}
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3" /> {updatedDate}
                    </span>
                  </div>
                </div>

                {/* Card Actions */}
                <div className="flex items-center gap-2 pt-4 mt-3 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <Link
                    href={`/studio?projectId=${project.id}`}
                    className="flex-1 apple-button-primary py-1.5 text-xs font-medium flex items-center justify-center gap-1.5"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>{dict.projectGrid.openInStudio}</span>
                  </Link>

                  {(project.status === "READY" || project.status === "COMPLETED") && (
                    <a
                      href={`/api/projects/${project.id}/export`}
                      download={`orbitflow-${project.slug || project.id}-starter-kit.zip`}
                      className="p-2 rounded-xl border border-black/[0.08] dark:border-white/10 hover:border-emerald-500/30 hover:bg-emerald-500/10 text-emerald-600 dark:text-[#30d158] transition-colors"
                      title={dict.projectGrid.downloadZip}
                      aria-label={dict.projectGrid.downloadZip}
                    >
                      <FileArchive className="w-3.5 h-3.5" />
                    </a>
                  )}

                  <Link
                    href={`/preview/${project.slug || project.id}`}
                    target="_blank"
                    className="p-2 rounded-xl border border-black/[0.08] dark:border-white/10 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white transition-colors"
                    title={dict.projectGrid.previewTitle}
                    aria-label={dict.projectGrid.previewTitle}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>

                  <button
                    onClick={() => handleDelete(project.id)}
                    disabled={deletingId === project.id}
                    className="p-2 rounded-xl border border-black/[0.08] dark:border-white/10 hover:bg-red-500/10 text-[#6e6e73] dark:text-[#86868b] hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
                    title={dict.projectGrid.deleteTitle}
                    aria-label={dict.projectGrid.deleteTitle}
                  >
                    {deletingId === project.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
