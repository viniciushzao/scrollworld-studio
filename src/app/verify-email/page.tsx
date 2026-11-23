"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useTranslation } from "@/lib/i18n/context";
import { sanitizeCallbackUrl } from "@/lib/security/auth";
import { EmailVerificationForm } from "@/components/auth/EmailVerificationForm";

interface AuthMeResponse {
  authenticated: boolean;
  user?: {
    id?: string;
    name?: string;
    email?: string;
    role?: string;
  } | null;
}

function VerifyEmailPageContent() {
  const { dict } = useTranslation();
  const searchParams = useSearchParams();

  const paramEmail = searchParams.get("email") || "";
  const rawCallbackUrl = searchParams.get("callbackUrl");
  const callbackUrl = sanitizeCallbackUrl(rawCallbackUrl, "/studio");

  const [resolvedEmail, setResolvedEmail] = useState<string>(paramEmail);

  useEffect(() => {
    if (paramEmail) {
      setResolvedEmail(paramEmail);
      return;
    }

    let isMounted = true;
    async function loadSessionEmail() {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (!res.ok) return;
        const data: AuthMeResponse = await res.json();
        if (isMounted && data.authenticated && data.user?.email) {
          setResolvedEmail(data.user.email);
        }
      } catch {
        // Ignore session fetch failure; user can still type email manually
      }
    }

    void loadSessionEmail();
    return () => {
      isMounted = false;
    };
  }, [paramEmail]);

  return (
    <div className="relative min-h-[calc(100vh-3.5rem)] flex items-center justify-center p-4 sm:p-6 overflow-hidden">
      {/* Ambient background glows */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[620px] h-[380px] bg-gradient-to-tr from-[#2997ff]/20 via-[#00f3ff]/12 to-[#e2e2e8]/10 rounded-full blur-[110px] pointer-events-none -z-10" />

      <div className="w-full max-w-md mx-auto my-6">
        {/* Top bar: Back link */}
        <div className="mb-4 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-[#6e6e73] dark:text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{dict.auth.backToHome}</span>
          </Link>
        </div>

        <EmailVerificationForm
          initialEmail={resolvedEmail}
          callbackUrl={callbackUrl}
        />
      </div>
    </div>
  );
}

function VerifyEmailLoadingState() {
  const { dict } = useTranslation();
  return (
    <div className="min-h-[calc(100vh-3.5rem)] flex items-center justify-center">
      <div className="flex flex-col items-center gap-3" role="status" aria-label={dict.verifyEmail.loadingState}>
        <Loader2 className="h-6 w-6 animate-spin text-[#0071e3]" />
        <span className="text-xs text-[#6e6e73] dark:text-[#86868b]">
          {dict.verifyEmail.loadingState}
        </span>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<VerifyEmailLoadingState />}>
      <VerifyEmailPageContent />
    </Suspense>
  );
}
