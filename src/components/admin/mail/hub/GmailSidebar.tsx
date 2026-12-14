"use client";

import React, { useState } from "react";
import type {
  DomainMailboxDTO,
  MailboxCountsDTO,
  MailHubView,
  MailLabelDTO,
} from "@/types/domain-mail.types";
import {
  Pencil,
  Inbox,
  Star,
  Send,
  FileText,
  Mail,
  Archive,
  ShieldAlert,
  Trash2,
  Plus,
  Tag,
  X,
} from "lucide-react";

interface GmailSidebarProps {
  mailboxes: DomainMailboxDTO[];
  counts: MailboxCountsDTO[];
  labels: MailLabelDTO[];
  selectedMailboxId: string | null;
  activeView: MailHubView;
  selectedLabelId: string | null;
  onCompose: () => void;
  onSelectView: (view: MailHubView) => void;
  onSelectMailbox: (mailboxId: string | null) => void;
  onSelectLabel: (labelId: string | null) => void;
  onOpenMailboxModal: () => void;
  onCreateLabel: (name: string, color: string) => Promise<void>;
  onDeleteLabel: (labelId: string) => Promise<void>;
}

const LABEL_COLORS = ["#2997ff", "#00f3ff", "#30d158", "#ff9f0a", "#ff453a", "#bf5af2"];

