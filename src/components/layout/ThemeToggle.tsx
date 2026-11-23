"use client";

import React, { useState, useEffect } from "react";
import { Sun, Moon, Laptop } from "lucide-react";
import { useTheme } from "@/lib/theme/context";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTranslation } from "@/lib/i18n/context";

interface ThemeToggleProps {
  variant?: "icon-only" | "full" | "dropdown";
  className?: string;
}

export function ThemeToggle({ variant = "dropdown", className = "" }: ThemeToggleProps) {
  const { theme, resolvedTheme, setTheme, toggleTheme } = useTheme();
  const { dict } = useTranslation();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (variant === "icon-only") {
    if (!mounted) {
      return (
        <button
          type="button"
          disabled
          aria-label={dict.theme.toggleLabel}
          className={`p-2 rounded-full text-[#6e6e73] dark:text-[#86868b] transition-all ${className}`}
        >
          <span className="block h-4 w-4" aria-hidden="true" />
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={dict.theme.toggleLabel}
        title={resolvedTheme === "dark" ? dict.theme.switchToLight : dict.theme.switchToDark}
        className={`p-2 rounded-full text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-all cursor-pointer ${className}`}
      >
        {resolvedTheme === "dark" ? (
          <Sun className="h-4 w-4 text-[#ff9f0a] transition-transform duration-200 rotate-0 hover:rotate-45" />
        ) : (
          <Moon className="h-4 w-4 text-[#5e5ce6] transition-transform duration-200 rotate-0 hover:-rotate-12" />
        )}
      </button>
    );
  }

  if (!mounted) {
    return (
      <button
        type="button"
        disabled
        aria-label={dict.theme.selectLabel}
        className={`flex h-8 items-center justify-center gap-1.5 px-2.5 2xl:px-3 rounded-full text-xs font-medium text-[#6e6e73] dark:text-[#86868b] bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.08] backdrop-blur-xl transition-all shrink-0 ${className}`}
      >
        <span className="h-3.5 w-3.5 rounded-full bg-black/[0.08] dark:bg-white/[0.1] shrink-0" aria-hidden="true" />
        <span className="hidden 2xl:inline-block w-9 h-3 rounded bg-black/[0.08] dark:bg-white/[0.1]" aria-hidden="true" />
      </button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={`flex h-8 items-center justify-center gap-1.5 px-2.5 2xl:px-3 rounded-full text-xs font-medium text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.08] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] backdrop-blur-xl transition-all cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2997ff]/50 ${className}`}
          aria-label={dict.theme.selectLabel}
        >
          {resolvedTheme === "dark" ? (
            <Moon className="h-3.5 w-3.5 text-[#5e5ce6] shrink-0" />
          ) : (
            <Sun className="h-3.5 w-3.5 text-[#ff9f0a] shrink-0" />
          )}
          <span className="hidden 2xl:inline whitespace-nowrap">
            {theme === "system"
              ? dict.theme.shortAuto
              : resolvedTheme === "dark"
              ? dict.theme.shortDark
              : dict.theme.shortLight}
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-36 bg-white/95 dark:bg-[#1c1c1e]/95 backdrop-blur-2xl border border-black/[0.08] dark:border-white/[0.1] rounded-2xl shadow-xl shadow-black/10 dark:shadow-black/60 p-1.5 animate-in fade-in-50 zoom-in-95"
      >
        <DropdownMenuItem
          onClick={() => setTheme("light")}
          className={`flex items-center justify-between px-3 py-2 text-xs rounded-xl cursor-pointer transition-colors ${
            theme === "light"
              ? "bg-[#0071e3]/10 text-[#0077b6] font-semibold dark:bg-[#00f3ff]/15 dark:text-[#00f3ff]"
              : "text-[#1d1d1f] dark:text-[#e2e2e8] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
          }`}
        >
          <div className="flex items-center gap-2">
            <Sun className="h-3.5 w-3.5 text-[#ff9f0a]" />
            <span>{dict.theme.light}</span>
          </div>
          {theme === "light" && <span className="h-1.5 w-1.5 rounded-full bg-[#2997ff] dark:bg-[#00f3ff]" />}
        </DropdownMenuItem>

        <DropdownMenuItem
          onClick={() => setTheme("dark")}
          className={`flex items-center justify-between px-3 py-2 text-xs rounded-xl cursor-pointer transition-colors ${
            theme === "dark"
              ? "bg-[#0071e3]/10 text-[#0077b6] font-semibold dark:bg-[#00f3ff]/15 dark:text-[#00f3ff]"
              : "text-[#1d1d1f] dark:text-[#e2e2e8] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
          }`}
        >
          <div className="flex items-center gap-2">
            <Moon className="h-3.5 w-3.5 text-[#2997ff]" />
            <span>{dict.theme.dark}</span>
          </div>
          {theme === "dark" && <span className="h-1.5 w-1.5 rounded-full bg-[#2997ff] dark:bg-[#00f3ff]" />}
        </DropdownMenuItem>

        <DropdownMenuItem
          onClick={() => setTheme("system")}
          className={`flex items-center justify-between px-3 py-2 text-xs rounded-xl cursor-pointer transition-colors ${
            theme === "system"
              ? "bg-[#0071e3]/10 text-[#0077b6] font-semibold dark:bg-[#00f3ff]/15 dark:text-[#00f3ff]"
              : "text-[#1d1d1f] dark:text-[#e2e2e8] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
          }`}
        >
          <div className="flex items-center gap-2">
            <Laptop className="h-3.5 w-3.5 text-[#86868b]" />
            <span>{dict.theme.system}</span>
          </div>
          {theme === "system" && <span className="h-1.5 w-1.5 rounded-full bg-[#2997ff] dark:bg-[#00f3ff]" />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
