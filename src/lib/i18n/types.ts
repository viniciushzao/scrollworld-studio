import type {
  CommonTranslations,
  LandingTranslations,
  StudioTranslations,
  DashboardAdminTranslations,
} from "./types-modules";

export type SupportedLocale = "en" | "pt-BR" | "es" | "zh-CN";

export interface LanguageOption {
  code: SupportedLocale;
  name: string;
  nativeName: string;
  flag: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: "en", name: "English", nativeName: "English", flag: "🇺🇸" },
  { code: "pt-BR", name: "Portuguese (Brazil)", nativeName: "Português (Brasil)", flag: "🇧🇷" },
  { code: "es", name: "Spanish", nativeName: "Español", flag: "🇪🇸" },
  { code: "zh-CN", name: "Chinese (Simplified)", nativeName: "简体中文", flag: "🇨🇳" },
];

export type TranslationParamValue = string | number;
export type TranslationParams = Record<string, TranslationParamValue>;

export type TranslationDictionary = CommonTranslations &
  LandingTranslations &
  StudioTranslations &
  DashboardAdminTranslations;

export * from "./types-modules";
