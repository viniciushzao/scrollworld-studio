/**
 * Product Analytics Types & Funnel Definitions for ScrollWorld Studio
 * Covers:
 * 1. Wizard Completion & Drop-Off tracking
 * 2. Time To First Render (TTFR) latency metrics
 * 3. Pricing & Checkout conversion telemetry
 * 4. PostHog & Mixpanel payload contracts
 */

export type AnalyticsEventName =
  | "wizard_started"
  | "wizard_step_viewed"
  | "wizard_step_completed"
  | "wizard_abandoned"
  | "wizard_completed"
  | "time_to_first_render"
  | "pricing_viewed"
  | "pricing_plan_selected"
  | "checkout_initiated"
  | "project_created"
  | "project_generated"
  | "custom_event";

export type WizardStepId = 1 | 2 | 3 | 4;

export type WizardStepName =
  | "creative_vision"
  | "art_style"
  | "camera_motion"
  | "generation";

export interface WizardStepMetadata {
  step: WizardStepId;
  stepName: WizardStepName | string;
  stepDurationMs?: number;
  totalDurationMs?: number;
  creationMode?: "prompt" | "custom-images";
  selectedStyle?: string;
  selectedCamera?: string;
  promptLength?: number;
  imageCount?: number;
  aspectRatio?: "16:9" | "9:16";
  reason?: string;
  [key: string]: any;
}

export interface TimeToFirstRenderPayload {
  projectId: string;
  ttfrMs: number;
  ttfrSeconds?: number;
  pipelineMode?: "prompt_ai" | "custom_images" | "regenerate";
  sceneCount?: number;
  firstSceneReadyAt?: string;
  flowStartedAt?: string;
  startedAt?: string;
  renderedAt?: string;
  [key: string]: any;
}

export interface PricingEventPayload {
  planId?: string;
  interval?: "month" | "year";
  amountUsd?: number;
  [key: string]: any;
}

export interface AnalyticsEventRecord {
  id: string;
  projectId?: string | null;
  userId?: string | null;
  eventType: AnalyticsEventName | string;
  eventData?: Record<string, any> | null;
  sessionId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  createdAt: Date;
}

export interface WizardStepMetric {
  step: WizardStepId;
  stepName: string;
  views: number;
  completions: number;
  dropOffs: number;
  dropOffRatePct: number;
  averageDurationMs: number;
}

export interface FunnelMetricsReport {
  period: string;
  totalSessions: number;
  wizard: {
    started: number;
    completed: number;
    abandoned: number;
    completionRatePct: number;
    dropOffRatePct: number;
    averageCompletionTimeMs: number;
    steps: WizardStepMetric[];
  };
  renderPerformance: {
    totalMeasurements: number;
    averageTtfrMs: number;
    averageTtfrSeconds: number;
    medianTtfrSeconds: number;
    p95TtfrSeconds: number;
    minTtfrSeconds: number;
    maxTtfrSeconds: number;
  };
  pricing: {
    views: number;
    checkoutsInitiated: number;
    checkoutConversionRatePct: number;
  };
}

export interface AnalyticsClientConfig {
  endpoint?: string;
  posthogKey?: string;
  posthogHost?: string;
  mixpanelToken?: string;
  respectDoNotTrack?: boolean;
  debug?: boolean;
}

export interface ExternalDispatchResult {
  posthog?: {
    success: boolean;
    skipped?: boolean;
    status?: number;
    error?: string;
  };
  mixpanel?: {
    success: boolean;
    skipped?: boolean;
    status?: number;
    error?: string;
  };
}
