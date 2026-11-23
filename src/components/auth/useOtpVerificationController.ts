"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { sanitizeCallbackUrl } from "@/lib/security/auth";
import { analyticsTracker } from "@/lib/analytics/tracker";
import { useTranslation } from "@/lib/i18n/context";

export const OTP_LENGTH = 6;
export const DEFAULT_COOLDOWN_SECONDS = 60;

interface VerifyEmailApiResponse {
  success: boolean;
  code?: string;
  error?: string;
  message?: string;
  remainingAttempts?: number;
  data?: {
    status?: "PENDENTE" | "ATIVO" | "BLOQUEADO";
    verifiedAt?: string;
    creditsGranted?: number;
    remainingAttempts?: number;
  };
}

interface ResendVerificationApiResponse {
  success: boolean;
  code?: string;
  error?: string;
  message?: string;
  retryAfterSeconds?: number;
  data?: {
    email?: string;
    expiresInSeconds?: number;
    resendCooldownSeconds?: number;
    retryAfterSeconds?: number;
  };
}

export interface UseOtpVerificationControllerOptions {
  initialEmail?: string;
  callbackUrl?: string;
  initialCooldownSeconds?: number;
}

export function useOtpVerificationController({
  initialEmail = "",
  callbackUrl = "/studio",
  initialCooldownSeconds = DEFAULT_COOLDOWN_SECONDS,
}: UseOtpVerificationControllerOptions) {
  const router = useRouter();
  const { dict } = useTranslation();
  const safeDestination = sanitizeCallbackUrl(callbackUrl, "/studio");

  const [email, setEmail] = useState<string>(initialEmail);
  const [digits, setDigits] = useState<string[]>(() => Array(OTP_LENGTH).fill(""));
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isResending, setIsResending] = useState<boolean>(false);
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(initialCooldownSeconds);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [isVerified, setIsVerified] = useState<boolean>(false);
  const [creditsGranted, setCreditsGranted] = useState<number>(2.0);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (initialEmail && !email) {
      setEmail(initialEmail);
    }
  }, [initialEmail, email]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  useEffect(() => {
    inputRefs.current[0]?.focus();
  }, []);

  const submitOtpCode = useCallback(
    async (fullCode: string, targetEmail: string) => {
      const normalizedEmail = targetEmail.trim().toLowerCase();
      if (!normalizedEmail) {
        setErrorMessage(dict.verifyEmail.errors.missingEmailToVerify);
        return;
      }

      if (!/^\d{6}$/.test(fullCode)) {
        setErrorMessage(dict.verifyEmail.errors.invalidCodeFormat);
        return;
      }

      setIsSubmitting(true);
      setErrorMessage(null);
      setInfoMessage(null);

      try {
        const res = await fetch("/api/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: normalizedEmail,
            codigo: fullCode,
          }),
        });

        const payload: VerifyEmailApiResponse = await res.json();

        if (!res.ok || !payload.success) {
          if (payload.code === "ALREADY_VERIFIED" || res.status === 409) {
            setIsVerified(true);
            setCreditsGranted(payload.data?.creditsGranted ?? 2.0);
            if (typeof window !== "undefined") {
              window.dispatchEvent(new Event("orbitflow:auth-change"));
              window.dispatchEvent(new Event("scrollworld:auth-change"));
              window.setTimeout(() => {
                window.location.href = safeDestination;
              }, 1500);
            } else {
              router.push(safeDestination);
            }
            return;
          }

          const attemptsLeft =
            payload.remainingAttempts ?? payload.data?.remainingAttempts ?? null;
          setRemainingAttempts(typeof attemptsLeft === "number" ? attemptsLeft : null);
          const useLocalizedInvalidMsg =
            payload.code === "CODE_INVALID" || payload.code === "CODE_EXPIRED";
          setErrorMessage(
            useLocalizedInvalidMsg
              ? dict.verifyEmail.errors.invalidOrExpired
              : payload.error ||
                  payload.message ||
                  dict.verifyEmail.errors.invalidOrExpired
          );
          return;
        }

        setIsVerified(true);
        setRemainingAttempts(null);
        setCreditsGranted(payload.data?.creditsGranted ?? 2.0);
        void analyticsTracker.trackRegistrationCompleted(normalizedEmail, {
          email: normalizedEmail,
          creditsGranted: payload.data?.creditsGranted ?? 2.0,
        });

        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("orbitflow:auth-change"));
          window.dispatchEvent(new Event("scrollworld:auth-change"));
          window.setTimeout(() => {
            window.location.href = safeDestination;
          }, 1800);
        } else {
          router.push(safeDestination);
        }
      } catch {
        setErrorMessage(dict.verifyEmail.errors.connectionError);
      } finally {
        setIsSubmitting(false);
      }
    },
    [router, safeDestination, dict]
  );

  const handleDigitChange = (index: number, rawValue: string) => {
    const numericOnly = rawValue.replace(/\D/g, "");
    if (!numericOnly) {
      const updated = [...digits];
      updated[index] = "";
      setDigits(updated);
      return;
    }

    if (numericOnly.length > 1) {
      const chars = numericOnly.slice(0, OTP_LENGTH).split("");
      const updated = [...digits];
      for (let i = 0; i < OTP_LENGTH; i++) {
        updated[i] = chars[i] ?? updated[i] ?? "";
      }
      setDigits(updated);
      const nextFocusIndex = Math.min(chars.length, OTP_LENGTH - 1);
      inputRefs.current[nextFocusIndex]?.focus();

      const joined = updated.join("");
      if (joined.length === OTP_LENGTH && /^\d{6}$/.test(joined)) {
        void submitOtpCode(joined, email);
      }
      return;
    }

    const updated = [...digits];
    updated[index] = numericOnly;
    setDigits(updated);
    setErrorMessage(null);

    if (index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }

    const joined = updated.join("");
    if (joined.length === OTP_LENGTH && /^\d{6}$/.test(joined)) {
      void submitOtpCode(joined, email);
    }
  };

  const handleKeyDown = (
    index: number,
    event: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (event.key === "Backspace") {
      if (digits[index]) {
        const updated = [...digits];
        updated[index] = "";
        setDigits(updated);
      } else if (index > 0) {
        const updated = [...digits];
        updated[index - 1] = "";
        setDigits(updated);
        inputRefs.current[index - 1]?.focus();
      }
      event.preventDefault();
    } else if (event.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
      event.preventDefault();
    } else if (event.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
      event.preventDefault();
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const pastedText = event.clipboardData.getData("text") || "";
    const cleanDigits = pastedText.replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!cleanDigits) return;

    const updated = Array(OTP_LENGTH)
      .fill("")
      .map((_, idx) => cleanDigits[idx] || "");
    setDigits(updated);
    setErrorMessage(null);

    const focusIdx = Math.min(cleanDigits.length, OTP_LENGTH) - 1;
    if (focusIdx >= 0) {
      inputRefs.current[focusIdx]?.focus();
    }

    if (cleanDigits.length === OTP_LENGTH) {
      void submitOtpCode(cleanDigits, email);
    }
  };

  const handleResendCode = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setErrorMessage(dict.verifyEmail.errors.missingEmailToResend);
      return;
    }
    if (cooldownSeconds > 0 || isResending || isSubmitting) return;

    setIsResending(true);
    setErrorMessage(null);
    setInfoMessage(null);

    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail }),
      });

      const payload: ResendVerificationApiResponse = await res.json();

      if (!res.ok || !payload.success) {
        const retryWait =
          payload.retryAfterSeconds ??
          payload.data?.retryAfterSeconds ??
          payload.data?.resendCooldownSeconds;
        if (typeof retryWait === "number" && retryWait > 0) {
          setCooldownSeconds(retryWait);
        }
        setErrorMessage(
          payload.error || payload.message || dict.verifyEmail.errors.resendFailed
        );
        return;
      }

      const nextCooldown =
        payload.data?.resendCooldownSeconds ?? DEFAULT_COOLDOWN_SECONDS;
      setCooldownSeconds(nextCooldown);
      setDigits(Array(OTP_LENGTH).fill(""));
      setRemainingAttempts(null);
      setInfoMessage(dict.verifyEmail.errors.resendSuccess);
      inputRefs.current[0]?.focus();
    } catch {
      setErrorMessage(dict.verifyEmail.errors.resendConnectionError);
    } finally {
      setIsResending(false);
    }
  };

  const handleFormSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void submitOtpCode(digits.join(""), email);
  };

  return {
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
  };
}
