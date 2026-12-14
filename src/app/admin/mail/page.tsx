"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import type {
  DomainMailboxDTO,
  MailSuppressionDTO,
  MailThreadDTO,
} from "@/types/domain-mail.types";
import { MailInboxView } from "@/components/admin/mail/MailInboxView";
import { MailboxManagerView } from "@/components/admin/mail/MailboxManagerView";
import { OutreachMailStatusView } from "@/components/admin/mail/OutreachMailStatusView";
import { useSessionUser } from "@/components/layout/UserNav";
import { ArrowLeft, Inbox, AtSign, Bot, RefreshCw, Mail, ExternalLink } from "lucide-react";

type MailTab = "inbox" | "mailboxes" | "outreach";

export default function AdminMailPage() {
  const sessionUser = useSessionUser();
  const isMailHubOwner =
    sessionUser?.role === "ADMIN" &&
    sessionUser?.email?.trim().toLowerCase() === "vihsp14@gmail.com";
  const [activeTab, setActiveTab] = useState<MailTab>("inbox");
  const [domain, setDomain] = useState("orbitflow.space");
  const [mailboxes, setMailboxes] = useState<DomainMailboxDTO[]>([]);
  const [threads, setThreads] = useState<MailThreadDTO[]>([]);
  const [suppressions, setSuppressions] = useState<MailSuppressionDTO[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadMailData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [mbxRes, thrRes, supRes] = await Promise.all([
        fetch("/api/admin/mail/mailboxes", { cache: "no-store" }),
        fetch("/api/admin/mail/messages", { cache: "no-store" }),
        fetch("/api/admin/mail/suppressions", { cache: "no-store" }),
      ]);

      if (mbxRes.ok) {
        const j = (await mbxRes.json()) as { domain?: string; data?: DomainMailboxDTO[] };
        if (j.domain) setDomain(j.domain);
        setMailboxes(j.data || []);
      }
      if (thrRes.ok) {
        const j = (await thrRes.json()) as { data?: { threads?: MailThreadDTO[] } };
        setThreads(j.data?.threads || []);
      }
      if (supRes.ok) {
        const j = (await supRes.json()) as { data?: MailSuppressionDTO[] };
        setSuppressions(j.data || []);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMailData();
  }, [loadMailData]);

  const outreachThreads = threads.filter((t) => t.source === "OUTBOUND_AGENT");

  return (
    <div className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-black/[0.06] dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-[#0077b6] dark:text-[#00f3ff] uppercase tracking-wider font-semibold">
            <Mail className="w-3.5 h-3.5" />
            <span>Admin Domain Mail · {domain}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1d1d1f] dark:text-white mt-1">
            Email Corporativo & Prospecção
          </h1>
          <p className="text-xs text-[#6e6e73] dark:text-[#86868b] mt-0.5">
            Recebimento Cloudflare Catch-All, envios Brevo API v3 e sincronização do agente outbound.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {isMailHubOwner && (
            <Link
              href="/admin/mail/hub"
              target="_blank"
              rel="noopener noreferrer"
              className="apple-button-primary h-9 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Abrir Mail Hub (Gmail)</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
          )}
          <Link
            href="/admin"
            className="apple-button-secondary h-9 px-3.5 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar ao Admin</span>
          </Link>
          <button
            type="button"
            onClick={() => void loadMailData()}
            disabled={isLoading}
            className="apple-button-primary h-9 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span>Atualizar</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 border-b border-black/[0.06] dark:border-white/[0.08] pb-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab("inbox")}
          className={`inline-flex items-center gap-2 h-9 px-4 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
            activeTab === "inbox"
              ? "bg-[#2997ff] text-white dark:bg-[#00f3ff] dark:text-black shadow-sm"
              : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
          }`}
        >
          <Inbox className="w-3.5 h-3.5" />
          <span>Inbox ({threads.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("mailboxes")}
          className={`inline-flex items-center gap-2 h-9 px-4 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
            activeTab === "mailboxes"
              ? "bg-[#2997ff] text-white dark:bg-[#00f3ff] dark:text-black shadow-sm"
              : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
          }`}
        >
          <AtSign className="w-3.5 h-3.5" />
          <span>Contas de Email ({mailboxes.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("outreach")}
          className={`inline-flex items-center gap-2 h-9 px-4 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
            activeTab === "outreach"
              ? "bg-[#2997ff] text-white dark:bg-[#00f3ff] dark:text-black shadow-sm"
              : "text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
          }`}
        >
          <Bot className="w-3.5 h-3.5" />
          <span>Prospecção & Supressão ({outreachThreads.length})</span>
        </button>
      </div>

      {activeTab === "inbox" ? (
        <MailInboxView
          mailboxes={mailboxes}
          threads={threads}
          selectedThreadId={selectedThreadId}
          onSelectThread={setSelectedThreadId}
          onRefresh={() => void loadMailData()}
        />
      ) : activeTab === "mailboxes" ? (
        <MailboxManagerView
          domain={domain}
          mailboxes={mailboxes}
          onRefresh={() => void loadMailData()}
        />
      ) : (
        <OutreachMailStatusView
          outreachThreads={outreachThreads}
          suppressions={suppressions}
          onOpenThread={(id) => {
            setSelectedThreadId(id);
            setActiveTab("inbox");
          }}
          onRefresh={() => void loadMailData()}
        />
      )}
    </div>
  );
}
