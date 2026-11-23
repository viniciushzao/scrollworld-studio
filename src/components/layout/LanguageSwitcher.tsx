"use client";

import React from "react";
import { useTranslation } from "@/lib/i18n/context";
import { SupportedLocale } from "@/lib/i18n/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Check } from "lucide-react";

export function LanguageSwitcher() {
  const { locale, setLocale, dict } = useTranslation();

  const languages: { code: SupportedLocale; label: string; flag: string }[] = [
    { code: "pt-BR", label: "Português (Brasil)", flag: "🇧🇷" },
    { code: "en", label: "English", flag: "🇺🇸" },
    { code: "zh-CN", label: "简体中文", flag: "🇨🇳" },
  ];

  const currentLang = languages.find((l) => l.code === locale) || languages[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex h-8 items-center justify-center gap-1.5 px-2.5 2xl:px-3 rounded-full text-xs font-medium text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.08] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] backdrop-blur-xl transition-all cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2997ff]/50"
          title={dict.nav.language}
          aria-label={dict.nav.language}
        >
          <span className="text-sm leading-none">{currentLang.flag}</span>
          <span className="hidden 2xl:inline font-mono uppercase text-[11px] whitespace-nowrap">{locale}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-48 bg-white/95 dark:bg-[#1c1c1e]/95 backdrop-blur-2xl border border-black/[0.08] dark:border-white/[0.1] rounded-2xl shadow-xl shadow-black/10 dark:shadow-black/60 p-1.5 animate-in fade-in-50 zoom-in-95"
      >
        {languages.map((lang) => (
          <DropdownMenuItem
            key={lang.code}
            onClick={() => setLocale(lang.code)}
            className={`flex items-center justify-between px-3 py-2 text-xs rounded-xl cursor-pointer transition-colors ${
              locale === lang.code
                ? "bg-[#0071e3]/10 text-[#0077b6] font-semibold dark:bg-[#00f3ff]/15 dark:text-[#00f3ff]"
                : "text-[#1d1d1f] dark:text-[#e2e2e8] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
            }`}
          >
            <div className="flex items-center gap-2">
              <span>{lang.flag}</span>
              <span className="text-xs">{lang.label}</span>
            </div>
            {locale === lang.code && <Check className="h-3.5 w-3.5 text-[#2997ff] dark:text-[#00f3ff]" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
