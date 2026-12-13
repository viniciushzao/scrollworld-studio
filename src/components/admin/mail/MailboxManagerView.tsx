"use client";

import React, { useState } from "react";
import type { DomainMailboxDTO } from "@/types/domain-mail.types";
import { Plus, CheckCircle2, ShieldAlert } from "lucide-react";

interface MailboxManagerViewProps {
  domain: string;
  mailboxes: DomainMailboxDTO[];
  onRefresh: () => void;
}

export function MailboxManagerView({
  domain,
  mailboxes,
  onRefresh,
}: MailboxManagerViewProps) {
  const [localPart, setLocalPart] = useState("");
  const [displayName, setDisplayName] = useState("");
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
          isCatchAll,
        }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        setError(json.error || "Erro ao criar conta.");
      } else {
        setLocalPart("");
        setDisplayName("");
        setIsCatchAll(false);
        onRefresh();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePatch(id: string, patch: { isActive?: boolean; isCatchAll?: boolean }) {
    await fetch("/api/admin/mail/mailboxes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...patch }),
    });
    onRefresh();
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleCreate}
        className="rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white/80 dark:bg-white/[0.03] p-5 space-y-4"
      >
        <div>
          <h3 className="text-sm font-bold text-[#1d1d1f] dark:text-white">
            Criar Novo Email (@{domain})
          </h3>
          <p className="text-xs text-[#6e6e73] dark:text-[#86868b] mt-0.5">
            A nova conta passa a receber via Cloudflare Catch-All e enviar pela Brevo imediatamente.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="flex items-center rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] px-3">
            <input
              type="text"
              required
              placeholder="ex: vendas"
              value={localPart}
              onChange={(e) => setLocalPart(e.target.value)}
              className="w-full h-9 bg-transparent text-xs text-[#1d1d1f] dark:text-white focus:outline-none"
            />
            <span className="text-xs font-mono text-[#6e6e73] dark:text-[#86868b] shrink-0">
              @{domain}
            </span>
          </div>

          <input
            type="text"
            required
            placeholder="Nome de exibição (ex: Vendas OrbitFlow)"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="h-9 rounded-xl px-3 text-xs bg-black/[0.04] dark:bg-white/[0.06] text-[#1d1d1f] dark:text-white border border-black/[0.08] dark:border-white/[0.1]"
          />

          <div className="flex items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-[#6e6e73] dark:text-[#a1a1a6] cursor-pointer">
              <input
                type="checkbox"
                checked={isCatchAll}
                onChange={(e) => setIsCatchAll(e.target.checked)}
              />
              <span>Catch-All</span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="apple-button-primary h-9 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{submitting ? "Criando..." : "Criar Email"}</span>
            </button>
          </div>
        </div>

        {error && (
          <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
        )}
      </form>

      <div className="rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] divide-y divide-black/[0.06] dark:divide-white/[0.06]">
        {mailboxes.map((mbx) => (
          <div
            key={mbx.id}
            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-mono font-bold text-[#1d1d1f] dark:text-white">
                  {mbx.address}
                </span>
                {mbx.isCatchAll && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#2997ff]/15 text-[#0077b6] dark:text-[#00f3ff] font-semibold">
                    Catch-All
                  </span>
                )}
                {mbx.isActive ? (
                  <span className="inline-flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                    <CheckCircle2 className="w-3 h-3" /> Ativa
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400 font-semibold">
                    <ShieldAlert className="w-3 h-3" /> Pausada
                  </span>
                )}
              </div>
              <p className="text-xs text-[#6e6e73] dark:text-[#86868b] mt-0.5">
                Remetente: {mbx.displayName}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {!mbx.isCatchAll && (
                <button
                  type="button"
                  onClick={() => void handlePatch(mbx.id, { isCatchAll: true })}
                  className="apple-button-secondary h-8 px-3 text-xs cursor-pointer"
                >
                  Definir Catch-All
                </button>
              )}
              <button
                type="button"
                onClick={() => void handlePatch(mbx.id, { isActive: !mbx.isActive })}
                className="apple-button-secondary h-8 px-3 text-xs cursor-pointer"
              >
                {mbx.isActive ? "Desativar" : "Ativar"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
