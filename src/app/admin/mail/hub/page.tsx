"use client";

import React, { useState, useEffect, useCallback } from "react";
import type {
  BulkThreadAction,
  DomainMailboxDTO,
  MailboxCountsDTO,
  MailDraftDTO,
  MailHubView,
  MailLabelDTO,
  MailMessageDTO,
  MailThreadDTO,
} from "@/types/domain-mail.types";
import { GmailTopBar } from "@/components/admin/mail/hub/GmailTopBar";
import { GmailSidebar } from "@/components/admin/mail/hub/GmailSidebar";
import { GmailThreadList } from "@/components/admin/mail/hub/GmailThreadList";
import { GmailConversationView } from "@/components/admin/mail/hub/GmailConversationView";
import { GmailComposeWindow } from "@/components/admin/mail/hub/GmailComposeWindow";
import { GmailMailboxModal } from "@/components/admin/mail/hub/GmailMailboxModal";

export default function AdminMailHubPage() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [domain, setDomain] = useState("orbitflow.space");
  const [mailboxes, setMailboxes] = useState<DomainMailboxDTO[]>([]);
  const [counts, setCounts] = useState<MailboxCountsDTO[]>([]);
  const [labels, setLabels] = useState<MailLabelDTO[]>([]);
  const [threads, setThreads] = useState<MailThreadDTO[]>([]);
  const [drafts, setDrafts] = useState<MailDraftDTO[]>([]);

  const [selectedMailboxId, setSelectedMailboxId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<MailHubView>("INBOX");
  const [selectedLabelId, setSelectedLabelId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyUnread, setOnlyUnread] = useState(false);

  const [selectedThreadIds, setSelectedThreadIds] = useState<string[]>([]);
  const [openThreadId, setOpenThreadId] = useState<string | null>(null);
  const [threadMessages, setThreadMessages] = useState<MailMessageDTO[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const [composeState, setComposeState] = useState<{
    open: boolean;
    draft: MailDraftDTO | null;
    to?: string;
    subject?: string;
    body?: string;
  }>({ open: false, draft: null });
  const [mailboxModalOpen, setMailboxModalOpen] = useState(false);

  const refreshAll = useCallback(async (silent: boolean = false) => {
    if (!silent) setIsLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("view", activeView);
      if (selectedMailboxId) params.set("mailboxId", selectedMailboxId);
      if (selectedLabelId) params.set("labelId", selectedLabelId);
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      if (onlyUnread) params.set("onlyUnread", "true");

      const draftsUrl = selectedMailboxId
        ? `/api/admin/mail/drafts?mailboxId=${encodeURIComponent(selectedMailboxId)}`
        : "/api/admin/mail/drafts";

      const [mbxRes, lblRes, thrRes, drfRes] = await Promise.all([
        fetch("/api/admin/mail/mailboxes", { cache: "no-store" }),
        fetch("/api/admin/mail/labels", { cache: "no-store" }),
        fetch(`/api/admin/mail/messages?${params.toString()}`, { cache: "no-store" }),
        fetch(draftsUrl, { cache: "no-store" }),
      ]);

      if (mbxRes.ok) {
        const j = (await mbxRes.json()) as {
          domain?: string;
          data?: DomainMailboxDTO[];
          counts?: MailboxCountsDTO[];
        };
        if (j.domain) setDomain(j.domain);
        setMailboxes(j.data || []);
        setCounts(j.counts || []);
      }
      if (lblRes.ok) {
        const j = (await lblRes.json()) as { data?: MailLabelDTO[] };
        setLabels(j.data || []);
      }
      if (thrRes.ok) {
        const j = (await thrRes.json()) as { data?: { threads?: MailThreadDTO[] } };
        setThreads(j.data?.threads || []);
      }
      if (drfRes.ok) {
        const j = (await drfRes.json()) as { data?: MailDraftDTO[] };
        setDrafts(j.data || []);
      }
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [activeView, selectedMailboxId, selectedLabelId, searchQuery, onlyUnread]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void refreshAll(false);
    }, 150);
    return () => clearTimeout(timer);
  }, [refreshAll]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && !document.hidden) {
        void refreshAll(true);
      }
    }, 20_000);
    return () => clearInterval(interval);
  }, [refreshAll]);

  const loadMessagesForThread = useCallback(async (threadId: string) => {
    setLoadingMessages(true);
    try {
      const res = await fetch(`/api/admin/mail/messages?threadId=${encodeURIComponent(threadId)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const j = (await res.json()) as { data?: { messages?: MailMessageDTO[] } };
        setThreadMessages(j.data?.messages || []);
      }
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  function handleOpenThread(threadId: string) {
    setOpenThreadId(threadId);
    setThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, unreadCount: 0 } : t)));
    void loadMessagesForThread(threadId).then(() => refreshAll(true));
  }

  async function handleUpdateThread(
    threadId: string,
    patch: { folder?: "INBOX" | "ARCHIVED" | "SPAM" | "TRASH"; isStarred?: boolean; unreadCount?: number; labelIds?: string[] }
  ) {
    if (patch.folder && patch.folder !== activeView && activeView !== "ALL") {
      if (openThreadId === threadId) setOpenThreadId(null);
    }
    await fetch(`/api/admin/mail/threads/${encodeURIComponent(threadId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    await refreshAll(true);
  }

  async function handleBulkAction(action: BulkThreadAction) {
    if (selectedThreadIds.length === 0) return;
    await fetch("/api/admin/mail/threads/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, threadIds: selectedThreadIds }),
    });
    setSelectedThreadIds([]);
    await refreshAll(true);
  }

  const activeThread = threads.find((t) => t.id === openThreadId) || null;
  const activeMailboxAddress =
    mailboxes.find((m) => m.id === selectedMailboxId && m.canSend)?.address ||
    mailboxes.find((m) => m.isActive && m.canSend)?.address;

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-white dark:bg-[#0b0b0f]">
      <GmailTopBar
        domain={domain}
        mailboxes={mailboxes}
        selectedMailboxId={selectedMailboxId}
        searchQuery={searchQuery}
        onlyUnread={onlyUnread}
        isLoading={isLoading}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onChangeMailbox={(id) => {
          setSelectedMailboxId(id);
          setOpenThreadId(null);
          setSelectedThreadIds([]);
        }}
        onSearchChange={setSearchQuery}
        onToggleOnlyUnread={() => setOnlyUnread((v) => !v)}
        onRefresh={() => void refreshAll(false)}
        onOpenMailboxModal={() => setMailboxModalOpen(true)}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {sidebarOpen && (
          <GmailSidebar
            mailboxes={mailboxes}
            counts={counts}
            labels={labels}
            selectedMailboxId={selectedMailboxId}
            activeView={activeView}
            selectedLabelId={selectedLabelId}
            onCompose={() => setComposeState({ open: true, draft: null })}
            onSelectView={(v) => {
              setActiveView(v);
              setOpenThreadId(null);
              setSelectedThreadIds([]);
            }}
            onSelectMailbox={(id) => {
              setSelectedMailboxId(id);
              setOpenThreadId(null);
              setSelectedThreadIds([]);
            }}
            onSelectLabel={(id) => {
              setSelectedLabelId(id);
              setOpenThreadId(null);
            }}
            onOpenMailboxModal={() => setMailboxModalOpen(true)}
            onCreateLabel={async (name, color) => {
              await fetch("/api/admin/mail/labels", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name, color }),
              });
              await refreshAll(true);
            }}
            onDeleteLabel={async (id) => {
              await fetch(`/api/admin/mail/labels?id=${encodeURIComponent(id)}`, { method: "DELETE" });
              if (selectedLabelId === id) setSelectedLabelId(null);
              await refreshAll(true);
            }}
          />
        )}

        <div className="flex-1 flex min-w-0 min-h-0">
          {activeThread ? (
            <GmailConversationView
              thread={activeThread}
              messages={threadMessages}
              labels={labels}
              loading={loadingMessages}
              onBack={() => setOpenThreadId(null)}
              onUpdateThread={(patch) => handleUpdateThread(activeThread.id, patch)}
              onDeleteForever={async () => {
                await fetch(`/api/admin/mail/threads/${encodeURIComponent(activeThread.id)}`, {
                  method: "DELETE",
                });
                setOpenThreadId(null);
                setSelectedThreadIds([]);
                await refreshAll(true);
              }}
              onSendReply={async (textBody) => {
                const res = await fetch("/api/admin/mail/messages", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    fromAddress: activeThread.mailboxAddress,
                    toEmail: activeThread.externalEmail,
                    toName: activeThread.externalName || undefined,
                    subject: activeThread.subject.startsWith("Re:")
                      ? activeThread.subject
                      : `Re: ${activeThread.subject}`,
                    textBody,
                    threadId: activeThread.id,
                  }),
                });
                if (!res.ok) return false;
                await loadMessagesForThread(activeThread.id);
                setSelectedThreadIds([]);
                await refreshAll(true);
                return true;
              }}
              onForward={(msg) => {
                setComposeState({
                  open: true,
                  draft: null,
                  subject: `Fwd: ${activeThread.subject}`,
                  body: `\n\n---------- Mensagem encaminhada ----------\nDe: ${msg.fromEmail}\nAssunto: ${msg.subject}\n\n${msg.textBody}`,
                });
              }}
            />
          ) : (
            <GmailThreadList
              view={activeView}
              threads={threads}
              drafts={drafts}
              selectedThreadIds={selectedThreadIds}
              activeThreadId={openThreadId}
              showMailboxBadge={selectedMailboxId === null}
              onToggleSelect={(id) =>
                setSelectedThreadIds((prev) =>
                  prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
                )
              }
              onToggleSelectAll={() =>
                setSelectedThreadIds((prev) =>
                  prev.length === threads.length ? [] : threads.map((t) => t.id)
                )
              }
              onOpenThread={handleOpenThread}
              onOpenDraft={(draft) => setComposeState({ open: true, draft })}
              onDeleteDraft={async (id) => {
                await fetch(`/api/admin/mail/drafts?id=${encodeURIComponent(id)}`, { method: "DELETE" });
                setSelectedThreadIds([]);
                await refreshAll(true);
              }}
              onBulkAction={handleBulkAction}
              onEmptyTrash={async () => {
                await fetch("/api/admin/mail/threads/bulk", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    action: "EMPTY_TRASH",
                    ...(selectedMailboxId ? { mailboxId: selectedMailboxId } : {}),
                  }),
                });
                setSelectedThreadIds([]);
                await refreshAll(true);
              }}
              onToggleStar={(t) => handleUpdateThread(t.id, { isStarred: !t.isStarred })}
              onQuickFolder={(id, folder) => handleUpdateThread(id, { folder })}
              onQuickRead={(t) =>
                handleUpdateThread(t.id, { unreadCount: t.unreadCount > 0 ? 0 : 1 })
              }
            />
          )}
        </div>
      </div>

      {composeState.open && (
        <GmailComposeWindow
          mailboxes={mailboxes}
          initialDraft={composeState.draft}
          initialFromAddress={activeMailboxAddress}
          initialTo={composeState.to}
          initialSubject={composeState.subject}
          initialBody={composeState.body}
          onClose={() => setComposeState({ open: false, draft: null })}
          onSent={() => {
            setComposeState({ open: false, draft: null });
            void refreshAll(true);
          }}
          onDraftChanged={() => void refreshAll(true)}
        />
      )}

      {mailboxModalOpen && (
        <GmailMailboxModal
          domain={domain}
          mailboxes={mailboxes}
          onClose={() => setMailboxModalOpen(false)}
          onRefresh={() => refreshAll(true)}
        />
      )}
    </div>
  );
}
