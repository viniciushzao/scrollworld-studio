"use client";

import React, { useState, useEffect, useCallback } from "react";
import type {
  DomainMailboxDTO,
  MailFolder,
  MailMessageDTO,
  MailThreadDTO,
} from "@/types/domain-mail.types";
import { Send, Plus, Inbox, SendHorizonal, X } from "lucide-react";

interface MailInboxViewProps {
  mailboxes: DomainMailboxDTO[];
  threads: MailThreadDTO[];
  selectedThreadId: string | null;
  onSelectThread: (threadId: string) => void;
  onRefresh: () => void;
}

export function MailInboxView({
  mailboxes,
  threads,
  selectedThreadId,
  onSelectThread,
  onRefresh,
}: MailInboxViewProps) {
  const [mailboxFilter, setMailboxFilter] = useState<string>("ALL");
  const [folderFilter, setFolderFilter] = useState<MailFolder | "ALL">("ALL");
  const [messages, setMessages] = useState<MailMessageDTO[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [composeOpen, setComposeOpen] = useState(false);
  const [composeFrom, setComposeFrom] = useState(mailboxes[0]?.address || "commercial@orbitflow.space");
  const [composeTo, setComposeTo] = useState("");
  const [composeSubject, setComposeSubject] = useState("");
  const [composeBody, setComposeBody] = useState("");

  useEffect(() => {
    if (mailboxes.length > 0 && !mailboxes.some((m) => m.address === composeFrom)) {
      setComposeFrom(mailboxes[0].address);
    }
  }, [mailboxes, composeFrom]);

  const loadThreadMessages = useCallback(async (threadId: string) => {
    setLoadingMessages(true);
    try {
      const res = await fetch(`/api/admin/mail/messages?threadId=${encodeURIComponent(threadId)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: { messages?: MailMessageDTO[] } };
        setMessages(json.data?.messages || []);
      }
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    if (selectedThreadId) {
      void loadThreadMessages(selectedThreadId);
    } else {
      setMessages([]);
    }
  }, [selectedThreadId, loadThreadMessages]);

  const activeThread = threads.find((t) => t.id === selectedThreadId) || null;
  const filteredThreads = threads.filter((t) => {
    if (mailboxFilter !== "ALL" && t.mailboxId !== mailboxFilter) return false;
    if (folderFilter !== "ALL" && t.folder !== folderFilter) return false;
    return true;
  });

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeThread || !replyText.trim()) return;
    setSending(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/mail/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromAddress: activeThread.mailboxAddress,
          toEmail: activeThread.externalEmail,
          toName: activeThread.externalName || undefined,
          subject: activeThread.subject.startsWith("Re:") ? activeThread.subject : `Re: ${activeThread.subject}`,
          textBody: replyText.trim(),
          threadId: activeThread.id,
        }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        setFeedback(json.error || "Falha ao enviar resposta.");
      } else {
        setReplyText("");
        await loadThreadMessages(activeThread.id);
        onRefresh();
      }
    } finally {
      setSending(false);
    }
  }

  async function handleComposeSend(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/mail/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromAddress: composeFrom,
          toEmail: composeTo.trim(),
          subject: composeSubject.trim(),
          textBody: composeBody.trim(),
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        data?: { threadId?: string };
      };
      if (!res.ok || !json.success) {
        setFeedback(json.error || "Falha ao enviar email.");
      } else {
        setComposeOpen(false);
        setComposeTo("");
        setComposeSubject("");
        setComposeBody("");
        onRefresh();
        if (json.data?.threadId) onSelectThread(json.data.threadId);
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white/80 dark:bg-white/[0.03] border border-black/[0.08] dark:border-white/[0.08] rounded-2xl p-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={mailboxFilter}
            onChange={(e) => setMailboxFilter(e.target.value)}
            className="h-9 rounded-xl px-3 text-xs bg-black/[0.04] dark:bg-white/[0.06] text-[#1d1d1f] dark:text-white border border-black/[0.08] dark:border-white/[0.08]"
          >
            <option value="ALL">Todas as caixas</option>
            {mailboxes.map((mbx) => (
              <option key={mbx.id} value={mbx.id}>
                {mbx.address}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setFolderFilter(folderFilter === "INBOX" ? "ALL" : "INBOX")}
            className={`h-9 px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              folderFilter === "INBOX"
                ? "bg-[#2997ff] text-white dark:bg-[#00f3ff] dark:text-black"
                : "bg-black/[0.04] dark:bg-white/[0.06] text-[#6e6e73] dark:text-[#a1a1a6]"
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>Recebidos</span>
          </button>

          <button
            type="button"
            onClick={() => setFolderFilter(folderFilter === "SENT" ? "ALL" : "SENT")}
            className={`h-9 px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              folderFilter === "SENT"
                ? "bg-[#2997ff] text-white dark:bg-[#00f3ff] dark:text-black"
                : "bg-black/[0.04] dark:bg-white/[0.06] text-[#6e6e73] dark:text-[#a1a1a6]"
            }`}
          >
            <SendHorizonal className="w-3.5 h-3.5" />
            <span>Enviados</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setComposeOpen(true)}
          className="apple-button-primary h-9 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Novo Email</span>
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl px-4 py-2.5 text-xs bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
          {feedback}
        </div>
      )}

      {/* Compose Panel */}
      {composeOpen && (
        <form
          onSubmit={handleComposeSend}
          className="rounded-2xl border border-[#2997ff]/30 bg-white/90 dark:bg-white/[0.04] p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-white">Escrever Novo Email</h3>
            <button type="button" onClick={() => setComposeOpen(false)} className="text-[#6e6e73] hover:text-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={composeFrom}
              onChange={(e) => setComposeFrom(e.target.value)}
              className="h-9 rounded-xl px-3 text-xs bg-black/[0.04] dark:bg-white/[0.06] text-[#1d1d1f] dark:text-white border border-black/[0.08] dark:border-white/[0.1]"
            >
              {mailboxes.filter((m) => m.isActive).map((mbx) => (
                <option key={mbx.id} value={mbx.address}>
                  De: {mbx.address}
                </option>
              ))}
            </select>
            <input
              type="email"
              required
              placeholder="Para: cliente@empresa.com"
              value={composeTo}
              onChange={(e) => setComposeTo(e.target.value)}
              className="h-9 rounded-xl px-3 text-xs bg-black/[0.04] dark:bg-white/[0.06] text-[#1d1d1f] dark:text-white border border-black/[0.08] dark:border-white/[0.1]"
            />
          </div>
          <input
            type="text"
            required
            placeholder="Assunto"
            value={composeSubject}
            onChange={(e) => setComposeSubject(e.target.value)}
            className="w-full h-9 rounded-xl px-3 text-xs bg-black/[0.04] dark:bg-white/[0.06] text-[#1d1d1f] dark:text-white border border-black/[0.08] dark:border-white/[0.1]"
          />
          <textarea
            required
            rows={4}
            placeholder="Escreva sua mensagem..."
            value={composeBody}
            onChange={(e) => setComposeBody(e.target.value)}
            className="w-full rounded-xl p-3 text-xs bg-black/[0.04] dark:bg-white/[0.06] text-[#1d1d1f] dark:text-white border border-black/[0.08] dark:border-white/[0.1]"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={sending}
              className="apple-button-primary h-9 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? "Enviando..." : "Enviar via Brevo"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] divide-y divide-black/[0.06] dark:divide-white/[0.06] max-h-[620px] overflow-y-auto">
          {filteredThreads.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6e6e73] dark:text-[#86868b]">
              Nenhuma conversa encontrada nesta visualização.
            </div>
          ) : (
            filteredThreads.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectThread(t.id)}
                className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                  selectedThreadId === t.id
                    ? "bg-[#2997ff]/10 dark:bg-[#00f3ff]/10"
                    : "hover:bg-black/[0.03] dark:hover:bg-white/[0.03]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1d1d1f] dark:text-white truncate">
                    {t.externalName || t.externalEmail}
                  </span>
                  <span className="text-[10px] font-mono text-[#6e6e73] dark:text-[#86868b] shrink-0">
                    {new Date(t.lastMessageAtIso).toLocaleDateString()}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] text-[#6e6e73] dark:text-[#a1a1a6] font-mono">
                    {t.mailboxAddress}
                  </span>
                  {t.source === "OUTBOUND_AGENT" && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-semibold">
                      Prospecção
                    </span>
                  )}
                  {t.unreadCount > 0 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#2997ff] text-white font-bold">
                      {t.unreadCount}
                    </span>
                  )}
                </div>
                <p className="text-xs font-medium text-[#1d1d1f] dark:text-[#e5e5ea] mt-1.5 truncate">
                  {t.subject}
                </p>
                {t.lastMessagePreview && (
                  <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b] mt-0.5 truncate">
                    {t.lastMessagePreview}
                  </p>
                )}
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] p-4 flex flex-col min-h-[420px] max-h-[620px]">
          {!activeThread ? (
            <div className="flex-1 flex items-center justify-center text-xs text-[#6e6e73] dark:text-[#86868b]">
              Selecione uma conversa para ler ou responder.
            </div>
          ) : (
            <>
              <div className="pb-3 border-b border-black/[0.06] dark:border-white/[0.08]">
                <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-white">{activeThread.subject}</h3>
                <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b] mt-0.5">
                  Caixa: <span className="font-mono">{activeThread.mailboxAddress}</span> · Contato:{" "}
                  <span className="font-mono">{activeThread.externalEmail}</span>
                </p>
              </div>

              <div className="flex-1 overflow-y-auto space-y-3 py-3">
                {loadingMessages ? (
                  <p className="text-xs text-[#6e6e73]">Carregando mensagens...</p>
                ) : (
                  messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`rounded-xl p-3 border text-xs ${
                        msg.direction === "OUTBOUND"
                          ? "bg-[#2997ff]/5 border-[#2997ff]/20"
                          : "bg-black/[0.03] dark:bg-white/[0.04] border-black/[0.06] dark:border-white/[0.08]"
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] text-[#6e6e73] dark:text-[#86868b] mb-2">
                        <span className="font-mono">
                          {msg.direction === "OUTBOUND" ? `Enviado de ${msg.fromEmail}` : `De ${msg.fromEmail}`}
                        </span>
                        <span>{new Date(msg.createdAtIso).toLocaleString()}</span>
                      </div>
                      {msg.htmlBody && msg.direction === "INBOUND" ? (
                        <iframe
                          sandbox=""
                          title={`Email ${msg.id}`}
                          srcDoc={msg.htmlBody}
                          className="w-full min-h-[140px] rounded-lg bg-white border border-black/10"
                        />
                      ) : (
                        <pre className="whitespace-pre-wrap font-sans text-xs text-[#1d1d1f] dark:text-[#e5e5ea]">
                          {msg.textBody}
                        </pre>
                      )}
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSendReply} className="pt-3 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2">
                <textarea
                  rows={3}
                  required
                  placeholder={`Responder como ${activeThread.mailboxAddress}...`}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  className="w-full rounded-xl p-2.5 text-xs bg-black/[0.04] dark:bg-white/[0.06] text-[#1d1d1f] dark:text-white border border-black/[0.08] dark:border-white/[0.1]"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={sending}
                    className="apple-button-primary h-8 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sending ? "Enviando..." : "Responder"}</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
