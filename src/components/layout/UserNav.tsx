"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  LogIn, LogOut, Shield, UserPlus, ChevronDown, Loader2, CreditCard, LayoutDashboard,
} from "lucide-react";
import { useTranslation } from "@/lib/i18n/context";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";

export const AUTH_CHANGE_EVENT = "orbitflow:auth-change";
export const LEGACY_AUTH_CHANGE_EVENT = "scrollworld:auth-change";

export function dispatchAuthChangeEvent(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
  window.dispatchEvent(new Event(LEGACY_AUTH_CHANGE_EVENT));
}

export interface SessionUser {
  id: string;
  name?: string;
  email?: string;
  role: "GUEST" | "CREATOR" | "PRO" | "ADMIN";
  image?: string | null;
}

interface UserMemoryCache {
  user: SessionUser | null;
  timestamp: number;
}

let cachedUserMemory: UserMemoryCache | null = null;
let inflightSessionPromise: Promise<SessionUser | null> | null = null;
const CACHE_TTL_MS = 30 * 1000;

export function invalidateUserCache() {
  cachedUserMemory = null;
  inflightSessionPromise = null;
}

export function getCachedUser(): SessionUser | null {
  if (typeof window !== "undefined" && window.location.search.includes("payment=success")) {
    cachedUserMemory = null;
    return null;
  }
  if (cachedUserMemory && Date.now() - cachedUserMemory.timestamp < CACHE_TTL_MS) {
    return cachedUserMemory.user;
  }
  return null;
}

function getUserInitials(name?: string): string {
  if (!name) return "U";
  return name.trim().split(/\s+/).filter(Boolean).map((n) => n[0]).slice(0, 2).join("").toUpperCase() || "U";
}

async function resolveSessionUser(): Promise<SessionUser | null> {
  if (typeof window !== "undefined" && window.location.search.includes("payment=success")) {
    cachedUserMemory = null;
    inflightSessionPromise = null;
  }
  if (cachedUserMemory && Date.now() - cachedUserMemory.timestamp < CACHE_TTL_MS) {
    return cachedUserMemory.user;
  }
  if (inflightSessionPromise) return inflightSessionPromise;
  inflightSessionPromise = (async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const u = data.authenticated && data.user ? data.user : null;
        cachedUserMemory = { user: u, timestamp: Date.now() };
        return u;
      }
    } catch {}
    cachedUserMemory = { user: null, timestamp: Date.now() };
    return null;
  })().finally(() => {
    inflightSessionPromise = null;
  });
  return inflightSessionPromise;
}

export function useSessionUser() {
  const [user, setUser] = useState<SessionUser | null>(getCachedUser);

  useEffect(() => {
    let lastHandled = 0;
    const check = async () => setUser(await resolveSessionUser());
    const onAuthChange = () => {
      const now = Date.now();
      if (now - lastHandled < 50) return;
      lastHandled = now;
      void check();
    };
    void check();
    window.addEventListener(AUTH_CHANGE_EVENT, onAuthChange);
    window.addEventListener(LEGACY_AUTH_CHANGE_EVENT, onAuthChange);
    return () => {
      window.removeEventListener(AUTH_CHANGE_EVENT, onAuthChange);
      window.removeEventListener(LEGACY_AUTH_CHANGE_EVENT, onAuthChange);
    };
  }, []);

  return user;
}

const ITEM_CLASS =
  "flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer outline-none";

