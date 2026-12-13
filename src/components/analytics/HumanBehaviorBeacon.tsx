"use client";

import { useEffect } from "react";

interface FlushOptions {
  isPageHide?: boolean;
  passiveLoad?: boolean;
}

export function HumanBehaviorBeacon() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const startMs = Date.now();
    let pointerMoves = 0;
    let scrollEvents = 0;
    let trustedEvents = 0;
    let sent = false;

    const flush = (opts: FlushOptions = {}) => {
      if (sent) return;
      const dwellMs = Math.max(0, Date.now() - startMs);
      if (trustedEvents === 0 && !navigator.webdriver && !opts.passiveLoad) return;
      sent = true;

      const payload = JSON.stringify({
        webdriver: Boolean(navigator.webdriver),
        pointerMoves,
        scrollEvents,
        trustedEvents,
        dwellMs,
        viewportWidth: window.innerWidth || 0,
        viewportHeight: window.innerHeight || 0,
        visibilityState: document.visibilityState || "visible",
        isPageHide: Boolean(opts.isPageHide),
        passiveLoad: Boolean(opts.passiveLoad),
      });

      if (typeof navigator.sendBeacon === "function") {
        const blob = new Blob([payload], { type: "application/json" });
        navigator.sendBeacon("/api/security/bot-beacon", blob);
      } else {
        fetch("/api/security/bot-beacon", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      }
    };

    const maybeQuickFlush = () => {
      if (!sent && trustedEvents >= 1 && Date.now() - startMs >= 250) {
        flush();
      }
    };

    const onPointerOrKey = (e: Event) => {
      pointerMoves += 1;
      if (e.isTrusted) trustedEvents += 1;
      maybeQuickFlush();
    };

    const onScroll = (e: Event) => {
      scrollEvents += 1;
      if (e.isTrusted) trustedEvents += 1;
      maybeQuickFlush();
    };

    const onPageHide = () => {
      flush({ isPageHide: true });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flush();
      }
    };

    window.addEventListener("pointermove", onPointerOrKey, { passive: true });
    window.addEventListener("pointerdown", onPointerOrKey, { passive: true });
    window.addEventListener("touchstart", onPointerOrKey, { passive: true });
    window.addEventListener("keydown", onPointerOrKey, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", onPageHide, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);

    const fallbackTimer = window.setTimeout(() => {
      if (sent) return;
      if (trustedEvents >= 1 || navigator.webdriver) {
        flush();
        return;
      }
      if (
        !navigator.webdriver &&
        window.innerWidth > 0 &&
        window.innerHeight > 0 &&
        document.visibilityState === "visible"
      ) {
        flush({ passiveLoad: true });
      }
    }, 2500);

    return () => {
      window.clearTimeout(fallbackTimer);
      window.removeEventListener("pointermove", onPointerOrKey);
      window.removeEventListener("pointerdown", onPointerOrKey);
      window.removeEventListener("touchstart", onPointerOrKey);
      window.removeEventListener("keydown", onPointerOrKey);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return null;
}