export function GmailSidebar({
  mailboxes,
  counts,
  labels,
  selectedMailboxId,
  activeView,
  selectedLabelId,
  onCompose,
  onSelectView,
  onSelectMailbox,
  onSelectLabel,
  onOpenMailboxModal,
  onCreateLabel,
  onDeleteLabel,
}: GmailSidebarProps) {
  const [creatingLabel, setCreatingLabel] = useState(false);
  const [newLabelName, setNewLabelName] = useState("");
  const [newLabelColor, setNewLabelColor] = useState(LABEL_COLORS[0]);

  const relevantCounts = selectedMailboxId
    ? counts.filter((c) => c.mailboxId === selectedMailboxId)
    : counts;

  const totals = relevantCounts.reduce(
    (acc, c) => ({
      inboxUnread: acc.inboxUnread + c.inboxUnread,
      starredTotal: acc.starredTotal + c.starredTotal,
      sentTotal: acc.sentTotal + c.sentTotal,
      draftsTotal: acc.draftsTotal + c.draftsTotal,
      trashTotal: acc.trashTotal + c.trashTotal,
    }),
    { inboxUnread: 0, starredTotal: 0, sentTotal: 0, draftsTotal: 0, trashTotal: 0 }
  );

  const navItems: Array<{
    view: MailHubView;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { view: "INBOX", label: "Caixa de entrada", icon: <Inbox className="w-4 h-4" />, badge: totals.inboxUnread },
    { view: "STARRED", label: "Com estrela", icon: <Star className="w-4 h-4" />, badge: totals.starredTotal },
    { view: "SENT", label: "Enviados", icon: <Send className="w-4 h-4" />, badge: totals.sentTotal },
    { view: "DRAFTS", label: "Rascunhos", icon: <FileText className="w-4 h-4" />, badge: totals.draftsTotal },
    { view: "ALL", label: "Todos os e-mails", icon: <Mail className="w-4 h-4" /> },
    { view: "ARCHIVED", label: "Arquivados", icon: <Archive className="w-4 h-4" /> },
    { view: "SPAM", label: "Spam", icon: <ShieldAlert className="w-4 h-4" /> },
    { view: "TRASH", label: "Excluídos", icon: <Trash2 className="w-4 h-4" />, badge: totals.trashTotal },
  ];

  async function handleSaveLabel(e: React.FormEvent) {
    e.preventDefault();
    if (!newLabelName.trim()) return;
    await onCreateLabel(newLabelName.trim(), newLabelColor);
    setNewLabelName("");
    setCreatingLabel(false);
  }

  return (
    <aside className="w-64 shrink-0 border-r border-black/[0.08] dark:border-white/[0.08] bg-white/80 dark:bg-[#0d0e12] flex flex-col overflow-y-auto p-3 gap-4 select-none">
      {/* Gmail Compose Button */}
      <button
        type="button"
        onClick={onCompose}
        className="h-12 px-5 rounded-2xl bg-[#c2e7ff] hover:bg-[#b0dcfa] text-[#001d35] dark:bg-[#00f3ff] dark:hover:bg-[#3df7ff] dark:text-black font-bold text-sm inline-flex items-center gap-3 shadow-sm transition-all w-fit cursor-pointer"
      >
        <Pencil className="w-4 h-4" />
        <span>Escrever</span>
      </button>

      {/* Folders */}
      <nav className="space-y-0.5">
        {navItems.map((item) => {
          const active = activeView === item.view && !selectedLabelId;
          return (
            <button
              key={item.view}
              type="button"
              onClick={() => {
                onSelectLabel(null);
                onSelectView(item.view);
              }}
              className={`w-full h-9 px-3 rounded-r-full flex items-center justify-between text-xs transition-colors cursor-pointer ${
                active
                  ? "bg-[#d3e3fd] text-[#041e49] dark:bg-[#2997ff]/20 dark:text-[#00f3ff] font-bold"
                  : "text-[#444746] dark:text-[#b4b6be] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] font-medium"
              }`}
            >
              <span className="flex items-center gap-3 truncate">
                {item.icon}
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badge === "number" && item.badge > 0 && (
                <span className="text-[11px] font-bold tabular-nums">{item.badge}</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Mailboxes Section */}
      <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.08] space-y-1.5">
        <div className="px-2 flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#6e6e73] dark:text-[#86868b]">
            Caixas do Domínio
          </span>
          <button
            type="button"
            onClick={onOpenMailboxModal}
            title="Nova caixa ou configurar envio/recebimento"
            className="p-1 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#0077b6] dark:text-[#00f3ff] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onSelectMailbox(null)}
          className={`w-full h-8 px-2.5 rounded-lg flex items-center justify-between text-xs cursor-pointer ${
            selectedMailboxId === null
              ? "bg-black/[0.07] dark:bg-white/[0.1] font-semibold text-[#1d1d1f] dark:text-white"
              : "text-[#6e6e73] dark:text-[#a1a1a6] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
          }`}
        >
          <span>Todas as caixas</span>
          <span className="text-[10px] font-mono">{mailboxes.length}</span>
        </button>

        {mailboxes.map((mbx) => {
          const c = counts.find((item) => item.mailboxId === mbx.id);
          const selected = selectedMailboxId === mbx.id;
          return (
            <button
              key={mbx.id}
              type="button"
              onClick={() => onSelectMailbox(mbx.id)}
              className={`w-full h-8 px-2.5 rounded-lg flex items-center justify-between text-xs cursor-pointer ${
                selected
                  ? "bg-[#2997ff]/15 text-[#0077b6] dark:bg-[#00f3ff]/15 dark:text-[#00f3ff] font-semibold"
                  : "text-[#444746] dark:text-[#b4b6be] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    !mbx.isActive
                      ? "bg-amber-500"
                      : mbx.canSend && mbx.canReceive
                        ? "bg-emerald-500"
                        : "bg-sky-400"
                  }`}
                  title={`Ativa: ${mbx.isActive ? "Sim" : "Não"} | Enviar: ${mbx.canSend ? "Sim" : "Não"} | Receber: ${mbx.canReceive ? "Sim" : "Não"}`}
                />
                <span className="font-mono text-[11px] truncate">{mbx.localPart}@</span>
              </span>
              {c && c.inboxUnread > 0 && (
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[#2997ff] text-white font-bold">
                  {c.inboxUnread}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Labels Section */}
      <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.08] space-y-1.5">
        <div className="px-2 flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#6e6e73] dark:text-[#86868b]">
            Marcadores
          </span>
          <button
            type="button"
            onClick={() => setCreatingLabel((v) => !v)}
            className="p-1 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#6e6e73] dark:text-[#a1a1a6] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {creatingLabel && (
          <form onSubmit={handleSaveLabel} className="p-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] space-y-2">
            <input
              type="text"
              required
              placeholder="Nome do marcador"
              value={newLabelName}
              onChange={(e) => setNewLabelName(e.target.value)}
              className="w-full h-7 px-2 rounded-lg text-xs bg-white dark:bg-[#0b0b0f] text-[#1d1d1f] dark:text-white border border-black/10 dark:border-white/10"
            />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1">
                {LABEL_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setNewLabelColor(color)}
                    style={{ backgroundColor: color }}
                    className={`w-3.5 h-3.5 rounded-full cursor-pointer ${
                      newLabelColor === color ? "ring-2 ring-white" : ""
                    }`}
                  />
                ))}
              </div>
              <button
                type="submit"
                className="px-2 py-0.5 rounded bg-[#2997ff] text-white text-[10px] font-bold cursor-pointer"
              >
                Criar
              </button>
            </div>
          </form>
        )}

        {labels.map((lbl) => (
          <div
            key={lbl.id}
            className={`group h-8 px-2.5 rounded-lg flex items-center justify-between text-xs ${
              selectedLabelId === lbl.id
                ? "bg-black/[0.07] dark:bg-white/[0.1] font-semibold text-[#1d1d1f] dark:text-white"
                : "text-[#444746] dark:text-[#b4b6be] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
            }`}
          >
            <button
              type="button"
              onClick={() => {
                onSelectView("ALL");
                onSelectLabel(selectedLabelId === lbl.id ? null : lbl.id);
              }}
              className="flex-1 flex items-center gap-2 min-w-0 text-left cursor-pointer"
            >
              <Tag className="w-3.5 h-3.5 shrink-0" style={{ color: lbl.color }} />
              <span className="truncate">{lbl.name}</span>
            </button>
            <button
              type="button"
              onClick={() => void onDeleteLabel(lbl.id)}
              className="opacity-0 group-hover:opacity-100 p-0.5 text-[#6e6e73] hover:text-red-500 cursor-pointer"
              title="Excluir marcador"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>
    </aside>
  );
}
