"use client";

import React from "react";
import Link from "next/link";
import type { DomainMailboxDTO } from "@/types/domain-mail.types";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import {
  Menu,
  Search,
  X,
  RefreshCw,
  Settings2,
  ArrowLeft,
  SlidersHorizontal,
} from "lucide-react";

interface GmailTopBarProps {
  domain: string;
  mailboxes: DomainMailboxDTO[];
  selectedMailboxId: string | null;
  searchQuery: string;
  onlyUnread: boolean;
  isLoading: boolean;
  onToggleSidebar: () => void;
  onChangeMailbox: (mailboxId: string | null) => void;
  onSearchChange: (q: string) => void;
  onToggleOnlyUnread: () => void;
  onRefresh: () => void;
  onOpenMailboxModal: () => void;
}

export function GmailTopBar({
  domain,
  mailboxes,
  selectedMailboxId,
  searchQuery,
  onlyUnread,
  isLoading,
  onToggleSidebar,
  onChangeMailbox,
  onSearchChange,
  onToggleOnlyUnread,
  onRefresh,
  onOpenMailboxModal,
}: GmailTopBarProps) {
  return (
    <header className="h-16 shrink-0 border-b border-black/[0.08] dark:border-white/[0.08] bg-white/95 dark:bg-[#0b0b0f] px-3 sm:px-5 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Alternar barra lateral"
          className="h-9 w-9 rounded-full flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#1d1d1f] dark:text-[#e5e5ea] cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2">
          <OrbitFlowIcon size={28} surface="squircle" />
          <div className="hidden sm:flex flex-col leading-none">
            <span className="text-sm font-extrabold tracking-tight text-[#1d1d1f] dark:text-white">
              OrbitFlow <span className="text-[#0077b6] dark:text-[#00f3ff]">Mail</span>
            </span>
            <span className="text-[10px] font-mono text-[#6e6e73] dark:text-[#86868b]">
              @{domain}
            </span>
          </div>
        </div>
      </div>

      {/* Central Gmail Search Bar */}
      <div className="flex-1 max-w-2xl flex items-center gap-2 h-11 rounded-full px-4 bg-black/[0.04] dark:bg-[#16181f] border border-black/[0.08] dark:border-white/[0.08] focus-within:border-[#2997ff] dark:focus-within:border-[#00f3ff] focus-within:bg-white dark:focus-within:bg-[#1a1d26] transition-all">
        <Search className="w-4 h-4 text-[#6e6e73] dark:text-[#86868b] shrink-0" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Pesquisar no email (assunto, remetente, conteúdo)..."
          className="w-full bg-transparent text-xs sm:text-sm text-[#1d1d1f] dark:text-white placeholder:text-[#6e6e73] dark:placeholder:text-[#86868b] focus:outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange("")}
            aria-label="Limpar pesquisa"
            className="p-1 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.1] text-[#6e6e73] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={onToggleOnlyUnread}
          title="Filtrar apenas não lidos"
          className={`h-7 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
            onlyUnread
              ? "bg-[#2997ff] text-white dark:bg-[#00f3ff] dark:text-black"
              : "bg-black/[0.05] dark:bg-white/[0.08] text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-white"
          }`}
        >
          <SlidersHorizontal className="w-3 h-3" />
          <span className="hidden md:inline">Não lidos</span>
        </button>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-2 shrink-0">
        <select
          value={selectedMailboxId || "ALL"}
          onChange={(e) => onChangeMailbox(e.target.value === "ALL" ? null : e.target.value)}
          className="hidden md:block h-9 rounded-full px-3 text-xs font-mono bg-black/[0.04] dark:bg-[#16181f] text-[#1d1d1f] dark:text-white border border-black/[0.08] dark:border-white/[0.08]"
        >
          <option value="ALL">Todas as caixas (@{domain})</option>
          {mailboxes.map((mbx) => (
            <option key={mbx.id} value={mbx.id}>
              {mbx.address}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          title="Atualizar"
          className="h-9 w-9 rounded-full flex items-center justify-center bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.1] text-[#1d1d1f] dark:text-white cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
        </button>

        <button
          type="button"
          onClick={onOpenMailboxModal}
          className="h-9 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.1] text-[#1d1d1f] dark:text-white border border-black/[0.08] dark:border-white/[0.08] cursor-pointer"
        >
          <Settings2 className="w-3.5 h-3.5 text-[#0077b6] dark:text-[#00f3ff]" />
          <span className="hidden lg:inline">Contas</span>
        </button>

        <Link
          href="/admin/mail"
          className="h-9 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1 bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.1] text-[#6e6e73] dark:text-[#a1a1a6]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Admin</span>
        </Link>
      </div>
    </header>
  );
}
