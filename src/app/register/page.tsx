"use client";

import React, { useState, useMemo, useCallback, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  User, Mail, Lock, ArrowRight, Eye, EyeOff,
  AlertCircle, Loader2, ArrowLeft, CheckCircle2, ShieldCheck, Gift,
} from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { useTranslation } from "@/lib/i18n/context";
import { sanitizeCallbackUrl } from "@/lib/security/auth";
import { calculatePasswordStrength, getPasswordStrengthMeta } from "@/components/auth/password-strength";
import { SocialAuthButtons } from "@/components/auth/SocialAuthButtons";
import { PasswordStrengthMeter } from "@/components/auth/PasswordStrengthMeter";
import { useSocialAuthNavigation } from "@/components/auth/useSocialAuthNavigation";
import { LegalHyperlink } from "@/components/legal/LegalModalContext";

const INPUT_CLASS =
  "w-full pl-9 pr-3 py-2 rounded-xl text-xs bg-black/[0.02] dark:bg-white/[0.04] border border-black/[0.08] dark:border-white/[0.1] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/20 focus:outline-none transition-all placeholder:text-[#86868b]/60 text-[#1d1d1f] dark:text-white";

function RegisterForm() {
  const { t, dict } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = sanitizeCallbackUrl(searchParams.get("callbackUrl"), "/studio");

  const [name, setName] = useState("");
  const [email, setEmail] = useState(() => searchParams.get("email") || "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingType, setLoadingType] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isEmailDuplicate, setIsEmailDuplicate] = useState(false);
  const isMountedRef = useRef(true);
  const sessionCheckAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      sessionCheckAbortRef.current?.abort();
    };
  }, []);

  const passwordAnalysis = useMemo(() => calculatePasswordStrength(password), [password]);
  const passwordStrengthLabel = useMemo(
    () => getPasswordStrengthMeta(password, passwordAnalysis.score, t),
    [password, passwordAnalysis.score, t]
  );
  const passwordsMatch = useMemo(
    () => !confirmPassword || password === confirmPassword,
    [password, confirmPassword]
  );

  const executeRegistration = async () => {
    setIsLoading(true);
    setLoadingType("register");
    setErrorMessage(null);
    setIsEmailDuplicate(false);
    let isNavigating = false;

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, confirmPassword, termsAccepted, callbackUrl }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        if (res.status === 409 || data.code === "EMAIL_ALREADY_EXISTS") {
          setIsEmailDuplicate(true);
          setErrorMessage(dict.auth.emailExistsError);
        } else {
          setErrorMessage(data.error || dict.auth.validationErrors.registerFailed);
        }
        return;
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("orbitflow:auth-change"));
        window.dispatchEvent(new Event("scrollworld:auth-change"));
      }

      const verifyParams = new URLSearchParams();
      const registeredEmail = (data?.data?.email || data?.user?.email || email || "").trim();
      if (registeredEmail) verifyParams.set("email", registeredEmail);
      if (callbackUrl) verifyParams.set("callbackUrl", callbackUrl);
      const verifyDestination = `/verify-email?${verifyParams.toString()}`;

      const destination =
        data?.requiresEmailVerification || data?.user?.status === "PENDENTE"
          ? verifyDestination
          : sanitizeCallbackUrl(data.callbackUrl, verifyDestination);
      isNavigating = true;
      if (typeof window !== "undefined") {
        window.location.href = destination;
      } else {
        router.push(destination);
      }
    } catch {
      setErrorMessage(dict.auth.validationErrors.connectionError);
    } finally {
      if (!isNavigating) {
        setIsLoading(false);
        setLoadingType(null);
      }
    }
  };

  const checkAuthenticatedSession = useCallback(() => {
    sessionCheckAbortRef.current?.abort();
    const controller = new AbortController();
    sessionCheckAbortRef.current = controller;

    fetch("/api/auth/me", { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (
          isMountedRef.current &&
          !controller.signal.aborted &&
          data?.authenticated &&
          data?.user
        ) {
          router.replace(callbackUrl);
        }
      })
      .catch(() => {});
  }, [callbackUrl, router]);

  const handleSocialLogin = useSocialAuthNavigation({
    isLoading,
    loadingType,
    callbackUrl,
    setIsLoading,
    setLoadingType,
    setErrorMessage,
    onBFCacheRestore: checkAuthenticatedSession,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    if (!name.trim()) return setErrorMessage(dict.auth.validationErrors.missingName);
    if (!email.trim()) return setErrorMessage(dict.auth.validationErrors.missingEmail);
    if (password.length < 8) return setErrorMessage(dict.auth.validationErrors.passwordMinLength);
    if (!passwordAnalysis.hasLetter || !passwordAnalysis.hasNumber) {
      return setErrorMessage(dict.auth.validationErrors.passwordRequirements);
    }
    if (passwordAnalysis.hasWeakPattern && passwordAnalysis.weakWarning) {
      return setErrorMessage(passwordAnalysis.weakWarning);
    }
    if (password !== confirmPassword) {
      return setErrorMessage(dict.auth.validationErrors.passwordMismatch);
    }
    if (!termsAccepted) {
      return setErrorMessage(dict.auth.validationErrors.termsRequired);
    }
    executeRegistration();
  };

  return (
    <div className="relative min-h-[calc(100vh-3.5rem)] flex items-center justify-center p-4 sm:p-6 overflow-hidden">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[620px] h-[380px] bg-gradient-to-tr from-[#0071e3]/15 to-purple-500/10 dark:from-[#0071e3]/20 dark:to-purple-500/15 rounded-full blur-[110px] pointer-events-none -z-10" />

      <div className="w-full max-w-md mx-auto my-6">
        <div className="mb-4 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-1.5 text-xs text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white transition-colors">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{dict.auth.backToHome}</span>
          </Link>
        </div>

        <div className="relative rounded-3xl border border-black/[0.08] dark:border-white/[0.1] bg-white/80 dark:bg-[#121214]/85 backdrop-blur-2xl shadow-2xl p-6 sm:p-8">
          <div className="mb-5 flex items-center justify-center">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-emerald-500/10 to-[#0071e3]/10 border border-emerald-500/20 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              <Gift className="h-3.5 w-3.5" />
              <span>{dict.auth.welcomeBonusBadge}</span>
            </div>
          </div>

          <div className="text-center mb-6">
            <div className="mx-auto mb-3 inline-flex">
              <OrbitFlowIcon size={44} surface="squircle" className="shadow-lg shadow-[#2997ff]/25" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
              {dict.auth.registerTitle}
            </h1>
            <p className="text-xs sm:text-[13px] text-[#6e6e73] dark:text-[#86868b] mt-1">
              {dict.auth.registerSubtitle}
            </p>
          </div>

          <SocialAuthButtons
            isLoading={isLoading}
            loadingType={loadingType}
            onSocialLogin={handleSocialLogin}
            dividerLabel={dict.auth.orWithEmail}
          />

          {errorMessage && (
            <div role="alert" className={`mb-4 rounded-xl border p-3 text-xs flex flex-col gap-2 ${isEmailDuplicate ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300" : "border-red-500/20 bg-red-500/10 text-red-600 dark:text-red-400"}`}>
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
              {isEmailDuplicate && (
                <div className="pt-1 flex items-center justify-end">
                  <Link href={`/login?email=${encodeURIComponent(email)}&callbackUrl=${encodeURIComponent(callbackUrl)}`} className="inline-flex items-center gap-1 font-semibold text-xs text-[#0071e3] dark:text-[#2997ff] hover:underline">
                    <span>{dict.auth.signInLink}</span>
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="register-name" className="block text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7] mb-1.5">
                {dict.auth.nameLabel}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#86868b]">
                  <User className="h-4 w-4" />
                </div>
                <input id="register-name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={dict.auth.namePlaceholder} required autoComplete="name" className={INPUT_CLASS} />
              </div>
            </div>

            <div>
              <label htmlFor="register-email" className="block text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7] mb-1.5">
                {dict.auth.emailLabel}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#86868b]">
                  <Mail className="h-4 w-4" />
                </div>
                <input id="register-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={dict.auth.emailPlaceholder} required autoComplete="email" className={INPUT_CLASS} />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="register-password" className="text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {dict.auth.passwordLabel}
                </label>
                {passwordStrengthLabel && (
                  <span className={`text-[11px] font-semibold ${passwordStrengthLabel.color}`}>
                    {passwordStrengthLabel.label}
                  </span>
                )}
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#86868b]">
                  <Lock className="h-4 w-4" />
                </div>
                <input id="register-password" type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={dict.auth.passwordPlaceholder} required autoComplete="new-password" className={`${INPUT_CLASS} pr-9`} />
                <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? dict.auth.hidePassword : dict.auth.showPassword} className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white cursor-pointer">
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
              <PasswordStrengthMeter password={password} passwordAnalysis={passwordAnalysis} passwordStrengthLabel={passwordStrengthLabel} t={t} />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {dict.auth.confirmPasswordLabel}
                </label>
                {confirmPassword && (
                  <span className={`text-[11px] font-medium flex items-center gap-1 ${passwordsMatch ? "text-emerald-700 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>
                    {passwordsMatch ? <><CheckCircle2 className="h-3 w-3" /><span>{dict.auth.passwordMatch.matched}</span></> : <span>{dict.auth.passwordMatch.mismatch}</span>}
                  </span>
                )}
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#86868b]">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <input
                  type={showConfirmPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={dict.auth.confirmPasswordPlaceholder}
                  required
                  autoComplete="new-password"
                  className={`w-full pl-9 pr-9 py-2 rounded-xl text-xs bg-black/[0.02] dark:bg-white/[0.04] border ${confirmPassword && !passwordsMatch ? "border-red-500/50 focus:border-red-500 focus:ring-red-500/20" : "border-black/[0.08] dark:border-white/[0.1] focus:border-[#0071e3] focus:ring-[#0071e3]/20"} focus:ring-2 focus:outline-none transition-all placeholder:text-[#86868b]/60 text-[#1d1d1f] dark:text-white`}
                />
                <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} aria-label={showConfirmPassword ? dict.auth.hideConfirmPassword : dict.auth.showConfirmPassword} className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white cursor-pointer">
                  {showConfirmPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            <div className="pt-1">
              <div className="flex items-start gap-2.5 text-xs text-[#6e6e73] dark:text-[#86868b]">
                <input
                  id="register-terms"
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  required
                  className="mt-0.5 h-4 w-4 rounded border-black/[0.2] dark:border-white/[0.2] text-[#0071e3] focus:ring-[#0071e3]/30 cursor-pointer shrink-0"
                />
                <span className="leading-relaxed">
                  <label htmlFor="register-terms" className="cursor-pointer">
                    {dict.auth.termsAcceptPrefix}
                  </label>{" "}
                  <LegalHyperlink tab="terms">{dict.auth.terms}</LegalHyperlink>{" "}
                  <label htmlFor="register-terms" className="cursor-pointer">
                    {dict.auth.termsAcceptAnd}
                  </label>{" "}
                  <LegalHyperlink tab="privacy">{dict.auth.privacy}</LegalHyperlink>
                  {dict.auth.termsAcceptSuffix}
                </span>
              </div>
            </div>

            <button type="submit" disabled={isLoading || !termsAccepted} className="w-full mt-3 apple-button-primary h-10 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-[#0071e3]/25 disabled:opacity-50 disabled:cursor-not-allowed">
              {isLoading && loadingType === "register" ? <Loader2 className="h-4 w-4 animate-spin" /> : <><span>{dict.auth.signUpButton}</span><ArrowRight className="h-3.5 w-3.5" /></>}
            </button>
          </form>

          <div className="mt-5 text-center">
            <p className="text-xs text-[#6e6e73] dark:text-[#86868b]">
              {dict.auth.alreadyHaveAccount}{" "}
              <Link href={callbackUrl && callbackUrl !== "/studio" ? `/login?callbackUrl=${encodeURIComponent(callbackUrl)}` : "/login"} className="font-medium text-[#0071e3] dark:text-[#2997ff] hover:underline transition-colors">
                {dict.auth.signInLink}
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function RegisterLoadingState() {
  const { dict } = useTranslation();
  return (
    <div className="min-h-[calc(100vh-3.5rem)] flex items-center justify-center">
      <div className="flex flex-col items-center gap-3" role="status" aria-label={dict.auth.loadingPortal}>
        <Loader2 className="h-6 w-6 animate-spin text-[#0071e3]" />
        <span className="text-xs text-[#6e6e73] dark:text-[#86868b]">
          {dict.auth.loadingPortal}
        </span>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<RegisterLoadingState />}>
      <RegisterForm />
    </Suspense>
  );
}
