/**
 * Universal Frontend & Client-Side Telemetry Tracker
 * Provides first-party event tracking, anonymous session lifecycle management,
 * Do Not Track (DNT) compliance, and automatic PII scrubbing.
 */

import {
  AnalyticsClientConfig,
  AnalyticsEventName,
  TimeToFirstRenderPayload,
  WizardStepId,
  WizardStepMetadata,
} from "./types";
import { sanitizePII } from "./pii-sanitizer";
import { trackPaidAdConversion } from "./ad-trackers";

class AnalyticsTracker {
  private config: AnalyticsClientConfig;
  private currentUserId: string | null = null;
  private userTraits: Record<string, any> = {};
  private inMemorySessionId: string | null = null;
  private inMemoryAnonId: string | null = null;
  private recordedTtfrProjectIds = new Set<string>();

  constructor(config: AnalyticsClientConfig = {}) {
    this.config = {
      endpoint: "/api/analytics/events",
      respectDoNotTrack: true,
      debug: false,
      ...config,
    };
  }

  /**
   * Generates a random cryptographic or high-entropy UUID
   */
  private generateUUID(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  /**
   * Retrieves or creates a session ID valid for the current tab/window lifetime
   */
  public getSessionId(): string {
    if (typeof window === "undefined") {
      if (!this.inMemorySessionId) {
        this.inMemorySessionId = `sess_${this.generateUUID()}`;
      }
      return this.inMemorySessionId;
    }

    try {
      let sessId = window.sessionStorage.getItem("sw_analytics_session_id");
      if (!sessId) {
        sessId = `sess_${this.generateUUID()}`;
        window.sessionStorage.setItem("sw_analytics_session_id", sessId);
      }
      return sessId;
    } catch {
      if (!this.inMemorySessionId) {
        this.inMemorySessionId = `sess_${this.generateUUID()}`;
      }
      return this.inMemorySessionId;
    }
  }

  /**
   * Retrieves or creates a persistent anonymous visitor ID
   */
  public getAnonymousId(): string {
    if (typeof window === "undefined") {
      if (!this.inMemoryAnonId) {
        this.inMemoryAnonId = `anon_${this.generateUUID()}`;
      }
      return this.inMemoryAnonId;
    }

    try {
      let anonId = window.localStorage.getItem("sw_analytics_anon_id");
      if (!anonId) {
        anonId = `anon_${this.generateUUID()}`;
        window.localStorage.setItem("sw_analytics_anon_id", anonId);
      }
      return anonId;
    } catch {
      if (!this.inMemoryAnonId) {
        this.inMemoryAnonId = `anon_${this.generateUUID()}`;
      }
      return this.inMemoryAnonId;
    }
  }

  /**
   * Checks whether Do Not Track (DNT) is signaled by browser
   */
  public isDNTEnabled(): boolean {
    if (!this.config.respectDoNotTrack) return false;
    const globalObj = typeof window !== "undefined" ? window : globalThis;
    const rawVal =
      (globalObj as any).doNotTrack ||
      (typeof navigator !== "undefined" &&
        ((navigator as any).doNotTrack || (navigator as any).msDoNotTrack));
    return rawVal === "1" || rawVal === "yes";
  }

  /**
   * Associates telemetry with an identified user
   */
  public identify(userId: string, traits: Record<string, any> = {}): void {
    this.currentUserId = userId;
    this.userTraits = sanitizePII(traits);
  }

  /**
   * Clears identification upon logout
   */
  public reset(): void {
    this.currentUserId = null;
    this.userTraits = {};
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem("sw_analytics_session_id");
      } catch {
        // ignore
      }
    }
    this.inMemorySessionId = null;
    this.recordedTtfrProjectIds.clear();
  }

  /**
   * Core tracking pipeline
   */
  public async track(
    eventName: AnalyticsEventName | string,
    properties: Record<string, any> = {},
    projectId?: string | null
  ): Promise<boolean> {
    if (this.isDNTEnabled()) {
      return false;
    }

    const sessionId = this.getSessionId();
    const anonymousId = this.getAnonymousId();
    const sanitizedProps = sanitizePII({
      ...properties,
      ...this.userTraits,
      anonymousId,
      url: typeof window !== "undefined" ? window.location.pathname : undefined,
    });

    const payload = {
      eventName,
      projectId: projectId || properties?.projectId || null,
      userId: this.currentUserId,
      sessionId,
      properties: sanitizedProps,
      timestamp: new Date().toISOString(),
    };

    try {
      const endpoint = this.config.endpoint || "/api/analytics/events";
      
      // High-reliability delivery using sendBeacon during unload / abandonment
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.sendBeacon === "function" &&
        (eventName === "wizard_abandoned" || properties?._useBeacon)
      ) {
        try {
          const blob = new Blob([JSON.stringify(payload)], {
            type: "application/json",
          });
          const sent = navigator.sendBeacon(endpoint, blob);
          if (sent) return true;
        } catch {
          // Fall through to keepalive fetch
        }
      }

      // Dispatch via fetch with keepalive where supported
      if (typeof window !== "undefined" && typeof fetch === "function") {
        await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          keepalive: true,
        });
      }
      return true;
    } catch {
      // Non-blocking failure: telemetry never degrades core user experience
      return false;
    }
  }

  // =========================================================================
  // Product Funnel Convenience APIs
  // =========================================================================

  /**
   * Wizard Flow Started
   */
  public trackWizardStart(
    creationMode: "prompt" | "custom-images" = "prompt",
    metadata: Record<string, any> = {}
  ): Promise<boolean> {
    return this.track("wizard_started", {
      creationMode,
      ...metadata,
    });
  }

  /**
   * Wizard Step Viewed
   */
  public trackWizardStepView(
    step: WizardStepId,
    stepName: string,
    metadata: Record<string, any> = {}
  ): Promise<boolean> {
    return this.track("wizard_step_viewed", {
      step,
      stepName,
      ...metadata,
    });
  }

  /**
   * Wizard Step Completed
   */
  public trackWizardStepComplete(
    step: WizardStepId,
    stepName: string,
    stepDurationMs: number,
    metadata: Record<string, any> = {}
  ): Promise<boolean> {
    return this.track("wizard_step_completed", {
      step,
      stepName,
      stepDurationMs,
      ...metadata,
    });
  }

  /**
   * Wizard Drop-Off / Abandonment
   */
  public trackWizardAbandon(
    step: WizardStepId,
    stepName: string,
    stepDurationMs: number,
    reason: string = "user_cancelled",
    metadata: Record<string, any> = {}
  ): Promise<boolean> {
    return this.track("wizard_abandoned", {
      step,
      stepName,
      stepDurationMs,
      reason,
      ...metadata,
    });
  }

  /**
   * Wizard Drop-Off / Abandonment Alias
   */
  public trackWizardAbandoned(
    step: WizardStepId,
    stepName: string,
    stepDurationMs: number,
    reason: string = "user_cancelled",
    metadata: Record<string, any> = {}
  ): Promise<boolean> {
    return this.trackWizardAbandon(step, stepName, stepDurationMs, reason, metadata);
  }

  /**
   * Wizard Flow Completed
   */
  public trackWizardComplete(
    totalDurationMs: number,
    metadata: Record<string, any> = {}
  ): Promise<boolean> {
    return this.track("wizard_completed", {
      totalDurationMs,
      ...metadata,
    });
  }

  /**
   * Time To First Render (TTFR) Measurement
   */
  public trackTimeToFirstRender(payload: TimeToFirstRenderPayload): Promise<boolean> {
    if (payload.projectId && this.recordedTtfrProjectIds.has(payload.projectId)) {
      return Promise.resolve(false);
    }
    if (payload.projectId) {
      this.recordedTtfrProjectIds.add(payload.projectId);
    }
    return this.track(
      "time_to_first_render",
      {
        ...payload,
        ttfrSeconds: payload.ttfrSeconds ?? Number((payload.ttfrMs / 1000).toFixed(2)),
      },
      payload.projectId
    );
  }

  /**
   * Pricing Section Viewed
   */
  public trackPricingView(metadata: Record<string, any> = {}): Promise<boolean> {
    trackPaidAdConversion("ViewContent", {
      content_name: "Pricing Section",
      ...metadata,
    });
    return this.track("pricing_viewed", metadata);
  }

  /**
   * Pricing Plan or Top-Up Selected
   */
  public trackPricingSelect(
    planId: string,
    interval: "month" | "year" = "month",
    metadata: Record<string, any> = {}
  ): Promise<boolean> {
    return this.track("pricing_plan_selected", {
      planId,
      interval,
      ...metadata,
    });
  }

  /**
   * Checkout Process Initiated
   */
  public trackCheckoutInitiate(
    planId: string,
    interval: "month" | "year" = "month",
    metadata: Record<string, any> = {}
  ): Promise<boolean> {
    const estimatedValue =
      planId === "creator-pro"
        ? interval === "year"
          ? 290
          : 29
        : planId === "studio-team"
        ? interval === "year"
          ? 790
          : 79
        : planId === "starter-50"
        ? 50
        : planId === "starter-25"
        ? 25
        : planId === "starter-10"
        ? 10
        : 29;

    trackPaidAdConversion("InitiateCheckout", {
      plan_id: planId,
      value: estimatedValue,
      currency: "USD",
      interval,
      ...metadata,
    });

    return this.track("checkout_initiated", {
      planId,
      interval,
      ...metadata,
    });
  }

  /**
   * User Registration & Email Verification Completed ($2.00 Bonus Activated)
   */
  public trackRegistrationCompleted(
    userId?: string,
    metadata: Record<string, any> = {}
  ): Promise<boolean> {
    trackPaidAdConversion("CompleteRegistration", {
      value: 2.0,
      currency: "USD",
      userId,
      ...metadata,
    });

    return this.track("custom_event", {
      action: "registration_completed",
      userId,
      creditsGranted: 2.0,
      ...metadata,
    });
  }

  /**
   * Successful Subscription or Credit Purchase
   */
  public trackPurchase(
    planId: string,
    amountUsd: number,
    transactionId?: string,
    metadata: Record<string, any> = {}
  ): Promise<boolean> {
    trackPaidAdConversion("Purchase", {
      plan_id: planId,
      value: amountUsd,
      currency: "USD",
      transaction_id: transactionId,
      ...metadata,
    });

    return this.track("custom_event", {
      action: "purchase_completed",
      planId,
      amountUsd,
      transactionId,
      ...metadata,
    });
  }
}

// Global Client Singleton
export const analyticsTracker = new AnalyticsTracker();
export { AnalyticsTracker };
