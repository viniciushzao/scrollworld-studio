"use client";

import React, { useEffect, useRef, useState } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";

export const CONSENT_STORAGE_KEY = "orbitflow_ad_consent";
export const CONSENT_PENDING_SYNC_KEY = "orbitflow_ad_consent_pending_sync";
export const AGE_BAND_STORAGE_KEY = "orbitflow_age_band";

interface ConsentStatusResponse {
  authenticated?: boolean;
  ageBand?: string | null;
  analyticsGranted?: boolean;
}

/**
 * Dual-lock gate for behavioral ad-tech SDKs (Meta Pixel & Google Tag):
 * 1. Requires explicit consent (`orbitflow_ad_consent === "granted"`).
 * 2. Strictly blocks sessions under 18 or without server-verified adult age band
 *    per ECA Digital (Lei nº 15.211/2025, Arts. 22 & 26).
 */
export function shouldLoadAdTechScripts(
  consentValue: string | null,
  ageBand: string | null
): boolean {
  return consentValue === "granted" && ageBand === "ADULT";
}

function applyTrackerConsentState(
  granted: boolean,
  googleTagId?: string
): void {
  if (typeof window === "undefined") return;
  const win = window as unknown as Record<string, unknown>;

  if (googleTagId) {
    win[`ga-disable-${googleTagId}`] = !granted;
  }

  if (typeof win.gtag === "function") {
    try {
      (win.gtag as (...args: unknown[]) => void)("consent", "update", {
        analytics_storage: granted ? "granted" : "denied",
        ad_storage: granted ? "granted" : "denied",
      });
    } catch {}
  }

  if (typeof win.fbq === "function") {
    try {
      (win.fbq as (...args: unknown[]) => void)(
        "consent",
        granted ? "grant" : "revoke"
      );
    } catch {}
  }

  if (!granted && Array.isArray(win.dataLayer)) {
    // Mutate in-place so gtag/js preserves its closure reference to window.dataLayer
    win.dataLayer.length = 0;
  }

  if (!granted && typeof document !== "undefined") {
    const trackerPrefixes = ["_ga", "_gid", "_fbp", "_fbc"];
    const cookies = document.cookie ? document.cookie.split(";") : [];
    for (const rawCookie of cookies) {
      const name = rawCookie.split("=")[0]?.trim();
      if (!name) continue;
      if (trackerPrefixes.some((p) => name === p || name.startsWith(`${p}_`))) {
        document.cookie = `${name}=; Max-Age=0; path=/; SameSite=Lax`;
      }
    }
  }
}

