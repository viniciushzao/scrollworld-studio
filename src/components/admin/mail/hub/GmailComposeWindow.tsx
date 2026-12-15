"use client";

import React, { useState, useEffect, useRef } from "react";
import type { DomainMailboxDTO, MailDraftDTO } from "@/types/domain-mail.types";
import { X, Minus, Maximize2, Minimize2, Send, Trash2 } from "lucide-react";

interface GmailComposeWindowProps {
  mailboxes: DomainMailboxDTO[];
  initialDraft: MailDraftDTO | null;
  initialFromAddress?: string;
  initialTo?: string;
  initialSubject?: string;
  initialBody?: string;
  onClose: () => void;
  onSent: (threadId?: string) => void;
  onDraftChanged: () => void;
}

function parseEmailList(raw: string): string[] {
  return raw
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function GmailComposeWindow({
  mailboxes,
  initialDraft,
  initialFromAddress,
  initialTo = "",
  initialSubject = "",
  initialBody = "",
  onClose,
  onSent,
  onDraftChanged,
}: GmailComposeWindowProps) {
  const sendableMailboxes = mailboxes.filter((m) => m.isActive && m.canSend);

  const [minimized, setMinimized] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [draftId, setDraftId] = useState<string | undefined>(initialDraft?.id);
  const [fromAddress, setFromAddress] = useState(
    initialDraft?.mailboxAddress ||
      initialFromAddress ||
      sendableMailboxes[0]?.address ||
      "commercial@orbitflow.space"
  );
  const [toEmail, setToEmail] = useState(initialDraft?.toEmail || initialTo);
  const [showCcBcc, setShowCcBcc] = useState(
    Boolean((initialDraft?.ccEmails.length || 0) > 0 || (initialDraft?.bccEmails.length || 0) > 0)
  );
  const [ccRaw, setCcRaw] = useState((initialDraft?.ccEmails || []).join(", "));
  const [bccRaw, setBccRaw] = useState((initialDraft?.bccEmails || []).join(", "));
  const [subject, setSubject] = useState(initialDraft?.subject || initialSubject);
  const [textBody, setTextBody] = useState(initialDraft?.textBody || initialBody);
  const [includeSignature, setIncludeSignature] = useState(
    initialDraft ? initialDraft.includeSignature : true
  );
  const [draftStatus, setDraftStatus] = useState<string>("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sendingRef = useRef(false);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (sendingRef.current) return;
    if (!toEmail && !subject && !textBody) return;

    timerRef.current = setTimeout(async () => {
      if (sendingRef.current) return;
      const mbx = mailboxes.find((m) => m.address === fromAddress) || sendableMailboxes[0];
      if (!mbx) return;

      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setDraftStatus("Salvando rascunho...");
      try {
        const res = await fetch("/api/admin/mail/drafts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ctrl.signal,
          body: JSON.stringify({
            ...(draftId ? { id: draftId } : {}),
            mailboxId: mbx.id,
            toEmail,
            ccEmails: parseEmailList(ccRaw),
            bccEmails: parseEmailList(bccRaw),
            subject,
            textBody,
            includeSignature,
          }),
        });
        if (res.ok) {
          const json = (await res.json()) as { data?: MailDraftDTO };
          if (json.data?.id) setDraftId(json.data.id);
          setDraftStatus("Rascunho salvo");
          onDraftChanged();
        }
      } catch {
        // aborted on send or unmount
      }
    }, 1500);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [toEmail, ccRaw, bccRaw, subject, textBody, includeSignature, fromAddress]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    sendingRef.current = true;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    abortRef.current?.abort();
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/mail/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromAddress,
          toEmail: toEmail.trim(),
          cc: parseEmailList(ccRaw),
          bcc: parseEmailList(bccRaw),
          subject: subject.trim(),
          textBody: textBody.trim(),
          includeSignature,
          ...(draftId ? { draftId } : {}),
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        data?: { threadId?: string };
      };
      if (!res.ok || !json.success) {
        setError(json.error || "Falha ao enviar email.");
      } else {
        onSent(json.data?.threadId);
      }
    } catch {
      setError("Falha ao enviar email.");
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  async function handleDiscard() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    abortRef.current?.abort();
    if (draftId) {
      await fetch(`/api/admin/mail/drafts?id=${encodeURIComponent(draftId)}`, { method: "DELETE" });
      onDraftChanged();
    }
    onClose();
  }

  const sizeClass = minimized
    ? "w-72 h-11"
    : expanded
      ? "w-[92vw] max-w-3xl h-[82vh]"
      : "w-[95vw] sm:w-[540px] h-[560px]";

  return (
    <div
      className={`fixed bottom-0 right-4 sm:right-8 z-50 rounded-t-2xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#161820] shadow-2xl flex flex-col overflow-hidden transition-all ${sizeClass}`}
    >
      {/* Gmail Compose Header */}
      <div
        onClick={() => minimized && setMinimized(false)}
        className="h-11 px-4 bg-[#f2f6fc] dark:bg-[#1f222c] border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between cursor-pointer shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold text-[#1d1d1f] dark:text-white truncate">
            {subject || "Nova mensagem"}
          </span>
          {draftStatus && !minimized && (
            <span className="text-[10px] text-[#6e6e73] dark:text-[#86868b] shrink-0">
              · {draftStatus}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setMinimized((v) => !v)}
            className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 text-[#444746] dark:text-[#d1d1d6] cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setMinimized(false);
              setExpanded((v) => !v);
            }}
            className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 text-[#444746] dark:text-[#d1d1d6] cursor-pointer"
          >
            {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 text-[#444746] dark:text-[#d1d1d6] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!minimized && (
        <form onSubmit={handleSend} className="flex-1 flex flex-col min-h-0">
          <div className="px-4 py-2 border-b border-black/[0.06] dark:border-white/[0.06] flex items-center gap-2 text-xs">
            <span className="text-[#6e6e73] w-10 shrink-0">De:</span>
            <select
              value={fromAddress}
              onChange={(e) => setFromAddress(e.target.value)}
              className="flex-1 bg-transparent font-mono text-[#1d1d1f] dark:text-white focus:outline-none"
            >
              {sendableMailboxes.map((mbx) => (
                <option key={mbx.id} value={mbx.address} className="dark:bg-[#161820]">
                  {mbx.displayName} &lt;{mbx.address}&gt;
                </option>
              ))}
            </select>
          </div>

          <div className="px-4 py-2 border-b border-black/[0.06] dark:border-white/[0.06] flex items-center gap-2 text-xs">
            <span className="text-[#6e6e73] w-10 shrink-0">Para:</span>
            <input
              type="email"
              required
              value={toEmail}
              onChange={(e) => setToEmail(e.target.value)}
              placeholder="destinatario@empresa.com"
              className="flex-1 bg-transparent text-[#1d1d1f] dark:text-white focus:outline-none"
            />
            {!showCcBcc && (
              <button
                type="button"
                onClick={() => setShowCcBcc(true)}
                className="text-[11px] text-[#6e6e73] hover:text-[#2997ff] cursor-pointer"
              >
                Cc/Cco
              </button>
            )}
          </div>

          {showCcBcc && (
            <>
              <div className="px-4 py-1.5 border-b border-black/[0.06] dark:border-white/[0.06] flex items-center gap-2 text-xs">
                <span className="text-[#6e6e73] w-10 shrink-0">Cc:</span>
                <input
                  type="text"
                  value={ccRaw}
                  onChange={(e) => setCcRaw(e.target.value)}
                  placeholder="copia1@empresa.com, copia2@empresa.com"
                  className="flex-1 bg-transparent text-[#1d1d1f] dark:text-white focus:outline-none"
                />
              </div>
              <div className="px-4 py-1.5 border-b border-black/[0.06] dark:border-white/[0.06] flex items-center gap-2 text-xs">
                <span className="text-[#6e6e73] w-10 shrink-0">Cco:</span>
                <input
                  type="text"
                  value={bccRaw}
                  onChange={(e) => setBccRaw(e.target.value)}
                  placeholder="copiaoculta@empresa.com"
                  className="flex-1 bg-transparent text-[#1d1d1f] dark:text-white focus:outline-none"
                />
              </div>
            </>
          )}

          <div className="px-4 py-2 border-b border-black/[0.06] dark:border-white/[0.06] text-xs">
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Assunto"
              className="w-full bg-transparent font-medium text-[#1d1d1f] dark:text-white focus:outline-none"
            />
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            <textarea
              required
              rows={expanded ? 12 : 6}
              value={textBody}
              onChange={(e) => setTextBody(e.target.value)}
              placeholder="Escreva sua mensagem..."
              className="w-full bg-transparent text-xs sm:text-sm text-[#1d1d1f] dark:text-white focus:outline-none resize-none"
            />

            {includeSignature && (
              <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                <img
                  src={`/api/mail/signature?email=${encodeURIComponent(fromAddress)}`}
                  alt="Equipe Orbit Flow Studios"
                  width={340}
                  height={85}
                  className="rounded-lg border border-black/10 dark:border-white/10"
                />
              </div>
            )}
          </div>

          {error && (
            <div className="px-4 py-1.5 text-[11px] bg-red-500/10 text-red-500">{error}</div>
          )}

          <div className="px-4 py-2.5 border-t border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={sending || sendableMailboxes.length === 0}
                className="h-9 px-5 rounded-full bg-[#0b57d0] hover:bg-[#0842a0] dark:bg-[#00f3ff] dark:text-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sending ? "Enviando..." : "Enviar"}</span>
              </button>

              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#6e6e73] dark:text-[#a1a1a6] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSignature}
                  onChange={(e) => setIncludeSignature(e.target.checked)}
                />
                <span>Assinatura PNG</span>
              </label>
            </div>

            <button
              type="button"
              onClick={() => void handleDiscard()}
              title="Descartar rascunho"
              className="p-2 rounded-full hover:bg-red-500/10 text-[#6e6e73] hover:text-red-500 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
