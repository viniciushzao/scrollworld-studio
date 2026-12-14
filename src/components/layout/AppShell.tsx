"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Menu, LayoutDashboard, Shield, CreditCard, UserPlus, Mail } from "lucide-react";
import { I18nProvider, useTranslation } from "@/lib/i18n/context";
import { OrbitFlowIcon, OrbitFlowLogo } from "@/components/brand/OrbitFlowLogo";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { ThemeToggle } from "./ThemeToggle";
import { UserNav, useSessionUser } from "./UserNav";
import { LegalModalProvider, LegalHyperlink } from "@/components/legal/LegalModalContext";
import { ConsentBanner } from "@/components/privacy/ConsentBanner";
import { HumanBehaviorBeacon } from "@/components/analytics/HumanBehaviorBeacon";

function MobileNav({ isAdmin, isMailOwner }: { isAdmin: boolean; isMailOwner: boolean }) {
  const { dict } = useTranslation();
  const user = useSessionUser();

  return (
    <div className="lg:hidden">
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger asChild>
          <button
            className="flex h-8 w-8 min-h-[32px] min-w-[32px] items-center justify-center rounded-full bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] text-[#1d1d1f] dark:text-white active:scale-90 hover:bg-black/[0.08] dark:hover:bg-white/[0.1] transition-transform cursor-pointer"
            aria-label={dict.nav.navigationMenu}
          >
            <Menu className="h-4 w-4" />
          </button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={8}
            className="z-50 min-w-[210px] rounded-2xl border border-black/[0.08] dark:border-white/[0.1] bg-white/95 dark:bg-[#18181b]/95 p-1.5 text-xs text-[#1d1d1f] dark:text-[#f5f5f7] shadow-2xl backdrop-blur-2xl animate-in fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-2"
          >
            <DropdownMenu.Item asChild>
              <Link
                href="/"
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer font-medium"
              >
                <OrbitFlowIcon size={14} />
                <span>{dict.nav.overview}</span>
              </Link>
            </DropdownMenu.Item>

            <DropdownMenu.Item asChild>
              <Link
                href="/samsung-s26-ultra"
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer text-[#0077b6] dark:text-[#00f3ff] font-medium"
              >
                <span className="h-2 w-2 rounded-full bg-[#2997ff] dark:bg-[#00f3ff] animate-pulse" />
                <span>{dict.nav.s26Brand}</span>
              </Link>
            </DropdownMenu.Item>

            <DropdownMenu.Item asChild>
              <Link
                href="/studio"
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer font-medium"
              >
                <OrbitFlowIcon size={14} />
                <span>{dict.nav.studioIde}</span>
              </Link>
            </DropdownMenu.Item>

            <DropdownMenu.Item asChild>
              <Link
                href="/#pricing"
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <CreditCard className="h-3.5 w-3.5 text-emerald-500" />
                <span>{dict.nav.pricing}</span>
              </Link>
            </DropdownMenu.Item>

            <DropdownMenu.Item asChild>
              <Link
                href="/dashboard"
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <LayoutDashboard className="h-3.5 w-3.5 text-blue-500" />
                <span>{dict.nav.dashboard}</span>
              </Link>
            </DropdownMenu.Item>

            {isAdmin && (
              <DropdownMenu.Item asChild>
                <Link
                  href="/admin"
                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[#0077b6] dark:text-[#00f3ff] hover:bg-[#00f3ff]/10 transition-colors cursor-pointer font-semibold"
                >
                  <Shield className="h-3.5 w-3.5" />
                  <span>{dict.nav.adminPanel}</span>
                </Link>
              </DropdownMenu.Item>
            )}

            {isMailOwner && (
              <DropdownMenu.Item asChild>
                <Link
                  href="/admin/mail/hub"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[#0077b6] dark:text-[#00f3ff] hover:bg-[#00f3ff]/10 transition-colors cursor-pointer font-semibold"
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>Mail Hub</span>
                </Link>
              </DropdownMenu.Item>
            )}

            {!user && (
              <DropdownMenu.Item asChild>
                <Link
                  href="/register"
                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[#0071e3] dark:text-[#2997ff] hover:bg-[#0071e3]/10 transition-colors cursor-pointer font-medium"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>{dict.nav.signUp}</span>
                </Link>
              </DropdownMenu.Item>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}

function Header() {
  const { dict } = useTranslation();
  const user = useSessionUser();
  const isAdmin = user?.role === "ADMIN";
  const isMailOwner =
    user?.role === "ADMIN" && user?.email?.trim().toLowerCase() === "vihsp14@gmail.com";

  return (
    <header className="sticky top-0 z-50 w-full border-b border-black/[0.06] dark:border-white/[0.08] bg-white/90 dark:bg-black/85 backdrop-blur-2xl transition-all duration-300">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-3 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2 group shrink-0">
          <OrbitFlowLogo variant="compact" size="sm" />
        </Link>

        <nav className="hidden lg:flex items-center gap-0.5 rounded-full p-1 bg-black/[0.03] dark:bg-[#181c24]/80 border border-black/[0.06] dark:border-white/[0.08] backdrop-blur-xl text-xs font-medium text-[#6e6e73] dark:text-[#e2e2e8]/75 shrink-0 h-9">
          <Link
            href="/"
            className="inline-flex h-7 items-center px-2.5 2xl:px-3.5 rounded-full hover:text-[#1d1d1f] dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-all whitespace-nowrap shrink-0"
          >
            {dict.nav.overview}
          </Link>
          <Link
            href="/dashboard"
            className="inline-flex h-7 items-center px-2.5 2xl:px-3.5 rounded-full hover:text-[#1d1d1f] dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-all whitespace-nowrap shrink-0"
          >
            {dict.nav.dashboard}
          </Link>
          {isAdmin && (
            <Link
              href="/admin"
              className="inline-flex h-7 items-center px-2.5 2xl:px-3.5 rounded-full text-[#0077b6] dark:text-[#00f3ff] hover:bg-[#00f3ff]/10 transition-all font-semibold whitespace-nowrap shrink-0"
            >
              {dict.nav.admin}
            </Link>
          )}
          {isMailOwner && (
            <Link
              href="/admin/mail/hub"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-7 items-center gap-1 px-2.5 2xl:px-3.5 rounded-full text-[#0077b6] dark:text-[#00f3ff] hover:bg-[#00f3ff]/10 transition-all font-semibold whitespace-nowrap shrink-0"
            >
              <Mail className="h-3 w-3" />
              <span>Mail</span>
            </Link>
          )}
          <Link
            href="/studio"
            className="inline-flex h-7 items-center px-2.5 2xl:px-3.5 rounded-full hover:text-[#1d1d1f] dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-all whitespace-nowrap shrink-0"
          >
            {dict.nav.studioIde}
          </Link>
          <Link
            href="/#pricing"
            className="inline-flex h-7 items-center px-2.5 2xl:px-3.5 rounded-full hover:text-[#1d1d1f] dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-all whitespace-nowrap shrink-0"
          >
            {dict.nav.pricing}
          </Link>
          <Link
            href="/samsung-s26-ultra"
            className="inline-flex h-7 items-center gap-1.5 px-2.5 2xl:px-3.5 rounded-full text-[#0077b6] dark:text-[#00f3ff] hover:text-[#005f92] dark:hover:text-[#66f8ff] hover:bg-[#2997ff]/10 transition-all whitespace-nowrap shrink-0"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#2997ff] dark:bg-[#00f3ff] animate-pulse shrink-0" />
            <span>{dict.nav.s26Brand}</span>
          </Link>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <ThemeToggle />
          <LanguageSwitcher />
          <UserNav />

          <Link
            href="/studio"
            className="hidden lg:inline-flex shrink-0 apple-button-primary h-8 px-3 text-xs items-center justify-center gap-1.5 shadow-md shadow-[#2997ff]/25 cursor-pointer whitespace-nowrap"
          >
            <OrbitFlowIcon size={14} />
            <span>{dict.nav.launchStudio}</span>
          </Link>

          <MobileNav isAdmin={isAdmin} isMailOwner={isMailOwner} />
        </div>
      </div>
    </header>
  );
}

function Footer() {
  const { dict } = useTranslation();

  return (
    <footer className="border-t border-black/[0.06] dark:border-white/[0.06] bg-white/70 dark:bg-black/80 py-8 sm:py-10 text-xs text-[#6e6e73] dark:text-[#86868b] backdrop-blur-xl">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
        <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-2.5">
          <OrbitFlowLogo variant="compact" size="sm" />
          <span className="hidden sm:inline" aria-hidden="true">•</span>
          <span>{dict.footer.tagline}</span>
        </div>
        <div className="flex flex-wrap items-center justify-center sm:justify-end gap-4 text-[#6e6e73] dark:text-[#86868b] text-[11px] font-mono">
          <span data-nosnippet="">{dict.footer.sub} • Orbit Flow Space LTDA (Brazil • Global)</span>
          <div data-nosnippet="" className="flex items-center gap-3 font-sans text-xs">
            <Link
              href="/about"
              className="hover:text-[#1d1d1f] dark:hover:text-white underline underline-offset-2 transition-colors cursor-pointer"
            >
              About
            </Link>
            <LegalHyperlink
              tab="terms"
              className="hover:text-[#1d1d1f] dark:hover:text-white underline underline-offset-2 transition-colors cursor-pointer"
            >
              {dict.auth.terms}
            </LegalHyperlink>
            <LegalHyperlink
              tab="privacy"
              className="hover:text-[#1d1d1f] dark:hover:text-white underline underline-offset-2 transition-colors cursor-pointer"
            >
              {dict.auth.privacy}
            </LegalHyperlink>
          </div>
        </div>
      </div>
    </footer>
  );
}

function AppShellLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isMailHub = pathname?.startsWith("/admin/mail/hub");

  if (isMailHub) {
    return (
      <div className="h-screen w-screen overflow-hidden bg-background text-foreground antialiased flex flex-col font-sans">
        <main className="flex-1 flex flex-col min-h-0 overflow-hidden">{children}</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground antialiased flex flex-col font-sans">
      <Header />
      <main className="flex-1 flex flex-col">{children}</main>
      <Footer />
      <ConsentBanner />
      <HumanBehaviorBeacon />
    </div>
  );
}

export function AppShell({
  children,
  initialLocale = "en",
}: {
  children: React.ReactNode;
  initialLocale?: "en" | "pt-BR" | "es" | "zh-CN";
}) {
  return (
    <I18nProvider initialLocale={initialLocale}>
      <LegalModalProvider>
        <AppShellLayout>{children}</AppShellLayout>
      </LegalModalProvider>
    </I18nProvider>
  );
}
