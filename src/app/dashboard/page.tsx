"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useTranslation, interpolateTranslation } from "@/lib/i18n/context";
import { ProjectGrid, DashboardProjectItem } from "@/components/dashboard/ProjectGrid";
import { CreditWalletCard, CreditTransaction } from "@/components/dashboard/CreditWalletCard";
import {
  Shield,
  Smartphone,
  LayoutDashboard,
  RefreshCw,
} from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";

export default function DashboardPage() {
  const { dict } = useTranslation();
  const [projects, setProjects] = useState<DashboardProjectItem[]>([]);
  const [creditBalance, setCreditBalance] = useState<number>(0);
  const [transactions, setTransactions] = useState<CreditTransaction[]>([]);
  const [userRole, setUserRole] = useState<string>("CREATOR");
  const [userName, setUserName] = useState<string>("");
  const [isLoading, setIsLoading] = useState(true);

  const fetchDashboardData = useCallback(async () => {
    setIsLoading(true);
    try {
      // 1. Fetch user profile
      const authRes = await fetch("/api/auth/me", { cache: "no-store" });
      if (authRes.ok) {
        const authData = await authRes.json();
        if (authData.authenticated && authData.user) {
          setUserRole(authData.user.role || "CREATOR");
          setUserName(authData.user.name || "");
        }
      }

      // 2. Fetch credits & transactions
      const creditRes = await fetch("/api/credits", { cache: "no-store" });
      if (creditRes.ok) {
        const creditData = await creditRes.json();
        if (creditData.success && creditData.data) {
          setCreditBalance(creditData.data.balanceUsd ?? 0);
          if (Array.isArray(creditData.data.transactions)) {
            setTransactions(creditData.data.transactions);
          }
        }
      }

      // 3. Fetch user projects
      const projRes = await fetch("/api/projects", { cache: "no-store" });
      if (projRes.ok) {
        const projData = await projRes.json();
        if (projData.success && Array.isArray(projData.data)) {
          setProjects(projData.data);
        }
      }
    } catch (err) {
      console.warn("[DashboardPage] Error loading dashboard data:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const handleDeleteProject = async (id: string) => {
    // Optimistic UI update
    setProjects((prev) => prev.filter((p) => p.id !== id));
    try {
      const res = await fetch(`/api/projects/${id}`, { method: "DELETE" });
      if (!res.ok) {
        // Rollback on failure
        fetchDashboardData();
      }
    } catch {
      fetchDashboardData();
    }
  };

  const isAdmin = userRole === "ADMIN";
  const displayUserName = userName || dict.dashboard.defaultUserName;

  return (
    <div className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in duration-300">
      {/* Executive Welcome & Quick Actions Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-black/[0.06] dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-[#0077b6] dark:text-[#00f3ff] uppercase tracking-wider font-semibold">
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>{dict.dashboard.badge}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1d1d1f] dark:text-white mt-1">
            {interpolateTranslation(dict.dashboard.greeting, { name: displayUserName })}
          </h1>
          <p className="text-xs text-[#6e6e73] dark:text-[#86868b] mt-0.5">
            {dict.dashboard.subtitle}
          </p>
        </div>

        {/* Quick Action CTAs */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/studio?new=1"
            className="apple-button-primary h-9 px-4 text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-sm"
          >
            <OrbitFlowIcon size={15} />
            <span>{dict.dashboard.ctaNewWorld}</span>
          </Link>

          <Link
            href="/samsung-s26-ultra"
            className="apple-button-secondary h-9 px-3.5 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Smartphone className="w-3.5 h-3.5 text-[#0077b6] dark:text-[#00f3ff]" />
            <span>{dict.dashboard.ctaShowcase}</span>
          </Link>

          {isAdmin && (
            <Link
              href="/admin"
              className="h-9 px-3.5 rounded-xl text-xs font-medium text-[#0077b6] dark:text-[#00f3ff] bg-[#0071e3]/10 dark:bg-[#00f3ff]/10 border border-[#0071e3]/40 dark:border-[#00f3ff]/30 hover:bg-[#0071e3]/15 dark:hover:bg-[#00f3ff]/20 transition-all inline-flex items-center justify-center gap-1.5 whitespace-nowrap shadow-xs"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>{dict.dashboard.ctaAdminPanel}</span>
            </Link>
          )}

          <button
            onClick={fetchDashboardData}
            disabled={isLoading}
            className="h-9 w-9 rounded-xl border border-black/[0.08] dark:border-white/10 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white transition-colors inline-flex items-center justify-center cursor-pointer"
            title={dict.dashboard.refreshTitle}
            aria-label={dict.dashboard.refreshTitle}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Main Grid: Wallet on top/side & Projects */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        {/* Left Column: Projects Grid (2 cols on large screen) */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#1d1d1f] dark:text-white">
              {dict.dashboard.projectsTitle}
            </h2>
            <span className="text-xs font-mono text-[#6e6e73] dark:text-[#86868b]">
              {projects.length}{" "}
              {projects.length === 1
                ? dict.dashboard.projectSingular
                : dict.dashboard.projectPlural}
            </span>
          </div>

          <ProjectGrid
            projects={projects}
            onDeleteProject={handleDeleteProject}
            isLoading={isLoading}
          />
        </div>

        {/* Right Column: Credit Wallet Card & Information */}
        <div className="space-y-6">
          <CreditWalletCard
            balanceUsd={creditBalance}
            role={userRole}
            transactions={transactions}
            isLoading={isLoading}
          />

          {/* Quick Shortcuts Card */}
          <div className="rounded-2xl border border-black/[0.08] dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] p-4 text-xs space-y-2 text-[#6e6e73] dark:text-[#86868b]">
            <p className="font-semibold text-[#1d1d1f] dark:text-white">
              {dict.dashboard.tipTitle}
            </p>
            <p className="leading-relaxed">{dict.dashboard.tipBody}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
