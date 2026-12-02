"use client";

import React, { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { LegalHyperlink } from "@/components/legal/LegalModalContext";
import { useTranslation } from "@/lib/i18n/context";
import {
  CONSENT_STORAGE_KEY,
  CONSENT_PENDING_SYNC_KEY,
} from "@/components/analytics/TrackingScripts";

export function ConsentBanner() {
  const { locale } = useTranslation();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const syncVisibility = () => {
      try {
        const saved = localStorage.getItem(CONSENT_STORAGE_KEY);
        setVisible(!saved);
      } catch {
        setVisible(false);
      }
    };
    syncVisibility();
    window.addEventListener("orbitflow:auth-change", syncVisibility);
    window.addEventListener("orbitflow:consent-change", syncVisibility);
    window.addEventListener("storage", syncVisibility);
    return () => {
      window.removeEventListener("orbitflow:auth-change", syncVisibility);
      window.removeEventListener("orbitflow:consent-change", syncVisibility);
      window.removeEventListener("storage", syncVisibility);
    };
  }, []);

  const handleDecision = (decision: "granted" | "denied") => {
    try {
      localStorage.setItem(CONSENT_STORAGE_KEY, decision);
      localStorage.setItem(CONSENT_PENDING_SYNC_KEY, decision);
      window.dispatchEvent(new Event("orbitflow:consent-change"));
    } catch {}

    setVisible(false);
  };

  if (!visible) return null;

  const copy =
    locale === "en"
      ? {
          title: "Privacy & Cookie Preferences",
          desc: "Essential session cookies keep your account secure. Optional analytics cookies require your explicit consent.",
          reject: "Reject Non-Essential",
          accept: "Accept Optional",
          policy: "Privacy Policy",
        }
      : locale === "zh-CN"
        ? {
            title: "隐私与 Cookie 偏好设置",
            desc: "必要会话 Cookie 用于保障账户安全。可选分析 Cookie 需经您明确同意后启用。",
            reject: "仅使用必要 Cookie",
            accept: "同意可选 Cookie",
            policy: "隐私政策",
          }
        : {
            title: "Privacidade e Preferências de Cookies",
            desc: "Cookies essenciais garantem segurança da sessão. Cookies opcionais de análise só iniciam após seu aceite.",
            reject: "Rejeitar Não Essenciais",
            accept: "Aceitar Opcionais",
            policy: "Política de Privacidade",
          };

  const symmetricButtonClass =
    "flex-1 min-w-[130px] h-9 px-3 rounded-xl border border-black/[0.18] dark:border-white/[0.22] bg-black/[0.04] dark:bg-white/[0.08] hover:bg-black/[0.08] dark:hover:bg-white/[0.14] text-[11px] font-semibold text-[#1d1d1f] dark:text-white cursor-pointer transition-colors";

  return (
    <aside
      aria-label={copy.title}
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-md z-40 rounded-2xl border border-black/[0.1] dark:border-white/[0.12] bg-white/95 dark:bg-[#121214]/95 backdrop-blur-2xl p-4 shadow-2xl text-xs text-[#1d1d1f] dark:text-[#f5f5f7]"
    >
      <div className="flex items-start gap-2.5">
        <ShieldCheck className="h-4 w-4 text-[#0071e3] dark:text-[#00f3ff] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-2.5">
          <p className="font-semibold text-[#1d1d1f] dark:text-white">{copy.title}</p>
          <p className="text-[11px] leading-relaxed text-[#515154] dark:text-[#b4b4bb]">
            {copy.desc}{" "}
            <LegalHyperlink tab="privacy">{copy.policy}</LegalHyperlink>.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => handleDecision("denied")}
              className={symmetricButtonClass}
            >
              {copy.reject}
            </button>
            <button
              type="button"
              onClick={() => handleDecision("granted")}
              className={symmetricButtonClass}
            >
              {copy.accept}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
