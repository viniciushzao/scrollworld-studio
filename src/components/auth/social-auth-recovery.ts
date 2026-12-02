/**
 * Social OAuth Navigation & Browser History Recovery Helpers
 *
 * Resets social OAuth loading/disabled state when the user navigates back
 * from Google/GitHub via browser BFCache (`pageshow`), returns tab focus,
 * pops history (`popstate`), or aborts navigation (`Esc` / Stop / timeout).
 */

export type SocialAuthProvider = "google" | "github";

export const SOCIAL_AUTH_TIMINGS = {
  SAFETY_RESET_TIMEOUT_MS: 15_000,
  VISIBILITY_RETURN_THRESHOLD_MS: 350,
  FOCUS_RETURN_THRESHOLD_MS: 1_200,
} as const;

export function isSocialLoadingType(loadingType: string | null): boolean {
  return loadingType === "social_google" || loadingType === "social_github";
}

export function buildOAuthEntryUrl(
  provider: SocialAuthProvider,
  callbackUrl: string
): string {
  return `/api/auth/oauth/${provider}?callbackUrl=${encodeURIComponent(callbackUrl)}`;
}

export interface SocialAuthRecoveryState {
  isLoading: boolean;
  loadingType: string | null;
  startedAtMs: number | null;
}

export interface SocialAuthRecoveryCallbacks {
  getState: () => SocialAuthRecoveryState;
  setState: (patch: {
    isLoading?: boolean;
    loadingType?: string | null;
    startedAtMs?: number | null;
    errorMessage?: string | null;
  }) => void;
  navigateTo: (url: string) => void;
  onBFCacheRestore?: () => void;
  now?: () => number;
  scheduleTimeout?: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearScheduledTimeout?: (id: ReturnType<typeof setTimeout>) => void;
}

export interface SocialAuthRecoveryController {
  start: (provider: SocialAuthProvider, callbackUrl: string) => boolean;
  resetIfSocial: () => boolean;
  handlePageShow: (persisted: boolean) => void;
  handleVisibilityChange: (visibilityState: DocumentVisibilityState) => void;
  handleFocus: () => void;
  handlePopState: () => void;
  dispose: () => void;
}

export function createSocialAuthRecoveryController(
  callbacks: SocialAuthRecoveryCallbacks
): SocialAuthRecoveryController {
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;

  const getNow = callbacks.now ?? (() => Date.now());
  const setTimer = callbacks.scheduleTimeout ?? ((cb, ms) => setTimeout(cb, ms));
  const stopTimer = callbacks.clearScheduledTimeout ?? ((id) => clearTimeout(id));

  const clearPendingTimer = () => {
    if (pendingTimer !== null) {
      stopTimer(pendingTimer);
      pendingTimer = null;
    }
  };

  const resetIfSocial = (): boolean => {
    clearPendingTimer();
    const current = callbacks.getState();
    const wasSocial = isSocialLoadingType(current.loadingType);
    if (!wasSocial && current.startedAtMs === null) {
      return false;
    }
    callbacks.setState({
      startedAtMs: null,
      ...(wasSocial ? { isLoading: false, loadingType: null } : {}),
    });
    return wasSocial;
  };

  return {
    start(provider: SocialAuthProvider, callbackUrl: string): boolean {
      const current = callbacks.getState();
      if (current.isLoading) {
        return false;
      }

      clearPendingTimer();
      const startedAt = getNow();
      callbacks.setState({
        isLoading: true,
        loadingType: `social_${provider}`,
        startedAtMs: startedAt,
        errorMessage: null,
      });

      pendingTimer = setTimer(() => {
        if (callbacks.getState().startedAtMs === startedAt) {
          resetIfSocial();
        }
      }, SOCIAL_AUTH_TIMINGS.SAFETY_RESET_TIMEOUT_MS);

      try {
        callbacks.navigateTo(buildOAuthEntryUrl(provider, callbackUrl));
        return true;
      } catch {
        resetIfSocial();
        return false;
      }
    },

    resetIfSocial,

    handlePageShow(persisted: boolean): void {
      const { startedAtMs } = callbacks.getState();
      if (
        persisted ||
        (startedAtMs !== null &&
          getNow() - startedAtMs >= SOCIAL_AUTH_TIMINGS.VISIBILITY_RETURN_THRESHOLD_MS)
      ) {
        resetIfSocial();
      }
      if (persisted && callbacks.onBFCacheRestore) {
        callbacks.onBFCacheRestore();
      }
    },

    handleVisibilityChange(visibilityState: DocumentVisibilityState): void {
      if (visibilityState !== "visible") return;
      const { startedAtMs, loadingType } = callbacks.getState();
      if (
        isSocialLoadingType(loadingType) &&
        startedAtMs !== null &&
        getNow() - startedAtMs >= SOCIAL_AUTH_TIMINGS.VISIBILITY_RETURN_THRESHOLD_MS
      ) {
        resetIfSocial();
      }
    },

    handleFocus(): void {
      const { startedAtMs, loadingType } = callbacks.getState();
      if (
        isSocialLoadingType(loadingType) &&
        startedAtMs !== null &&
        getNow() - startedAtMs >= SOCIAL_AUTH_TIMINGS.FOCUS_RETURN_THRESHOLD_MS
      ) {
        resetIfSocial();
      }
    },

    handlePopState(): void {
      resetIfSocial();
    },

    dispose(): void {
      clearPendingTimer();
    },
  };
}
