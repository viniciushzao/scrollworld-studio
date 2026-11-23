"use client";

import React from "react";
import Link from "next/link";
import {
  Mail,
  ArrowRight,
  AlertCircle,
  Loader2,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Gift,
  Clock,
} from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { useTranslation } from "@/lib/i18n/context";
import {
  useOtpVerificationController,
  OTP_LENGTH,
  DEFAULT_COOLDOWN_SECONDS,
} from "./useOtpVerificationController";

export interface EmailVerificationFormProps {
  initialEmail?: string;
  callbackUrl?: string;
  initialCooldownSeconds?: number;
}

export function EmailVerificationForm({
  initialEmail = "",
  callbackUrl = "/studio",
  initialCooldownSeconds = DEFAULT_COOLDOWN_SECONDS,
}: EmailVerificationFormProps) {
  const { locale, t, dict } = useTranslation();
  const {
    email,
    setEmail,
    digits,
    isSubmitting,
    isResending,
    cooldownSeconds,
    errorMessage,
    remainingAttempts,
    infoMessage,
    isVerified,
    creditsGranted,
    inputRefs,
    handleDigitChange,
    handleKeyDown,
    handlePaste,
    handleResendCode,
    handleFormSubmit,
  } = useOtpVerificationController({
    initialEmail,
    callbackUrl,
    initialCooldownSeconds,
  });

  const formattedCredits =
    locale === "pt-BR"
      ? creditsGranted.toFixed(2).replace(".", ",")
      : creditsGranted.toFixed(2);

  return (
    <div className="relative rounded-3xl border border-black/[0.08] dark:border-white/[0.1] bg-white/80 dark:bg-[#121214]/85 backdrop-blur-2xl shadow-2xl p-6 sm:p-8">
      <div className="mb-5 flex items-center justify-center">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#f59e0b]/15 to-[#3b82f6]/15 border border-[#f59e0b]/30 text-[11px] font-semibold text-amber-700 dark:text-[#f59e0b]">
          <Gift className="h-3.5 w-3.5" />
          <span>{dict.verifyEmail.bonusBadge}</span>
        </div>
      </div>

      <div className="text-center mb-6">
        <div className="mx-auto mb-3 inline-flex">
          <OrbitFlowIcon size={44} surface="squircle" className="shadow-lg shadow-[#2997ff]/25" />
        </div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
          {dict.verifyEmail.title}
        </h1>
        <p className="text-xs sm:text-[13px] text-[#6e6e73] dark:text-[#86868b] mt-1">
          {dict.verifyEmail.subtitle}
        </p>
      </div>

      {isVerified ? (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-center space-y-3">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/20 text-[#30d158]">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h2 className="text-base font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
            {dict.verifyEmail.successTitle}
          </h2>
          <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">
            {t("verifyEmail.successMessage", { amount: formattedCredits })}
          </p>
          <div className="pt-2 flex items-center justify-center gap-2 text-xs text-[#6e6e73] dark:text-[#86868b]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3b82f6]" />
            <span>{dict.verifyEmail.redirecting}</span>
          </div>
        </div>
      ) : (
        <form onSubmit={handleFormSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7] mb-1.5">
              {dict.verifyEmail.emailLabel}
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#86868b]">
                <Mail className="h-4 w-4" />
              </div>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={dict.verifyEmail.emailPlaceholder}
                required
                autoComplete="email"
                className="w-full pl-9 pr-3 py-2 rounded-xl text-xs bg-black/[0.02] dark:bg-white/[0.04] border border-black/[0.08] dark:border-white/[0.1] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/20 focus:outline-none transition-all text-[#1d1d1f] dark:text-white font-mono"
              />
            </div>
          </div>

          {errorMessage && (
            <div className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-400 space-y-1">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
              {remainingAttempts !== null && (
                <p className="pl-6 text-[11px] font-mono text-amber-700 dark:text-[#f59e0b]">
                  {t("verifyEmail.remainingAttempts", { count: remainingAttempts })}
                </p>
              )}
            </div>
          )}

          {infoMessage && (
            <div className="rounded-xl border border-[#3b82f6]/30 bg-[#3b82f6]/10 p-3 text-xs text-[#0071e3] dark:text-[#2997ff] flex items-start gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{infoMessage}</span>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                {dict.verifyEmail.codeLabel}
              </label>
              <span className="text-[11px] text-[#6e6e73] dark:text-[#86868b] font-mono flex items-center gap-1">
                <Clock className="h-3 w-3 text-amber-700 dark:text-[#f59e0b]" />
                <span>{dict.verifyEmail.validityLabel}</span>
              </span>
            </div>

            <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
              {digits.map((digit, index) => (
                <input
                  key={index}
                  ref={(el) => {
                    inputRefs.current[index] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={1}
                  autoComplete={index === 0 ? "one-time-code" : "off"}
                  aria-label={t("verifyEmail.digitAriaLabel", { index: index + 1 })}
                  value={digit}
                  disabled={isSubmitting}
                  onChange={(e) => handleDigitChange(index, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(index, e)}
                  onPaste={handlePaste}
                  className="h-12 sm:h-14 w-full text-center text-lg sm:text-xl font-bold font-mono rounded-xl bg-black/[0.03] dark:bg-[#050505]/90 border border-black/[0.1] dark:border-white/[0.12] text-[#1d1d1f] dark:text-[#f5f5f7] focus:border-[#f59e0b] dark:focus:border-[#f59e0b] focus:ring-2 focus:ring-[#f59e0b]/25 focus:outline-none transition-all disabled:opacity-50"
                />
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || digits.join("").length !== OTP_LENGTH}
            className="w-full mt-2 apple-button-primary h-10 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-[#0071e3]/25 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{dict.verifyEmail.validatingButton}</span>
              </>
            ) : (
              <>
                <span>{dict.verifyEmail.submitButton}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </>
            )}
          </button>

          <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
            <span className="text-[#6e6e73] dark:text-[#86868b]">
              {dict.verifyEmail.didNotReceive}
            </span>
            <button
              type="button"
              onClick={handleResendCode}
              disabled={cooldownSeconds > 0 || isResending || isSubmitting}
              className="inline-flex items-center gap-1.5 font-medium text-[#0071e3] dark:text-[#3b82f6] hover:underline disabled:text-[#6e6e73] dark:disabled:text-[#86868b] disabled:no-underline disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              {isResending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>
                {cooldownSeconds > 0
                  ? t("verifyEmail.resendIn", { seconds: cooldownSeconds })
                  : dict.verifyEmail.resendButton}
              </span>
            </button>
          </div>
        </form>
      )}

      <div className="mt-5 text-center">
        <Link
          href="/login"
          className="text-[11px] text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white transition-colors"
        >
          {dict.verifyEmail.backToLogin}
        </Link>
      </div>
    </div>
  );
}