export function UserNav() {
  const { dict } = useTranslation();
  const router = useRouter();
  const initialCached = getCachedUser();
  const [user, setUser] = useState<SessionUser | null>(initialCached);
  const [loading, setLoading] = useState<boolean>(initialCached === null && cachedUserMemory === null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [openingPortal, setOpeningPortal] = useState(false);

  const fetchSession = useCallback(async () => {
    const u = await resolveSessionUser();
    setUser(u);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchSession();
    let lastHandled = 0;
    const handleAuthChange = () => {
      const now = Date.now();
      if (now - lastHandled < 50) return;
      lastHandled = now;
      cachedUserMemory = null;
      fetchSession();
    };
    window.addEventListener(AUTH_CHANGE_EVENT, handleAuthChange);
    window.addEventListener(LEGACY_AUTH_CHANGE_EVENT, handleAuthChange);
    return () => {
      window.removeEventListener(AUTH_CHANGE_EVENT, handleAuthChange);
      window.removeEventListener(LEGACY_AUTH_CHANGE_EVENT, handleAuthChange);
    };
  }, [fetchSession]);

  const handleOpenPortal = async () => {
    setOpeningPortal(true);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const data = await res.json();
      if (data.success && data.url) {
        window.location.href = data.url;
      } else {
        router.push("/#pricing");
      }
    } catch {
      router.push("/#pricing");
    } finally {
      setOpeningPortal(false);
    }
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      cachedUserMemory = null;
      setUser(null);
      if (typeof window !== "undefined") {
        dispatchAuthChangeEvent();
        window.location.href = "/";
      }
    } catch {
      cachedUserMemory = null;
      if (typeof window !== "undefined") window.location.href = "/";
    } finally {
      setIsLoggingOut(false);
    }
  };

  if (loading) {
    return (
      <div
        aria-hidden="true"
        className="h-8 w-[76px] rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.03] dark:bg-white/[0.04] animate-pulse shrink-0"
      />
    );
  }

  if (!user) {
    return (
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <Link
          href="/login"
          className="h-8 px-2.5 sm:px-3 rounded-full text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] active:scale-95 transition-all inline-flex items-center justify-center gap-1.5 shadow-sm hover:shadow shrink-0 whitespace-nowrap"
        >
          <LogIn className="h-3.5 w-3.5 opacity-70 shrink-0" />
          <span>{dict.nav.signIn}</span>
        </Link>
        <Link
          href="/register"
          className="hidden lg:inline-flex h-8 px-3 rounded-full text-xs font-medium text-[#0077b6] dark:text-[#00f3ff] hover:bg-[#00f3ff]/10 border border-[#0071e3]/30 dark:border-[#00f3ff]/35 active:scale-95 transition-all items-center justify-center gap-1.5 shadow-sm shrink-0 whitespace-nowrap"
        >
          <UserPlus className="h-3.5 w-3.5 opacity-80 shrink-0" />
          <span>{dict.nav.signUp}</span>
        </Link>
      </div>
    );
  }

  const initials = getUserInitials(user.name);
  const isAdmin = user.role === "ADMIN";
  const badgeClass = isAdmin
    ? "bg-[#00f3ff]/15 text-[#0077b6] dark:text-[#00f3ff] border border-[#00f3ff]/35"
    : "bg-[#2997ff]/15 text-[#0071e3] dark:text-[#2997ff] border border-[#2997ff]/30";

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="flex h-8 items-center gap-2 pl-1 pr-2.5 rounded-full bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-all cursor-pointer shrink-0 focus:outline-none focus:ring-2 focus:ring-[#2997ff]/50"
          aria-label={dict.nav.userMenu}
        >
          <div className="h-6 w-6 rounded-full bg-gradient-to-tr from-[#2997ff] to-[#00f3ff] text-black text-[11px] font-bold flex items-center justify-center shadow-sm">
            {initials}
          </div>
          <span className="text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7] max-w-[90px] truncate hidden sm:inline">
            {user.name || "Creator"}
          </span>
          <span className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded-full font-semibold ${badgeClass}`}>
            {user.role}
          </span>
          <ChevronDown className="h-3 w-3 opacity-50" />
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 min-w-[220px] rounded-2xl border border-black/[0.08] dark:border-white/[0.1] bg-white/95 dark:bg-[#181c24]/95 p-1.5 text-xs text-[#1d1d1f] dark:text-[#e2e2e8] shadow-xl backdrop-blur-2xl animate-in fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-2"
        >
          <div className="px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.08] mb-1">
            <p className="font-semibold text-sm truncate">{user.name || "Creator"}</p>
            <p className="text-[#6e6e73] dark:text-[#86868b] truncate text-[11px]">
              {user.email || dict.auth.emailPlaceholder}
            </p>
            <div className="mt-1.5 flex items-center gap-1.5">
              <span className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded-full font-semibold ${badgeClass}`}>
                {isAdmin ? dict.nav.adminRootBadge : dict.nav.creatorLicenseBadge}
              </span>
            </div>
          </div>

          <DropdownMenu.Item asChild>
            <Link href="/dashboard" className={`${ITEM_CLASS} font-medium`}>
              <LayoutDashboard className="h-3.5 w-3.5 text-[#2997ff] dark:text-[#00f3ff]" />
              <span>{dict.nav.dashboard}</span>
            </Link>
          </DropdownMenu.Item>

          {isAdmin && (
            <DropdownMenu.Item asChild>
              <Link href="/admin" className={`${ITEM_CLASS} text-[#0077b6] dark:text-[#00f3ff] font-medium`}>
                <Shield className="h-3.5 w-3.5 text-[#0077b6] dark:text-[#00f3ff]" />
                <span>{dict.nav.adminPanel}</span>
              </Link>
            </DropdownMenu.Item>
          )}

          <DropdownMenu.Item asChild>
            <Link href="/studio" className={ITEM_CLASS}>
              <OrbitFlowIcon size={14} />
              <span>{dict.nav.studioIde}</span>
            </Link>
          </DropdownMenu.Item>

          <DropdownMenu.Item asChild>
            <Link href="/samsung-s26-ultra" className={ITEM_CLASS}>
              <span className="h-1.5 w-1.5 rounded-full bg-[#2997ff] dark:bg-[#00f3ff]" />
              <span>{dict.nav.s26Brand}</span>
            </Link>
          </DropdownMenu.Item>

          <DropdownMenu.Item asChild>
            <Link href="/#pricing" className={ITEM_CLASS}>
              <CreditCard className="h-3.5 w-3.5 text-[#2997ff] dark:text-[#00f3ff]" />
              <span>{dict.nav.plansAndTopups}</span>
            </Link>
          </DropdownMenu.Item>

          <DropdownMenu.Item
            onSelect={(e) => {
              e.preventDefault();
              handleOpenPortal();
            }}
            disabled={openingPortal}
            className={ITEM_CLASS}
          >
            {openingPortal ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2997ff] dark:text-[#00f3ff]" />
            ) : (
              <Shield className="h-3.5 w-3.5 text-[#2997ff] dark:text-[#00f3ff]" />
            )}
            <span>{dict.nav.billingPortal}</span>
          </DropdownMenu.Item>

          <DropdownMenu.Separator className="h-px bg-black/[0.06] dark:bg-white/[0.08] my-1" />

          <DropdownMenu.Item
            onSelect={(e) => {
              e.preventDefault();
              handleLogout();
            }}
            disabled={isLoggingOut}
            className="flex items-center gap-2 px-3 py-2 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer outline-none font-medium"
          >
            {isLoggingOut ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogOut className="h-3.5 w-3.5" />}
            <span>{isLoggingOut ? dict.nav.signingOut : dict.nav.signOut}</span>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
