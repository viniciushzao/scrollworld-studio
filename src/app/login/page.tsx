"use client";

import React, { useState, useEffect, useCallback, useRef, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Mail,
  Lock,
  ArrowRight,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  ArrowLeft,
} from "lucide-react";
import { OrbitFlowIcon } from "@/components/brand/OrbitFlowLogo";
import { useTranslation } from "@/lib/i18n/context";
import { sanitizeCallbackUrl } from "@/lib/security/auth";
import { parseOAuthErrorMessage } from "@/components/auth/password-strength";
import { SocialAuthButtons } from "@/components/auth/SocialAuthButtons";
import { useSocialAuthNavigation } from "@/components/auth/useSocialAuthNavigation";
import { LegalHyperlink } from "@/components/legal/LegalModalContext";

function LoginForm() {
  const { t, dict } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawCallbackUrl = searchParams.get("callbackUrl");
  const callbackUrl = sanitizeCallbackUrl(rawCallbackUrl, "/studio");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingType, setLoadingType] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const isMountedRef = useRef(true);
  const sessionCheckAbortRef = useRef<AbortController | null>(null);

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

  useEffect(() => {
    isMountedRef.current = true;
    checkAuthenticatedSession();
    return () => {
      isMountedRef.current = false;
      sessionCheckAbortRef.current?.abort();
    };
  }, [checkAuthenticatedSession]);

  useEffect(() => {
    const parsedError = parseOAuthErrorMessage(
      searchParams.get("error"),
      searchParams.get("provider"),
      t
    );
    if (parsedError) {
      setErrorMessage(parsedError);
    }
  }, [searchParams, t]);

  const executeCredentialsLogin = async () => {
    setIsLoading(true);
    setLoadingType("credentials");
    setErrorMessage(null);
    let isNavigating = false;

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "credentials",
          email,
          password,
          callbackUrl,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        if (data.code === "INVALID_CREDENTIALS") {
          setErrorMessage(dict.auth.validationErrors.invalidCredentials);
        } else if (data.code === "DEMO_MODE_DISABLED") {
          setErrorMessage(dict.auth.oauthErrors.demoDisabled);
        } else if (data.code === "MAGIC_LINK_DISABLED") {
          setErrorMessage(dict.auth.oauthErrors.magicLinkDisabled);
        } else {
          setErrorMessage(
            data.error || dict.auth.validationErrors.invalidCredentials
          );
        }
        return;
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("orbitflow:auth-change"));
        window.dispatchEvent(new Event("scrollworld:auth-change"));
      }

      const destination = sanitizeCallbackUrl(data.callbackUrl, "/studio");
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
    if (!email || !password) {
      setErrorMessage(dict.auth.validationErrors.missingEmailOrPassword);
      return;
    }
    executeCredentialsLogin();
  };

  return (
    <div className="relative min-h-[calc(100vh-3.5rem)] flex items-center justify-center p-4 sm:p-6 overflow-hidden">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[360px] bg-gradient-to-tr from-[#0071e3]/15 to-purple-500/10 dark:from-[#0071e3]/20 dark:to-purple-500/15 rounded-full blur-[100px] pointer-events-none -z-10" />

      <div className="w-full max-w-md mx-auto">
        <div className="mb-4 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{dict.auth.backToHome}</span>
          </Link>
        </div>

        <div className="relative rounded-3xl border border-black/[0.08] dark:border-white/[0.1] bg-white/80 dark:bg-[#121214]/85 backdrop-blur-2xl shadow-2xl p-6 sm:p-8">
          <div className="text-center mb-6">
            <div className="mx-auto mb-3 inline-flex">
              <OrbitFlowIcon size={44} surface="squircle" className="shadow-lg shadow-[#2997ff]/25" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
              {dict.auth.title}
            </h1>
            <p className="text-xs sm:text-[13px] text-[#6e6e73] dark:text-[#86868b] mt-1">
              {dict.auth.subtitle}
            </p>
          </div>

          <SocialAuthButtons
            isLoading={isLoading}
            loadingType={loadingType}
            onSocialLogin={handleSocialLogin}
            dividerLabel={dict.auth.orWithEmail}
          />

          {errorMessage && (
            <div className="mb-4 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-400 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7] mb-1.5">
                {dict.auth.emailLabel}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#86868b]">
                  <Mail className="h-4 w-4" />
                </div>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={dict.auth.emailPlaceholder}
                  required
                  autoComplete="email"
                  className="w-full pl-9 pr-3 py-2 rounded-xl text-xs bg-black/[0.02] dark:bg-white/[0.04] border border-black/[0.08] dark:border-white/[0.1] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/20 focus:outline-none transition-all placeholder:text-[#86868b]/60 text-[#1d1d1f] dark:text-white"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {dict.auth.passwordLabel}
                </label>
                <span className="text-[11px] text-[#6e6e73] dark:text-[#86868b]">
                  {dict.auth.passwordHint}
                </span>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#86868b]">
                  <Lock className="h-4 w-4" />
                </div>
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={dict.auth.passwordPlaceholder}
                  required
                  autoComplete="current-password"
                  className="w-full pl-9 pr-9 py-2 rounded-xl text-xs bg-black/[0.02] dark:bg-white/[0.04] border border-black/[0.08] dark:border-white/[0.1] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/20 focus:outline-none transition-all placeholder:text-[#86868b]/60 text-[#1d1d1f] dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? dict.auth.hidePassword : dict.auth.showPassword}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full mt-2 apple-button-primary h-10 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-[#0071e3]/25 disabled:opacity-60"
            >
              {isLoading && loadingType === "credentials" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span>{dict.auth.signInStudio}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </form>

          <div className="mt-4 text-center">
            <p className="text-xs text-[#6e6e73] dark:text-[#86868b]">
              {dict.auth.dontHaveAccount}{" "}
              <Link
                href={(() => {
                  const params = new URLSearchParams();
                  if (email) params.set("email", email);
                  if (callbackUrl && callbackUrl !== "/studio") {
                    params.set("callbackUrl", callbackUrl);
                  }
                  const qs = params.toString();
                  return qs ? `/register?${qs}` : "/register";
                })()}
                className="font-medium text-[#0071e3] dark:text-[#2997ff] hover:underline transition-colors"
              >
                {dict.auth.createAccountFree}
              </Link>
            </p>
            <p className="mt-3 text-[11px] text-[#6e6e73] dark:text-[#86868b] leading-relaxed">
              {dict.auth.termsNoticeStart}{" "}
              <LegalHyperlink tab="terms">{dict.auth.terms}</LegalHyperlink>{" "}
              {dict.auth.andText}{" "}
              <LegalHyperlink tab="privacy">{dict.auth.privacy}</LegalHyperlink>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function LoginLoadingState() {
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

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginLoadingState />}>
      <LoginForm />
    </Suspense>
  );
}
