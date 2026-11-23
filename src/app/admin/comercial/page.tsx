"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useTranslation, interpolateTranslation } from "@/lib/i18n/context";
import {
  CommercialDashboardView,
  CommercialDashboardData,
} from "@/components/admin/commercial/CommercialDashboardView";

export default function AdminCommercialPage() {
  const { dict } = useTranslation();
  const pageDictRef = useRef(dict.adminCommercial.page);
  pageDictRef.current = dict.adminCommercial.page;

  const [data, setData] = useState<CommercialDashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const fetchCommercialData = useCallback(async (isBackground: boolean = false) => {
    if (!isBackground) {
      setIsLoading(true);
      setFetchError(null);
    }

    try {
      const response = await fetch("/api/admin/commercial", {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(
          interpolateTranslation(pageDictRef.current.fetchErrorPrefix, {
            status: response.status,
          })
        );
      }

      const json = await response.json();
      if (json.success && json.data) {
        setData({
          metrics: json.data.metrics || null,
          heartbeat: json.data.heartbeat || null,
          pendingApprovals: json.data.pendingApprovals || [],
          logs: json.data.logs || [],
        });
      } else {
        throw new Error(json.message || pageDictRef.current.apiError);
      }
    } catch (err: unknown) {
      if (!isBackground) {
        const message = err instanceof Error ? err.message : "";
        setFetchError(message || pageDictRef.current.connectionError);
      }
    } finally {
      if (!isBackground) {
        setIsLoading(false);
      }
    }
  }, []);

  const handleDecideApproval = useCallback(
    async (approvalId: string, status: "APPROVED" | "REJECTED") => {
      const response = await fetch("/api/admin/approvals", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: approvalId,
          status,
        }),
      });

      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || pageDictRef.current.decisionError);
      }

      setData((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          pendingApprovals: prev.pendingApprovals.filter((a) => a.id !== approvalId),
        };
      });

      // Background re-sync to update telemetry and logs
      fetchCommercialData(true).catch(() => {});
    },
    [fetchCommercialData]
  );

  useEffect(() => {
    fetchCommercialData(false);
    const interval = setInterval(() => {
      fetchCommercialData(true);
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchCommercialData]);

  return (
    <div className="min-h-screen bg-[#fbfbfd] dark:bg-black text-[#1d1d1f] dark:text-[#f5f5f7] flex flex-col">
      {fetchError && (
        <div className="w-full max-w-7xl mx-auto px-4 mt-4">
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs">
            {fetchError}
          </div>
        </div>
      )}

      <CommercialDashboardView
        initialData={data}
        isLoading={isLoading}
        onRefresh={() => fetchCommercialData(false)}
        onDecideApproval={handleDecideApproval}
      />
    </div>
  );
}
