"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import {
  SupportedLocale,
  TranslationDictionary,
  TranslationParams,
  SUPPORTED_LANGUAGES,
} from "./types";
import { en } from "./locales/en";

export interface I18nContextType {
  locale: SupportedLocale;
  setLocale: (locale: SupportedLocale) => void;
  t: (
    path: string,
    fallbackOrParams?: string | TranslationParams,
    params?: TranslationParams
  ) => string;
  dict: TranslationDictionary;
}

const STORAGE_KEY = "orbitflow_locale";
const LEGACY_STORAGE_KEY = "scrollworld_locale";

function isIndexableObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function getNestedTranslation(
  obj: TranslationDictionary,
  path: string
): string | undefined {
  if (!path) return undefined;
  const parts = path.split(".");
  let current: unknown = obj;
  for (const part of parts) {
    if (!isIndexableObject(current)) return undefined;
    if (!Object.hasOwn(current, part)) return undefined;
    current = current[part];
  }
  return typeof current === "string" ? current : undefined;
}

export function interpolateTranslation(
  template: string,
  params?: TranslationParams
): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => {
    if (!Object.hasOwn(params, key)) return match;
    return String(params[key]);
  });
}

function syncLocaleMetadata(targetLocale: SupportedLocale): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, targetLocale);
    }
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
  if (typeof document !== "undefined") {
    document.documentElement.lang = targetLocale;
  }
}

async function loadLocaleDictionary(
  targetLocale: Exclude<SupportedLocale, "en">
): Promise<TranslationDictionary | undefined> {
  if (targetLocale === "pt-BR") {
    const mod = await import("./locales/pt-BR");
    return mod.ptBR ?? mod.default;
  }
  const mod = await import("./locales/zh-CN");
  return mod.zhCN ?? mod.default;
}

function resolveDefaultTranslation(
  path: string,
  fallbackOrParams?: string | TranslationParams,
  params?: TranslationParams
): string {
  const fallback = typeof fallbackOrParams === "string" ? fallbackOrParams : undefined;
  const resolvedParams =
    typeof fallbackOrParams === "object" && fallbackOrParams !== null
      ? fallbackOrParams
      : params;
  const enVal = getNestedTranslation(en, path);
  if (enVal !== undefined) return interpolateTranslation(enVal, resolvedParams);
  return interpolateTranslation(fallback ?? path, resolvedParams);
}

const I18nContext = createContext<I18nContextType>({
  locale: "en",
  setLocale: () => {},
  t: resolveDefaultTranslation,
  dict: en,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<SupportedLocale>("en");
  const [dict, setDict] = useState<TranslationDictionary>(en);
  const requestIdRef = useRef<number>(0);
  const loadedDictsRef = useRef<Partial<Record<SupportedLocale, TranslationDictionary>>>({
    en,
  });

  const changeLocale = useCallback(async (newLocale: SupportedLocale): Promise<void> => {
    if (!SUPPORTED_LANGUAGES.some((l) => l.code === newLocale)) return;

    const requestId = ++requestIdRef.current;

    if (newLocale === "en") {
      setLocaleState("en");
      setDict(en);
      syncLocaleMetadata("en");
      return;
    }

    const cached = loadedDictsRef.current[newLocale];
    if (cached) {
      setLocaleState(newLocale);
      setDict(cached);
      syncLocaleMetadata(newLocale);
      return;
    }

    setLocaleState(newLocale);
    syncLocaleMetadata(newLocale);

    try {
      const loaded = await loadLocaleDictionary(newLocale);
      if (requestId !== requestIdRef.current) return;

      if (loaded) {
        loadedDictsRef.current[newLocale] = loaded;
        setLocaleState(newLocale);
        setDict(loaded);
        syncLocaleMetadata(newLocale);
        return;
      }

      console.warn(`[i18n] Empty dictionary for ${newLocale}, falling back to en.`);
      setLocaleState("en");
      setDict(en);
      syncLocaleMetadata("en");
    } catch (err: unknown) {
      if (requestId !== requestIdRef.current) return;
      console.warn(`[i18n] Failed to load dictionary for ${newLocale}, falling back to en:`, err);
      setLocaleState("en");
      setDict(en);
      syncLocaleMetadata("en");
    }
  }, []);

  useEffect(() => {
    try {
      const savedLocale = (localStorage.getItem(STORAGE_KEY) ||
        localStorage.getItem(LEGACY_STORAGE_KEY)) as SupportedLocale | null;
      if (savedLocale && SUPPORTED_LANGUAGES.some((l) => l.code === savedLocale)) {
        void changeLocale(savedLocale);
        return;
      }
      const browserLang = typeof navigator !== "undefined" ? navigator.language : "";
      if (browserLang.startsWith("pt")) {
        void changeLocale("pt-BR");
      } else if (browserLang.startsWith("zh")) {
        void changeLocale("zh-CN");
      } else {
        syncLocaleMetadata("en");
      }
    } catch {
      // Ignore storage or navigator errors in restricted environments.
    }
  }, [changeLocale]);

  const t = useCallback(
    (
      path: string,
      fallbackOrParams?: string | TranslationParams,
      params?: TranslationParams
    ): string => {
      const fallback = typeof fallbackOrParams === "string" ? fallbackOrParams : undefined;
      const resolvedParams =
        typeof fallbackOrParams === "object" && fallbackOrParams !== null
          ? fallbackOrParams
          : params;
      const val = getNestedTranslation(dict, path);
      if (val !== undefined) return interpolateTranslation(val, resolvedParams);
      const enVal = getNestedTranslation(en, path);
      if (enVal !== undefined) return interpolateTranslation(enVal, resolvedParams);
      return interpolateTranslation(fallback ?? path, resolvedParams);
    },
    [dict]
  );

  return (
    <I18nContext.Provider value={{ locale, setLocale: changeLocale, t, dict }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useTranslation() {
  return useContext(I18nContext);
}

export const useI18n = useTranslation;
