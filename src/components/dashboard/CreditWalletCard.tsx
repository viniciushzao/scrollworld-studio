"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useTranslation } from "@/lib/i18n/context";
import {
  Coins,
  CreditCard,
  PlusCircle,
  Loader2,
  ArrowUpRight,
  ArrowDownLeft,
  Receipt,
} from "lucide-react";

export interface CreditTransaction {
  id: string;
  amount: number;
  type?: string;
  description?: string;
  createdAt: string | Date;
}

interface CreditWalletCardProps {
  balanceUsd: number;
  role: string;
  transactions?: CreditTransaction[];
  isLoading?: boolean;
}

export function CreditWalletCard({
  balanceUsd,
  role,
  transactions = [],
  isLoading = false,
}: CreditWalletCardProps) {
  const { locale, dict } = useTranslation();
  const [openingPortal, setOpeningPortal] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);

  const handleOpenBillingPortal = async () => {
    setOpeningPortal(true);
    setPortalError(null);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const data = await res.json();
      if (res.ok && data.success && data.url) {
        window.location.href = data.url;
      } else {
        setPortalError(data.message || data.error || dict.wallet.portalUnavailable);
      }
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "";
      setPortalError(message || dict.wallet.portalConnectionError);
    } finally {
      setOpeningPortal(false);
    }
  };

  const getRoleBadgeStyle = (r: string) => {
    const norm = (r || "CREATOR").toUpperCase();
    if (norm === "ADMIN") {
      return "bg-[#00f3ff]/15 text-[#0077b6] dark:text-[#00f3ff] border-[#00f3ff]/35";
    }
    if (norm === "PRO") {
      return "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30";
    }
    return "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30";
  };

  return (
    <div className="rounded-2xl border border-black/[0.08] dark:border-white/10 bg-white dark:bg-[#121214] p-5 shadow-xs space-y-5">
      {/* Balance & Role Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-[#6e6e73] dark:text-[#86868b] uppercase tracking-wider">
            <Coins className="w-4 h-4 text-amber-500" />
            <span>{dict.wallet.title}</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold tracking-tight text-[#1d1d1f] dark:text-white">
              ${isLoading ? "..." : balanceUsd.toFixed(2)}
            </span>
            <span className="text-xs font-mono text-[#6e6e73] dark:text-[#86868b]">
              {dict.wallet.currencyCode}
            </span>
          </div>
        </div>

        <span
          className={`text-xs font-mono font-semibold uppercase px-3 py-1 rounded-full border ${getRoleBadgeStyle(
            role
          )}`}
        >
          {role || "CREATOR"}
        </span>
      </div>

      {/* Action Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Link
          href="/#pricing"
          className="apple-button-primary py-2 text-xs font-semibold flex items-center justify-center gap-2"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span>{dict.wallet.topUpButton}</span>
        </Link>

        <button
          onClick={handleOpenBillingPortal}
          disabled={openingPortal}
          className="apple-button-secondary py-2 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {openingPortal ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <CreditCard className="w-3.5 h-3.5 text-[#0071e3]" />
          )}
          <span>{dict.wallet.manageBillingButton}</span>
        </button>
      </div>

      {portalError && (
        <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs">
          {portalError}
        </div>
      )}

      {/* Recent Transactions List */}
      <div className="space-y-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#1d1d1f] dark:text-white flex items-center gap-1.5">
            <Receipt className="w-3.5 h-3.5 text-[#6e6e73] dark:text-[#86868b]" />
            {dict.wallet.recentHistoryTitle}
          </span>
          <span className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
            {dict.wallet.recentEntriesLabel}
          </span>
        </div>

        {transactions.length === 0 ? (
          <div className="text-center py-5 text-xs text-[#6e6e73] dark:text-[#86868b]">
            {dict.wallet.emptyTransactions}
          </div>
        ) : (
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {transactions.slice(0, 5).map((tx) => {
              const isPositive = tx.amount >= 0;
              const dateStr = new Date(tx.createdAt).toLocaleDateString(locale, {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              });

              return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between p-2 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] border border-black/[0.04] dark:border-white/[0.06] text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                        isPositive
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400"
                      }`}
                    >
                      {isPositive ? (
                        <ArrowDownLeft className="w-3.5 h-3.5" />
                      ) : (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium text-[#1d1d1f] dark:text-white truncate">
                        {tx.description ||
                          (isPositive
                            ? dict.wallet.defaultTopUpDesc
                            : dict.wallet.defaultRenderDesc)}
                      </p>
                      <p className="text-[10px] text-[#6e6e73] dark:text-[#86868b]">{dateStr}</p>
                    </div>
                  </div>

                  <span
                    className={`font-mono font-semibold shrink-0 ${
                      isPositive
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-[#1d1d1f] dark:text-white"
                    }`}
                  >
                    {isPositive ? "+" : ""}
                    ${Math.abs(tx.amount).toFixed(2)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