export function TrackingScripts() {
  const metaPixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim();
  const googleTagId = process.env.NEXT_PUBLIC_GOOGLE_TAG_ID?.trim();
  const pathname = usePathname();
  const [allowed, setAllowed] = useState(false);
  const wasAllowedRef = useRef(false);
  const requestSeqRef = useRef(0);
  const syncInFlightRef = useRef(false);
  const lastTrackedPathRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    let abortCtrl: AbortController | null = null;

    const evaluate = async () => {
      const seq = ++requestSeqRef.current;
      abortCtrl?.abort();
      abortCtrl = new AbortController();
      const { signal } = abortCtrl;

      try {
        const localConsent = localStorage.getItem(CONSENT_STORAGE_KEY);
        const pendingSync = localStorage.getItem(CONSENT_PENDING_SYNC_KEY);

        const res = await fetch("/api/consent", {
          cache: "no-store",
          credentials: "include",
          signal,
        });
        if (!res.ok) {
          if (active && seq === requestSeqRef.current) setAllowed(false);
          return;
        }
        let status = (await res.json()) as ConsentStatusResponse;

        if (
          status.authenticated &&
          (pendingSync === "granted" || pendingSync === "denied") &&
          !syncInFlightRef.current
        ) {
          if (pendingSync === "granted" && status.ageBand !== "ADULT") {
            localStorage.removeItem(CONSENT_PENDING_SYNC_KEY);
          } else {
            syncInFlightRef.current = true;
            try {
              const syncEndpoint =
                pendingSync === "granted" ? "/api/consent" : "/api/consent/revoke";
              const syncRes = await fetch(syncEndpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                signal,
                body: JSON.stringify({
                  purpose: "analytics_cookies",
                  channel: "COOKIE_BANNER",
                  ...(pendingSync === "granted" ? { policyVersion: "v1.1" } : {}),
                }),
              }).catch(() => null);

              if (syncRes?.ok || syncRes?.status === 403) {
                localStorage.removeItem(CONSENT_PENDING_SYNC_KEY);
              }
              if (syncRes?.ok) {
                status = {
                  ...status,
                  analyticsGranted: pendingSync === "granted" && status.ageBand === "ADULT",
                };
              }
            } finally {
              syncInFlightRef.current = false;
            }
          }
        }

        if (localConsent !== "granted") {
          if (active && seq === requestSeqRef.current) setAllowed(false);
          return;
        }

        const serverApproved = Boolean(
          status.authenticated &&
            status.analyticsGranted &&
            status.ageBand === "ADULT"
        );
        if (active && seq === requestSeqRef.current) {
          setAllowed(
            shouldLoadAdTechScripts(localConsent, serverApproved ? "ADULT" : null)
          );
        }
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        if (active && seq === requestSeqRef.current) setAllowed(false);
      }
    };

    void evaluate();
    const onConsentChange = () => {
      void evaluate();
    };
    window.addEventListener("orbitflow:consent-change", onConsentChange);
    window.addEventListener("orbitflow:auth-change", onConsentChange);
    window.addEventListener("storage", onConsentChange);
    return () => {
      active = false;
      abortCtrl?.abort();
      window.removeEventListener("orbitflow:consent-change", onConsentChange);
      window.removeEventListener("orbitflow:auth-change", onConsentChange);
      window.removeEventListener("storage", onConsentChange);
    };
  }, []);

  useEffect(() => {
    if (allowed) {
      applyTrackerConsentState(true, googleTagId);
    } else if (wasAllowedRef.current) {
      applyTrackerConsentState(false, googleTagId);
      lastTrackedPathRef.current = null;
    }
    wasAllowedRef.current = allowed;
  }, [allowed, googleTagId]);

  useEffect(() => {
    if (!allowed || !pathname) return;
    if (lastTrackedPathRef.current === null) {
      lastTrackedPathRef.current = pathname;
      return;
    }
    if (lastTrackedPathRef.current === pathname) return;
    lastTrackedPathRef.current = pathname;

    const win = window as unknown as Record<string, unknown>;
    if (googleTagId && typeof win.gtag === "function") {
      try {
        (win.gtag as (...args: unknown[]) => void)("config", googleTagId, {
          page_path: pathname,
        });
      } catch {}
    }
    if (metaPixelId && typeof win.fbq === "function") {
      try {
        (win.fbq as (...args: unknown[]) => void)("track", "PageView");
      } catch {}
    }
  }, [allowed, pathname, googleTagId, metaPixelId]);

  if (!allowed) {
    return null;
  }

  return (
    <>
      {metaPixelId && (
        <>
          <Script
            id="meta-pixel-init"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `
                !function(f,b,e,v,n,t,s)
                {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
                n.callMethod.apply(n,arguments):n.queue.push(arguments)};
                if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
                n.queue=[];t=b.createElement(e);t.async=!0;
                t.src=v;s=b.getElementsByTagName(e)[0];
                s.parentNode.insertBefore(t,s)}(window, document,'script',
                'https://connect.facebook.net/en_US/fbevents.js');
                fbq('init', '${metaPixelId}');
                fbq('track', 'PageView');
              `,
            }}
          />
          <noscript>
            <img
              height="1"
              width="1"
              style={{ display: "none" }}
              src={`https://www.facebook.com/tr?id=${metaPixelId}&ev=PageView&noscript=1`}
              alt=""
            />
          </noscript>
        </>
      )}

      {googleTagId && (
        <>
          <Script
            id="google-tag-loader"
            strategy="afterInteractive"
            src={`https://www.googletagmanager.com/gtag/js?id=${googleTagId}`}
          />
          <Script
            id="google-tag-init"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `
                window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                gtag('js', new Date());
                gtag('config', '${googleTagId}', {
                  page_path: window.location.pathname,
                });
              `,
            }}
          />
        </>
      )}
    </>
  );
}
