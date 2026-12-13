"use client";

import React, { useState } from "react";
import Link from "next/link";
import type { MailSuppressionDTO, MailThreadDTO } from "@/types/domain-mail.types";
import { Bot, Ban, Trash2, MessageSquareReply } from "lucide-react";

interface OutreachMailStatusViewProps {
  outreachThreads: MailThreadDTO[];
  suppressions: MailSuppressionDTO[];
  onOpenThread: (threadId: string) => void;
  onRefresh: () => void;
}

export function OutreachMailStatusView({
  outreachThreads,
  suppressions,
  onOpenThread,
  onRefresh,
}: OutreachMailStatusViewProps) {
  const [blockEmail, setBlockEmail] = useState("");
  const [adding, setAdding] = useState(false);

  async function handleAddSuppression(e: React.FormEvent) {
    e.preventDefault();
    if (!blockEmail.trim()) return;
    setAdding(true);
    try {
      await fetch("/api/admin/mail/suppressions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: blockEmail.trim(), reason: "OPTED_OUT" }),
      });
      setBlockEmail("");
      onRefresh();
    } finally {
      setAdding(false);
    }
  }

  async function handleRemoveSuppression(email: string) {
    await fetch(`/api/admin/mail/suppressions?email=${encodeURIComponent(email)}`, {
      method: "DELETE",
    });
    onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white/80 dark:bg-white/[0.03] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-white inline-flex items-center gap-2">
            <Bot className="w-4 h-4 text-[#2997ff] dark:text-[#00f3ff]" />
            <span>Integração com Agente de Prospecção (`outbound-sender.ts`)</span>
          </h3>
          <p className="text-xs text-[#6e6e73] dark:text-[#86868b] mt-1">
            O agente consulta supressões e respostas antes de cada disparo Brevo e registra as conversas aqui.
          </p>
        </div>
        <Link
          href="/admin/comercial"
          className="apple-button-secondary h-9 px-3.5 text-xs font-semibold inline-flex items-center justify-center shrink-0"
        >
          Abrir Aprovações Comerciais
        </Link>
      </div>

      {/* Outreach Threads */}
      <div className="rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] overflow-hidden">
        <div className="px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
          <span className="text-xs font-bold text-[#1d1d1f] dark:text-white">
            Disparos do Agente ({outreachThreads.length})
          </span>
        </div>
        <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
          {outreachThreads.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#6e6e73] dark:text-[#86868b]">
              Nenhum disparo sincronizado pelo agente ainda.
            </div>
          ) : (
            outreachThreads.map((t) => (
              <div key={t.id} className="p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[#1d1d1f] dark:text-white truncate">
                      {t.externalName || t.externalEmail}
                    </span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                        t.repliedAtIso
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "bg-black/[0.06] dark:bg-white/[0.08] text-[#6e6e73] dark:text-[#a1a1a6]"
                      }`}
                    >
                      {t.repliedAtIso ? "Respondido" : "Enviado"}
                    </span>
                  </div>
                  <p className="text-xs text-[#6e6e73] dark:text-[#86868b] truncate mt-0.5">
                    {t.subject}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenThread(t.id)}
                  className="apple-button-secondary h-8 px-3 text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <MessageSquareReply className="w-3.5 h-3.5" />
                  <span>Abrir</span>
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* LGPD Suppressions */}
      <div className="rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="text-xs font-bold text-[#1d1d1f] dark:text-white inline-flex items-center gap-1.5">
              <Ban className="w-3.5 h-3.5 text-red-500" />
              <span>Lista de Supressão LGPD e Bounces ({suppressions.length})</span>
            </h4>
            <p className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
              Endereços aqui bloqueiam automaticamente envios do painel e do agente `outbound-sender.ts`.
            </p>
          </div>

          <form onSubmit={handleAddSuppression} className="flex items-center gap-2">
            <input
              type="email"
              required
              placeholder="bloquear@dominio.com"
              value={blockEmail}
              onChange={(e) => setBlockEmail(e.target.value)}
              className="h-8 rounded-xl px-3 text-xs bg-black/[0.04] dark:bg-white/[0.06] text-[#1d1d1f] dark:text-white border border-black/[0.08] dark:border-white/[0.1]"
            />
            <button
              type="submit"
              disabled={adding}
              className="apple-button-secondary h-8 px-3 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Suprimir
            </button>
          </form>
        </div>

        <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
          {suppressions.map((s) => (
            <div key={s.id} className="py-2 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[#1d1d1f] dark:text-white">{s.email}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-500/10 text-red-600 dark:text-red-400 font-mono">
                  {s.reason}
                </span>
                <span className="text-[10px] text-[#6e6e73] dark:text-[#86868b]">({s.source})</span>
              </div>
              <button
                type="button"
                onClick={() => void handleRemoveSuppression(s.email)}
                className="text-[#6e6e73] hover:text-red-500 p-1 cursor-pointer"
                title="Remover supressão"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
