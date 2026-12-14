"use client";

import React, { useState } from "react";
import type { DomainMailboxDTO } from "@/types/domain-mail.types";
import { X, Plus, Trash2 } from "lucide-react";

interface GmailMailboxModalProps {
  domain: string;
  mailboxes: DomainMailboxDTO[];
  onClose: () => void;
  onRefresh: () => Promise<void>;
}

export function GmailMailboxModal({
  domain,
  mailboxes,
  onClose,
  onRefresh,
}: GmailMailboxModalProps) {
  const [localPart, setLocalPart] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [canSend, setCanSend] = useState(true);
  const [canReceive, setCanReceive] = useState(true);
  const [isCatchAll, setIsCatchAll] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/mail/mailboxes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          localPart: localPart.trim(),
          displayName: displayName.trim(),
          canSend,
          canReceive,
          isCatchAll,
        }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        setError(json.error || "Falha ao criar caixa.");
      } else {
        setLocalPart("");
        setDisplayName("");
        setIsCatchAll(false);
        await onRefresh();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePatch(
    id: string,
    patch: { isActive?: boolean; isCatchAll?: boolean; canSend?: boolean; canReceive?: boolean }
  ) {
    setError(null);
    await fetch("/api/admin/mail/mailboxes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...patch }),
    });
    await onRefresh();
  }

  async function handleDelete(id: string) {
    setError(null);
    const res = await fetch(`/api/admin/mail/mailboxes?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const json = (await res.json()) as { error?: string };
      setError(json.error || "Não foi possível excluir a caixa.");
    } else {
      await onRefresh();
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[85vh] rounded-2xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#121319] shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-white">
              Gerenciar Caixas @{domain}
            </h3>
            <p className="text-xs text-[#6e6e73] dark:text-[#86868b]">
              Crie novos endereços e controle individualmente envio, recebimento e Catch-All.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-[#6e6e73] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          <form onSubmit={handleCreate} className="rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center rounded-xl bg-white dark:bg-[#0b0b0f] border border-black/10 dark:border-white/10 px-3">
                <input
                  type="text"
                  required
                  placeholder="ex: financeiro"
                  value={localPart}
                  onChange={(e) => setLocalPart(e.target.value)}
                  className="w-full h-9 bg-transparent text-xs text-[#1d1d1f] dark:text-white focus:outline-none"
                />
                <span className="text-xs font-mono text-[#6e6e73]">@{domain}</span>
              </div>
              <input
                type="text"
                required
                placeholder="Nome de exibição (ex: Financeiro OrbitFlow)"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="h-9 rounded-xl px-3 text-xs bg-white dark:bg-[#0b0b0f] text-[#1d1d1f] dark:text-white border border-black/10 dark:border-white/10"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#444746] dark:text-[#b4b6be]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={canSend} onChange={(e) => setCanSend(e.target.checked)} />
                  <span>Pode Enviar</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={canReceive} onChange={(e) => setCanReceive(e.target.checked)} />
                  <span>Pode Receber</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={isCatchAll} onChange={(e) => setIsCatchAll(e.target.checked)} />
                  <span>Catch-All</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="apple-button-primary h-9 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{submitting ? "Criando..." : "Criar Caixa"}</span>
              </button>
            </div>
          </form>

          {error && (
            <div className="rounded-xl px-3 py-2 text-xs bg-red-500/10 text-red-500">{error}</div>
          )}

          <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06] border border-black/[0.08] dark:border-white/[0.08] rounded-xl">
            {mailboxes.map((mbx) => (
              <div key={mbx.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-mono font-bold text-[#1d1d1f] dark:text-white">
                    {mbx.address}
                  </div>
                  <div className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
                    {mbx.displayName}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handlePatch(mbx.id, { canSend: !mbx.canSend })}
                    className={`h-7 px-2.5 rounded-lg font-semibold cursor-pointer ${
                      mbx.canSend ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-black/5 dark:bg-white/5 text-[#6e6e73]"
                    }`}
                  >
                    Enviar: {mbx.canSend ? "ON" : "OFF"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePatch(mbx.id, { canReceive: !mbx.canReceive })}
                    className={`h-7 px-2.5 rounded-lg font-semibold cursor-pointer ${
                      mbx.canReceive ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-black/5 dark:bg-white/5 text-[#6e6e73]"
                    }`}
                  >
                    Receber: {mbx.canReceive ? "ON" : "OFF"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePatch(mbx.id, { isCatchAll: !mbx.isCatchAll })}
                    className={`h-7 px-2.5 rounded-lg font-semibold cursor-pointer ${
                      mbx.isCatchAll ? "bg-[#2997ff]/20 text-[#0077b6] dark:text-[#00f3ff]" : "bg-black/5 dark:bg-white/5 text-[#6e6e73]"
                    }`}
                  >
                    Catch-All
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePatch(mbx.id, { isActive: !mbx.isActive })}
                    className={`h-7 px-2.5 rounded-lg font-semibold cursor-pointer ${
                      mbx.isActive ? "bg-black/5 dark:bg-white/10 text-[#1d1d1f] dark:text-white" : "bg-amber-500/15 text-amber-500"
                    }`}
                  >
                    {mbx.isActive ? "Ativa" : "Pausada"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(mbx.id)}
                    title="Excluir caixa"
                    className="p-1.5 rounded-lg text-[#6e6e73] hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
