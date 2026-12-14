"use client";

import React, { useState } from "react";
import type {
  BulkThreadAction,
  MailDraftDTO,
  MailHubView,
  MailThreadDTO,
} from "@/types/domain-mail.types";
import {
  Star,
  Trash2,
  Archive,
  MailOpen,
  Mail,
  RotateCcw,
  FileText,
} from "lucide-react";

interface GmailThreadListProps {
  view: MailHubView;
  threads: MailThreadDTO[];
  drafts: MailDraftDTO[];
  selectedThreadIds: string[];
  activeThreadId: string | null;
  showMailboxBadge: boolean;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  onOpenThread: (threadId: string) => void;
  onOpenDraft: (draft: MailDraftDTO) => void;
  onDeleteDraft: (draftId: string) => Promise<void>;
  onBulkAction: (action: BulkThreadAction) => Promise<void>;
  onEmptyTrash: () => Promise<void>;
  onToggleStar: (thread: MailThreadDTO) => Promise<void>;
  onQuickFolder: (threadId: string, folder: "INBOX" | "ARCHIVED" | "TRASH") => Promise<void>;
  onQuickRead: (thread: MailThreadDTO) => Promise<void>;
}

export function GmailThreadList({
  view,
  threads,
  drafts,
  selectedThreadIds,
  activeThreadId,
  showMailboxBadge,
  onToggleSelect,
  onToggleSelectAll,
  onOpenThread,
  onOpenDraft,
  onDeleteDraft,
  onBulkAction,
  onEmptyTrash,
  onToggleStar,
  onQuickFolder,
  onQuickRead,
}: GmailThreadListProps) {
  const [busy, setBusy] = useState(false);

  async function runBulk(action: BulkThreadAction) {
    setBusy(true);
    try {
      await onBulkAction(action);
    } finally {
      setBusy(false);
    }
  }

  if (view === "DRAFTS") {
    return (
      <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-[#111217]">
        <div className="h-11 px-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between text-xs text-[#6e6e73] dark:text-[#86868b]">
          <span className="font-semibold">Rascunhos salvos ({drafts.length})</span>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-black/[0.06] dark:divide-white/[0.06]">
          {drafts.length === 0 ? (
            <div className="p-12 text-center text-xs text-[#6e6e73] dark:text-[#86868b]">
              Nenhum rascunho salvo nesta visualização.
            </div>
          ) : (
            drafts.map((d) => (
              <div
                key={d.id}
                onClick={() => onOpenDraft(d)}
                className="h-11 px-4 flex items-center gap-3 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] cursor-pointer text-xs"
              >
                <FileText className="w-4 h-4 text-red-500 shrink-0" />
                <span className="text-red-500 font-semibold w-20 shrink-0">Rascunho</span>
                <span className="w-44 truncate font-medium text-[#1d1d1f] dark:text-white shrink-0">
                  {d.toEmail || "(Sem destinatário)"}
                </span>
                <div className="flex-1 min-w-0 truncate text-[#6e6e73] dark:text-[#86868b]">
                  <span className="font-semibold text-[#1d1d1f] dark:text-[#e5e5ea]">
                    {d.subject || "(Sem assunto)"}
                  </span>
                  {d.textBody ? ` — ${d.textBody.slice(0, 80)}` : ""}
                </div>
                <span className="text-[11px] font-mono text-[#6e6e73] dark:text-[#86868b] shrink-0">
                  {d.mailboxAddress}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void onDeleteDraft(d.id);
                  }}
                  title="Descartar rascunho"
                  className="p-1.5 rounded-full hover:bg-red-500/15 text-[#6e6e73] hover:text-red-500 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  const allSelected = threads.length > 0 && selectedThreadIds.length === threads.length;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-[#111217]">
      {/* Bulk Action Bar */}
      <div className="h-11 px-3 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={onToggleSelectAll}
            className="rounded cursor-pointer"
            aria-label="Selecionar todas"
          />

          {selectedThreadIds.length > 0 ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => void runBulk("MARK_READ")}
                title="Marcar como lidas"
                className="p-1.5 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#444746] dark:text-[#d1d1d6] cursor-pointer"
              >
                <MailOpen className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runBulk("MARK_UNREAD")}
                title="Marcar como não lidas"
                className="p-1.5 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#444746] dark:text-[#d1d1d6] cursor-pointer"
              >
                <Mail className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runBulk("ARCHIVE")}
                title="Arquivar"
                className="p-1.5 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#444746] dark:text-[#d1d1d6] cursor-pointer"
              >
                <Archive className="w-4 h-4" />
              </button>
              {view === "TRASH" ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runBulk("RESTORE")}
                    title="Restaurar para Caixa de entrada"
                    className="p-1.5 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-emerald-500 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runBulk("DELETE_FOREVER")}
                    title="Excluir definitivamente"
                    className="px-2 py-1 rounded text-[11px] font-semibold bg-red-500/15 text-red-500 hover:bg-red-500/25 cursor-pointer"
                  >
                    Excluir definitivo
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runBulk("MOVE_TO_TRASH")}
                  title="Mover para Excluídos"
                  className="p-1.5 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#444746] dark:text-[#d1d1d6] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ) : (
            <span className="text-xs text-[#6e6e73] dark:text-[#86868b] pl-1">
              {threads.length} conversa(s)
            </span>
          )}
        </div>

        {view === "TRASH" && threads.length > 0 && (
          <button
            type="button"
            onClick={() => void onEmptyTrash()}
            className="h-7 px-3 rounded-lg text-[11px] font-semibold text-red-500 hover:bg-red-500/10 cursor-pointer"
          >
            Esvaziar lixeira agora
          </button>
        )}
      </div>

      {/* Thread Rows */}
      <div className="flex-1 overflow-y-auto divide-y divide-black/[0.06] dark:divide-white/[0.06]">
        {threads.length === 0 ? (
          <div className="p-12 text-center text-xs text-[#6e6e73] dark:text-[#86868b]">
            Nenhuma conversa encontrada nesta pasta.
          </div>
        ) : (
          threads.map((t) => {
            const isUnread = t.unreadCount > 0;
            const isSelected = selectedThreadIds.includes(t.id);
            const isActive = activeThreadId === t.id;
            return (
              <div
                key={t.id}
                onClick={() => onOpenThread(t.id)}
                className={`group h-11 px-3 flex items-center gap-2.5 text-xs cursor-pointer transition-colors ${
                  isActive
                    ? "bg-[#2997ff]/12 dark:bg-[#00f3ff]/12"
                    : isUnread
                      ? "bg-white dark:bg-[#171921] font-semibold"
                      : "bg-black/[0.015] dark:bg-[#0f1015] hover:bg-black/[0.04] dark:hover:bg-white/[0.04]"
                }`}
              >
                <input
                  type="checkbox"
                  checked={isSelected}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => onToggleSelect(t.id)}
                  className="rounded cursor-pointer shrink-0"
                />

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void onToggleStar(t);
                  }}
                  className="p-1 cursor-pointer shrink-0"
                  title="Com estrela"
                >
                  <Star
                    className={`w-4 h-4 ${
                      t.isStarred
                        ? "fill-amber-400 text-amber-400"
                        : "text-[#9ca3af] hover:text-amber-400"
                    }`}
                  />
                </button>

                <span
                  className={`w-40 sm:w-48 truncate shrink-0 ${
                    isUnread ? "text-[#1d1d1f] dark:text-white font-bold" : "text-[#444746] dark:text-[#b4b6be]"
                  }`}
                >
                  {t.externalName || t.externalEmail}
                </span>

                <div className="flex-1 min-w-0 flex items-center gap-1.5 truncate">
                  {t.labels.map((lbl) => (
                    <span
                      key={lbl.id}
                      style={{ backgroundColor: `${lbl.color}22`, color: lbl.color }}
                      className="text-[10px] px-1.5 py-0.5 rounded font-semibold shrink-0"
                    >
                      {lbl.name}
                    </span>
                  ))}
                  {showMailboxBadge && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.08] font-mono text-[#6e6e73] dark:text-[#a1a1a6] shrink-0">
                      {t.mailboxAddress.split("@")[0]}@
                    </span>
                  )}
                  <span className={`truncate ${isUnread ? "text-[#1d1d1f] dark:text-white font-bold" : "text-[#1d1d1f] dark:text-[#e5e5ea]"}`}>
                    {t.subject}
                  </span>
                  {t.lastMessagePreview && (
                    <span className="truncate font-normal text-[#6e6e73] dark:text-[#86868b]">
                      — {t.lastMessagePreview}
                    </span>
                  )}
                </div>

                {/* Hover Quick Actions */}
                <div className="hidden group-hover:flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onQuickFolder(t.id, "ARCHIVED");
                    }}
                    title="Arquivar"
                    className="p-1.5 rounded-full hover:bg-black/[0.08] dark:hover:bg-white/[0.1] text-[#6e6e73] dark:text-[#d1d1d6] cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onQuickFolder(t.id, view === "TRASH" ? "INBOX" : "TRASH");
                    }}
                    title={view === "TRASH" ? "Restaurar" : "Excluir"}
                    className="p-1.5 rounded-full hover:bg-black/[0.08] dark:hover:bg-white/[0.1] text-[#6e6e73] dark:text-[#d1d1d6] cursor-pointer"
                  >
                    {view === "TRASH" ? <RotateCcw className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onQuickRead(t);
                    }}
                    title={isUnread ? "Marcar como lido" : "Marcar como não lido"}
                    className="p-1.5 rounded-full hover:bg-black/[0.08] dark:hover:bg-white/[0.1] text-[#6e6e73] dark:text-[#d1d1d6] cursor-pointer"
                  >
                    {isUnread ? <MailOpen className="w-3.5 h-3.5" /> : <Mail className="w-3.5 h-3.5" />}
                  </button>
                </div>

                <span className="group-hover:hidden text-[11px] text-[#6e6e73] dark:text-[#86868b] font-mono shrink-0">
                  {new Date(t.lastMessageAtIso).toLocaleDateString()}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
