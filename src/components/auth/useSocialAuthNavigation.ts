"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  createSocialAuthRecoveryController,
  type SocialAuthProvider,
} from "./social-auth-recovery";

interface UseSocialAuthNavigationOptions {
  isLoading: boolean;
  loadingType: string | null;
  callbackUrl: string;
  setIsLoading: (loading: boolean) => void;
  setLoadingType: (loadingType: string | null) => void;
  setErrorMessage: (message: string | null) => void;
  onBFCacheRestore?: () => void;
}

export function useSocialAuthNavigation({
  isLoading,
  loadingType,
  callbackUrl,
  setIsLoading,
  setLoadingType,
  setErrorMessage,
  onBFCacheRestore,
}: UseSocialAuthNavigationOptions): (provider: SocialAuthProvider) => void {
  const isLoadingRef = useRef(isLoading);
  const loadingTypeRef = useRef<string | null>(loadingType);
  const startedAtRef = useRef<number | null>(null);
  const onBFCacheRestoreRef = useRef(onBFCacheRestore);
  const setIsLoadingRef = useRef(setIsLoading);
  const setLoadingTypeRef = useRef(setLoadingType);
  const setErrorMessageRef = useRef(setErrorMessage);

  isLoadingRef.current = isLoading;
  loadingTypeRef.current = loadingType;
  onBFCacheRestoreRef.current = onBFCacheRestore;
  setIsLoadingRef.current = setIsLoading;
  setLoadingTypeRef.current = setLoadingType;
  setErrorMessageRef.current = setErrorMessage;

  const controller = useMemo(
    () =>
      createSocialAuthRecoveryController({
        getState: () => ({
          isLoading: isLoadingRef.current,
          loadingType: loadingTypeRef.current,
          startedAtMs: startedAtRef.current,
        }),
        setState: (patch) => {
          if (patch.startedAtMs !== undefined) {
            startedAtRef.current = patch.startedAtMs;
          }
          if (patch.isLoading !== undefined) {
            isLoadingRef.current = patch.isLoading;
            setIsLoadingRef.current(patch.isLoading);
          }
          if (patch.loadingType !== undefined) {
            loadingTypeRef.current = patch.loadingType;
            setLoadingTypeRef.current(patch.loadingType);
          }
          if (patch.errorMessage !== undefined) {
            setErrorMessageRef.current(patch.errorMessage);
          }
        },
        navigateTo: (url) => {
          if (typeof window !== "undefined") {
            window.location.assign(url);
          }
        },
        onBFCacheRestore: () => {
          onBFCacheRestoreRef.current?.();
        },
      }),
    []
  );

  useEffect(() => {
    if (typeof window === "undefined") return;

    const onPageShow = (event: PageTransitionEvent) => {
      controller.handlePageShow(event.persisted);
    };
    const onVisibilityChange = () => {
      controller.handleVisibilityChange(document.visibilityState);
    };
    const onFocus = () => {
      controller.handleFocus();
    };
    const onPopState = () => {
      controller.handlePopState();
    };

    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("focus", onFocus);
    window.addEventListener("popstate", onPopState);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("popstate", onPopState);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      controller.dispose();
    };
  }, [controller]);

  return useCallback(
    (provider: SocialAuthProvider) => {
      controller.start(provider, callbackUrl);
    },
    [callbackUrl, controller]
  );
}
