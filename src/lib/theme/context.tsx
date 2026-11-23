"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react";

export type Theme = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

interface ThemeContextType {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: "dark",
  resolvedTheme: "dark",
  setTheme: () => {},
  toggleTheme: () => {},
});

const STORAGE_KEY = "orbitflow_theme";
const LEGACY_STORAGE_KEY = "scrollworld_theme";

function isValidTheme(value: string | null): value is Theme {
  return value === "light" || value === "dark" || value === "system";
}

function readStoredTheme(): Theme | null {
  if (typeof window === "undefined") return null;
  try {
    const primary = localStorage.getItem(STORAGE_KEY);
    if (isValidTheme(primary)) return primary;
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (isValidTheme(legacy)) return legacy;
  } catch {
    return null;
  }
  return null;
}

function resolveThemeValue(targetTheme: Theme): ResolvedTheme {
  if (targetTheme === "system") {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    return "dark";
  }
  return targetTheme;
}

export function ThemeProvider({
  children,
  defaultTheme = "dark",
}: {
  children: React.ReactNode;
  defaultTheme?: Theme;
}) {
  const initialResolved: ResolvedTheme = defaultTheme === "light" ? "light" : "dark";
  const [theme, setThemeState] = useState<Theme>(defaultTheme);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(initialResolved);
  const [mounted, setMounted] = useState(false);

  // Apply theme classes to document element
  const applyTheme = useCallback((targetTheme: Theme) => {
    const resolved = resolveThemeValue(targetTheme);
    setResolvedTheme(resolved);

    if (typeof document === "undefined") return;
    const root = document.documentElement;

    if (resolved === "dark") {
      root.classList.add("dark");
      root.classList.remove("light");
      root.setAttribute("data-theme", "dark");
      root.style.colorScheme = "dark";
    } else {
      root.classList.remove("dark");
      root.classList.add("light");
      root.setAttribute("data-theme", "light");
      root.style.colorScheme = "light";
    }
  }, []);

  // Initialize from localStorage or defaultTheme
  useEffect(() => {
    const initialTheme = readStoredTheme() ?? defaultTheme;
    setThemeState(initialTheme);
    applyTheme(initialTheme);
    setMounted(true);
  }, [defaultTheme, applyTheme]);

  // Listen to system prefers-color-scheme changes when in 'system' mode
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

    const handleChange = () => {
      if (theme === "system") {
        applyTheme("system");
      }
    };

    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, [theme, applyTheme]);

  // Sync theme changes across browser tabs
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY && event.key !== LEGACY_STORAGE_KEY) return;
      const nextTheme = readStoredTheme() ?? defaultTheme;
      setThemeState(nextTheme);
      applyTheme(nextTheme);
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [defaultTheme, applyTheme]);

  const setTheme = useCallback(
    (newTheme: Theme) => {
      setThemeState(newTheme);
      try {
        localStorage.setItem(STORAGE_KEY, newTheme);
      } catch {}
      applyTheme(newTheme);
    },
    [applyTheme]
  );

  const currentResolved: ResolvedTheme = mounted ? resolvedTheme : initialResolved;

  const toggleTheme = useCallback(() => {
    const next: Theme = currentResolved === "dark" ? "light" : "dark";
    setTheme(next);
  }, [currentResolved, setTheme]);

  const contextValue = useMemo(
    () => ({
      theme,
      resolvedTheme: currentResolved,
      setTheme,
      toggleTheme,
    }),
    [theme, currentResolved, setTheme, toggleTheme]
  );

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
