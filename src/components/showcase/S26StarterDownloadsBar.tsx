"use client";

import React from "react";
import { Download, FileArchive, Film, Image as ImageIcon, FileCode2, FolderTree, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/i18n/context";
import {
  getS26MediaAssets,
  STARTER_KIT_ZIP_FILENAME,
  STARTER_KIT_ZIP_HREF,
} from "@/lib/showcase/s26-code-snippets";

const ASSET_ICONS: Record<string, React.ReactNode> = {
  "desktop-mp4": <Film className="h-3.5 w-3.5 text-[#0077b6] dark:text-[#00f3ff]" />,
  "mobile-mp4": <Film className="h-3.5 w-3.5 text-[#2997ff] dark:text-[#64d2ff]" />,
  "poster-png": <ImageIcon className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />,
  "engine-js": <FileCode2 className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />,
};

export function S26StarterDownloadsBar() {
  const { dict } = useTranslation();
  const d = dict.s26Showcase.downloads;
  const mediaAssets = getS26MediaAssets(d.assets);

  return (
    <div className="mb-8 rounded-3xl bg-white dark:bg-zinc-950/90 border border-black/[0.08] dark:border-white/10 p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#0077b6] dark:text-[#00f3ff]">
            <FolderTree className="h-3.5 w-3.5 shrink-0" />
            <span>{d.badge}</span>
          </div>
          <h3 className="text-base sm:text-xl font-bold text-[#1d1d1f] dark:text-white tracking-tight">
            {d.title}
          </h3>
          <p className="text-xs sm:text-sm text-[#6e6e73] dark:text-zinc-400 leading-relaxed">
            {d.desc}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>{d.pillFiles}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/10 px-2.5 py-0.5 text-[11px] font-medium text-[#1d1d1f] dark:text-zinc-300">
              <span>{d.pillZeroDeps}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/10 px-2.5 py-0.5 text-[11px] font-medium text-[#1d1d1f] dark:text-zinc-300">
              <span>{d.pillFolders}</span>
            </span>
          </div>
        </div>

        <a
          href={STARTER_KIT_ZIP_HREF}
          download={STARTER_KIT_ZIP_FILENAME}
          className="w-full lg:w-auto shrink-0"
        >
          <Button
            variant="applePrimary"
            size="lg"
            className="w-full lg:w-auto gap-2.5 px-6 text-xs sm:text-sm cursor-pointer shadow-lg shadow-[#00f3ff]/20"
          >
            <FileArchive className="h-4 w-4" />
            <span>{d.ctaDownload}</span>
          </Button>
        </a>
      </div>

      <div className="pt-4 border-t border-black/[0.06] dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {mediaAssets.map((asset) => (
          <a
            key={asset.id}
            href={asset.href}
            download={asset.filename}
            className="group flex items-center justify-between gap-2 rounded-2xl border border-black/[0.08] dark:border-white/10 bg-[#f5f5f7] dark:bg-zinc-900/80 hover:border-[#2997ff]/50 dark:hover:border-[#00f3ff]/50 px-3.5 py-2.5 transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-xl bg-white dark:bg-zinc-800 border border-black/[0.05] dark:border-white/10 flex items-center justify-center shrink-0">
                {ASSET_ICONS[asset.id]}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#1d1d1f] dark:text-white truncate">
                  {asset.label}
                </div>
                <div className="text-[11px] font-mono text-[#6e6e73] dark:text-zinc-400 truncate">
                  {asset.meta}
                </div>
              </div>
            </div>
            <Download className="h-3.5 w-3.5 text-[#6e6e73] dark:text-zinc-400 group-hover:text-[#0077b6] dark:group-hover:text-[#00f3ff] shrink-0 transition-colors" />
          </a>
        ))}
      </div>
    </div>
  );
}
