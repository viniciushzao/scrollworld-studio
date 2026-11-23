"use client";

import React from "react";
import { Check } from "lucide-react";
import { PasswordValidation, PasswordStrengthMeta } from "./password-strength";

interface PasswordStrengthMeterProps {
  password: string;
  passwordAnalysis: PasswordValidation;
  passwordStrengthLabel: PasswordStrengthMeta | null;
  t: (key: string, fallback?: string) => string;
}

export function PasswordStrengthMeter({
  password,
  passwordAnalysis,
  passwordStrengthLabel,
  t,
}: PasswordStrengthMeterProps) {
  if (!password || !passwordStrengthLabel) return null;

  return (
    <div className="mt-2 space-y-1.5">
      <div className="grid grid-cols-3 gap-1.5 h-1">
        <div
          className={`h-full rounded-full transition-all ${
            passwordStrengthLabel.segments >= 1
              ? passwordStrengthLabel.barColor
              : "bg-black/[0.06] dark:bg-white/[0.08]"
          }`}
        />
        <div
          className={`h-full rounded-full transition-all ${
            passwordStrengthLabel.segments >= 2
              ? passwordStrengthLabel.barColor
              : "bg-black/[0.06] dark:bg-white/[0.08]"
          }`}
        />
        <div
          className={`h-full rounded-full transition-all ${
            passwordStrengthLabel.segments >= 3
              ? passwordStrengthLabel.barColor
              : "bg-black/[0.06] dark:bg-white/[0.08]"
          }`}
        />
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-[10px] text-[#86868b]">
        <span
          className={`flex items-center gap-1 ${
            passwordAnalysis.hasMinLength ? "text-emerald-500 font-medium" : ""
          }`}
        >
          {passwordAnalysis.hasMinLength ? (
            <Check className="h-3 w-3" />
          ) : (
            <span className="h-1.5 w-1.5 rounded-full bg-[#86868b]" />
          )}
          <span>{t("auth.passwordRuleLength", "Mínimo 8 caracteres")}</span>
        </span>
        <span
          className={`flex items-center gap-1 ${
            passwordAnalysis.hasLetter ? "text-emerald-500 font-medium" : ""
          }`}
        >
          {passwordAnalysis.hasLetter ? (
            <Check className="h-3 w-3" />
          ) : (
            <span className="h-1.5 w-1.5 rounded-full bg-[#86868b]" />
          )}
          <span>{t("auth.passwordRuleLetters", "Pelo menos uma letra")}</span>
        </span>
        <span
          className={`flex items-center gap-1 ${
            passwordAnalysis.hasNumber ? "text-emerald-500 font-medium" : ""
          }`}
        >
          {passwordAnalysis.hasNumber ? (
            <Check className="h-3 w-3" />
          ) : (
            <span className="h-1.5 w-1.5 rounded-full bg-[#86868b]" />
          )}
          <span>{t("auth.passwordRuleNumbers", "Pelo menos um número")}</span>
        </span>
      </div>
    </div>
  );
}
