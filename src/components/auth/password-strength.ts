import type { TranslationParams } from "@/lib/i18n/types";
import { detectWeakPasswordPattern } from "@/lib/security/email-hygiene";

export interface PasswordValidation {
  hasMinLength: boolean;
  hasLetter: boolean;
  hasNumber: boolean;
  hasSpecialOrUpper: boolean;
  hasWeakPattern: boolean;
  weakWarning: string | null;
  score: number;
}

export interface PasswordStrengthMeta {
  label: string;
  color: string;
  barColor: string;
  segments: number;
}

export type AuthTranslator = (
  path: string,
  fallbackOrParams?: string | TranslationParams,
  params?: TranslationParams
) => string;

export function calculatePasswordStrength(password: string): PasswordValidation {
  const hasMinLength = password.length >= 8;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecialOrUpper = /[A-Z]/.test(password) || /[^a-zA-Z0-9]/.test(password);

  const weakCheck = detectWeakPasswordPattern(password);

  let score = 0;
  if (hasLetter) score++;
  if (hasNumber) score++;
  if (hasSpecialOrUpper) score++;
  if (hasMinLength) {
    score++;
    if (password.length >= 12) score++;
  } else {
    score = Math.min(score, 1);
  }

  if (weakCheck.weak) {
    score = Math.min(score, 1);
  }

  return {
    hasMinLength,
    hasLetter,
    hasNumber,
    hasSpecialOrUpper,
    hasWeakPattern: weakCheck.weak,
    weakWarning: weakCheck.message ?? null,
    score,
  };
}

export function getPasswordStrengthMeta(
  password: string,
  score: number,
  t: (key: string, fallback?: string) => string
): PasswordStrengthMeta | null {
  if (!password) return null;
  if (score <= 2) {
    return {
      label: t("auth.passwordStrengthWeak", "Weak"),
      color: "text-red-600 dark:text-red-400",
      barColor: "bg-red-500",
      segments: 1,
    };
  }
  if (score === 3) {
    return {
      label: t("auth.passwordStrengthMedium", "Medium"),
      color: "text-amber-700 dark:text-amber-400",
      barColor: "bg-amber-500",
      segments: 2,
    };
  }
  return {
    label: t("auth.passwordStrengthStrong", "Strong"),
    color: "text-emerald-700 dark:text-emerald-400",
    barColor: "bg-emerald-500",
    segments: 3,
  };
}

export function parseOAuthErrorMessage(
  errorParam: string | null,
  providerParam: string | null,
  t: AuthTranslator
): string | null {
  if (!errorParam) return null;

  const providerName =
    providerParam === "google"
      ? "Google"
      : providerParam === "github"
      ? "GitHub"
      : providerParam || t("auth.oauthErrors.defaultProvider", "the provider");

  switch (errorParam) {
    case "OAuthNotConfigured":
      return t("auth.oauthErrors.notConfigured", { provider: providerName });
    case "OAuthAccessDenied":
      return t("auth.oauthErrors.accessDenied", { provider: providerName });
    case "OAuthStateMismatch":
      return t("auth.oauthErrors.stateMismatch");
    case "OAuthCodeExchangeFailed":
    case "OAuthProfileFailed":
    case "OAuthCallbackError":
      return t("auth.oauthErrors.callbackFailed", { provider: providerName });
    case "CredentialsSignin":
    case "INVALID_CREDENTIALS":
      return t("auth.oauthErrors.credentialsSignin");
    case "DEMO_MODE_DISABLED":
      return t("auth.oauthErrors.demoDisabled");
    case "MAGIC_LINK_DISABLED":
      return t("auth.oauthErrors.magicLinkDisabled");
    default:
      return t("auth.oauthErrors.genericError");
  }
}
