"use client";

import React, { useState } from "react";
import type {
  MailLabelDTO,
  MailMessageDTO,
  MailThreadDTO,
} from "@/types/domain-mail.types";
import {
  ArrowLeft,
  Archive,
  Trash2,
  RotateCcw,
  Star,
  Tag,
  Reply,
  Forward,
  Send,
  Mail,
} from "lucide-react";

interface GmailConversationViewProps {
  thread: MailThreadDTO;
  messages: MailMessageDTO[];
  labels: MailLabelDTO[];
  loading: boolean;
  onBack: () => void;
  onUpdateThread: (patch: {
    folder?: "INBOX" | "ARCHIVED" | "SPAM" | "TRASH";
    isStarred?: boolean;
    unreadCount?: number;
    labelIds?: string[];
  }) => Promise<void>;
  onDeleteForever: () => Promise<void>;
  onSendReply: (textBody: string) => Promise<boolean>;
  onForward: (lastMessage: MailMessageDTO) => void;
}

export function GmailConversationView({
  thread,
  messages,
  labels,
  loading,
  onBack,
  onUpdateThread,
  onDeleteForever,
  onSendReply,
  onForward,
}: GmailConversationViewProps) {
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [labelMenuOpen, setLabelMenuOpen] = useState(false);
  const [rawTextMode, setRawTextMode] = useState<Record<string, boolean>>({});

  const threadLabelIds = thread.labels.map((l) => l.id);

  async function toggleLabel(labelId: string) {
    const next = threadLabelIds.includes(labelId)
      ? threadLabelIds.filter((id) => id !== labelId)
      : [...threadLabelIds, labelId];
    await onUpdateThread({ labelIds: next });
  }

  async function handleReplySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!replyText.trim()) return;
    setSending(true);
    try {
      const ok = await onSendReply(replyText.trim());
      if (ok) {
        setReplyText("");
        setReplyOpen(false);
      }
    } finally {
      setSending(false);
    }
  }

  const lastMessage = messages[messages.length - 1] || null;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-[#111217]">
      {/* Toolbar */}
      <div className="h-12 px-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onBack}
            title="Voltar para a lista"
            className="p-2 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#444746] dark:text-[#e5e5ea] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void onUpdateThread({ folder: "ARCHIVED" })}
            title="Arquivar"
            className="p-2 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#444746] dark:text-[#e5e5ea] cursor-pointer"
          >
            <Archive className="w-4 h-4" />
          </button>

          {thread.folder === "TRASH" ? (
            <>
              <button
                type="button"
                onClick={() => void onUpdateThread({ folder: "INBOX" })}
                title="Restaurar para Caixa de entrada"
                className="p-2 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-emerald-500 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => void onDeleteForever()}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-red-500/15 text-red-500 hover:bg-red-500/25 cursor-pointer"
              >
                Excluir definitivo
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void onUpdateThread({ folder: "TRASH" })}
              title="Mover para Excluídos"
              className="p-2 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#444746] dark:text-[#e5e5ea] cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => void onUpdateThread({ unreadCount: 1 })}
            title="Marcar como não lido"
            className="p-2 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#444746] dark:text-[#e5e5ea] cursor-pointer"
          >
            <Mail className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void onUpdateThread({ isStarred: !thread.isStarred })}
            title="Estrela"
            className="p-2 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
          >
            <Star
              className={`w-4 h-4 ${
                thread.isStarred ? "fill-amber-400 text-amber-400" : "text-[#9ca3af]"
              }`}
            />
          </button>

          {/* Label Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setLabelMenuOpen((v) => !v)}
              title="Aplicar marcador"
              className="p-2 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#444746] dark:text-[#e5e5ea] cursor-pointer"
            >
              <Tag className="w-4 h-4" />
            </button>
            {labelMenuOpen && (
              <div className="absolute left-0 top-10 z-30 w-48 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1a1c24] shadow-xl p-2 space-y-1">
                {labels.length === 0 ? (
                  <p className="text-[11px] text-[#6e6e73] px-2 py-1">Crie um marcador na barra lateral.</p>
                ) : (
                  labels.map((lbl) => (
                    <label
                      key={lbl.id}
                      className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={threadLabelIds.includes(lbl.id)}
                        onChange={() => void toggleLabel(lbl.id)}
                      />
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: lbl.color }} />
                      <span className="truncate text-[#1d1d1f] dark:text-white">{lbl.name}</span>
                    </label>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[#6e6e73] dark:text-[#a1a1a6]">
          {thread.mailboxAddress}
        </span>
      </div>

      {/* Subject & Labels Header */}
      <div className="px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.06] shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg sm:text-xl font-bold text-[#1d1d1f] dark:text-white">
            {thread.subject}
          </h2>
          {thread.labels.map((lbl) => (
            <span
              key={lbl.id}
              style={{ backgroundColor: `${lbl.color}22`, color: lbl.color }}
              className="text-[11px] px-2 py-0.5 rounded-md font-semibold"
            >
              {lbl.name}
            </span>
          ))}
        </div>
      </div>

      {/* Messages Chronological Thread */}
      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
        {loading ? (
          <p className="text-xs text-[#6e6e73]">Carregando conversa...</p>
        ) : (
          messages.map((msg) => {
            const showPlain = rawTextMode[msg.id] || !msg.htmlBody;
            return (
              <div
                key={msg.id}
                className="rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-black/[0.015] dark:bg-[#161820] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-[#1d1d1f] dark:text-white">
                      {msg.fromName ? `${msg.fromName} <${msg.fromEmail}>` : msg.fromEmail}
                    </div>
                    <div className="text-[11px] text-[#6e6e73] dark:text-[#86868b] mt-0.5">
                      Para: <span className="font-mono">{msg.toEmail}</span>
                      {msg.ccEmails.length > 0 && (
                        <> · Cc: <span className="font-mono">{msg.ccEmails.join(", ")}</span></>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {msg.htmlBody && (
                      <button
                        type="button"
                        onClick={() =>
                          setRawTextMode((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                        }
                        className="text-[10px] px-2 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] text-[#6e6e73] dark:text-[#a1a1a6] cursor-pointer"
                      >
                        {showPlain ? "Ver HTML" : "Ver Texto"}
                      </button>
                    )}
                    <span className="text-[11px] font-mono text-[#6e6e73] dark:text-[#86868b]">
                      {new Date(msg.createdAtIso).toLocaleString()}
                    </span>
                  </div>
                </div>

                {!showPlain && msg.htmlBody ? (
                  <iframe
                    sandbox=""
                    title={`Email content ${msg.id}`}
                    srcDoc={msg.htmlBody}
                    className="w-full min-h-[220px] rounded-xl bg-white border border-black/10"
                  />
                ) : (
                  <pre className="whitespace-pre-wrap font-sans text-xs sm:text-sm leading-relaxed text-[#1d1d1f] dark:text-[#e5e5ea]">
                    {msg.textBody}
                  </pre>
                )}
              </div>
            );
          })
        )}

        {/* Action Buttons or Inline Reply */}
        {!replyOpen ? (
          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReplyOpen(true)}
              className="h-9 px-4 rounded-full border border-black/[0.12] dark:border-white/[0.16] text-xs font-semibold text-[#1d1d1f] dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-2 cursor-pointer"
            >
              <Reply className="w-3.5 h-3.5" />
              <span>Responder</span>
            </button>
            {lastMessage && (
              <button
                type="button"
                onClick={() => onForward(lastMessage)}
                className="h-9 px-4 rounded-full border border-black/[0.12] dark:border-white/[0.16] text-xs font-semibold text-[#1d1d1f] dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-2 cursor-pointer"
              >
                <Forward className="w-3.5 h-3.5" />
                <span>Encaminhar</span>
              </button>
            )}
          </div>
        ) : (
          <form
            onSubmit={handleReplySubmit}
            className="rounded-2xl border border-[#2997ff]/40 bg-white dark:bg-[#161820] p-4 space-y-3"
          >
            <div className="text-[11px] font-mono text-[#6e6e73] dark:text-[#86868b]">
              Respondendo de {thread.mailboxAddress} para {thread.externalEmail}
            </div>
            <textarea
              rows={5}
              required
              autoFocus
              placeholder="Escreva sua resposta..."
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              className="w-full rounded-xl p-3 text-xs sm:text-sm bg-black/[0.03] dark:bg-[#0d0e12] text-[#1d1d1f] dark:text-white border border-black/[0.08] dark:border-white/[0.1]"
            />
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setReplyOpen(false)}
                className="text-xs text-[#6e6e73] hover:text-red-500 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={sending}
                className="h-9 px-5 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] dark:bg-[#00f3ff] dark:text-black text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sending ? "Enviando..." : "Enviar"}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
