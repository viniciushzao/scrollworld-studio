/**
 * Product Analytics Funnel Calculator
 * Aggregates raw events into high-fidelity funnel and performance metrics:
 * 1. Wizard Completion Rate & Drop-Off Rates by step
 * 2. Time to First Render (TTFR) latency percentiles (avg, median, p95, min, max)
 * 3. Pricing & Checkout Conversion Rate
 */

import {
  AnalyticsEventRecord,
  FunnelMetricsReport,
  WizardStepId,
  WizardStepMetric,
} from "./types";

const STEP_DEFINITIONS: Array<{ step: WizardStepId; stepName: string }> = [
  { step: 1, stepName: "creative_vision" },
  { step: 2, stepName: "art_style" },
  { step: 3, stepName: "camera_motion" },
  { step: 4, stepName: "generation" },
];

/**
 * Calculates percentile from a sorted array of numbers
 */
function calculatePercentile(sorted: number[], percentile: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.ceil((percentile / 100) * sorted.length) - 1;
  const clampedIndex = Math.max(0, Math.min(sorted.length - 1, index));
  return sorted[clampedIndex];
}

export function calculateFunnelMetrics(
  events: AnalyticsEventRecord[],
  period: string = "all"
): FunnelMetricsReport {
  let cutoffDate: Date | null = null;
  const now = Date.now();
  if (period === "24h" || period === "today") {
    cutoffDate = new Date(now - 24 * 60 * 60 * 1000);
  } else if (period === "7d") {
    cutoffDate = new Date(now - 7 * 24 * 60 * 60 * 1000);
  } else if (period === "30d") {
    cutoffDate = new Date(now - 30 * 24 * 60 * 60 * 1000);
  } else if (period === "90d") {
    cutoffDate = new Date(now - 90 * 24 * 60 * 60 * 1000);
  }

  const effectiveEvents = cutoffDate
    ? events.filter((e) => {
        const time =
          e.createdAt instanceof Date
            ? e.createdAt.getTime()
            : new Date(e.createdAt).getTime();
        return !isNaN(time) && time >= cutoffDate!.getTime();
      })
    : events;

  const sessions = new Set<string>();
  const startedSessions = new Set<string>();
  const completedSessions = new Set<string>();
  const abandonedSessions = new Set<string>();
  const completionDurations: number[] = [];

  const stepViewSessions = new Map<WizardStepId, Set<string>>([
    [1, new Set()],
    [2, new Set()],
    [3, new Set()],
    [4, new Set()],
  ]);
  const stepCompletionSessions = new Map<WizardStepId, Set<string>>([
    [1, new Set()],
    [2, new Set()],
    [3, new Set()],
    [4, new Set()],
  ]);
  const stepDurations = new Map<WizardStepId, number[]>([
    [1, []],
    [2, []],
    [3, []],
    [4, []],
  ]);
  const stepAbandonmentSessions = new Map<WizardStepId, Set<string>>([
    [1, new Set()],
    [2, new Set()],
    [3, new Set()],
    [4, new Set()],
  ]);

  const ttfrLatenciesMs: number[] = [];
  let pricingViews = 0;
  let checkoutsInitiated = 0;

  for (const event of effectiveEvents) {
    const sId = event.sessionId || (event.id ? `event_${event.id}` : `anon_${Math.random()}`);
    if (event.sessionId) {
      sessions.add(event.sessionId);
    }

    const type = event.eventType;
    const data = event.eventData || {};

    if (type === "wizard_started") {
      startedSessions.add(sId);
    } else if (type === "wizard_completed") {
      completedSessions.add(sId);
      if (typeof data.totalDurationMs === "number" && data.totalDurationMs > 0) {
        completionDurations.push(data.totalDurationMs);
      }
    } else if (type === "wizard_abandoned") {
      abandonedSessions.add(sId);
      const step = Number(data.step) as WizardStepId;
      if (step >= 1 && step <= 4) {
        stepAbandonmentSessions.get(step)?.add(sId);
      }
    } else if (type === "wizard_step_viewed") {
      const step = Number(data.step) as WizardStepId;
      if (step >= 1 && step <= 4) {
        stepViewSessions.get(step)?.add(sId);
      }
    } else if (type === "wizard_step_completed") {
      const step = Number(data.step) as WizardStepId;
      if (step >= 1 && step <= 4) {
        stepCompletionSessions.get(step)?.add(sId);
        if (typeof data.stepDurationMs === "number" && data.stepDurationMs > 0) {
          stepDurations.get(step)?.push(data.stepDurationMs);
        }
      }
    } else if (type === "time_to_first_render") {
      const ttfrMs = typeof data.ttfrMs === "number" ? data.ttfrMs : (typeof data.ttfrSeconds === "number" ? data.ttfrSeconds * 1000 : null);
      if (ttfrMs !== null && ttfrMs >= 0) {
        ttfrLatenciesMs.push(ttfrMs);
      }
    } else if (type === "pricing_viewed") {
      pricingViews++;
    } else if (type === "checkout_initiated") {
      checkoutsInitiated++;
    }
  }

  const wizardStartedCount = startedSessions.size;
  const wizardCompletedCount = completedSessions.size;
  const wizardAbandonedCount = abandonedSessions.size;

  // Calculate Wizard Completion & Drop-Off using unique session sets, strictly clamped to [0, 100]
  const completionRatePct =
    wizardStartedCount > 0
      ? Number(
          Math.min(
            100,
            Math.max(0, (wizardCompletedCount / wizardStartedCount) * 100)
          ).toFixed(1)
        )
      : 0;

  const dropOffRatePct =
    wizardStartedCount > 0
      ? Number(
          Math.min(
            100,
            Math.max(
              0,
              ((wizardStartedCount - wizardCompletedCount) / wizardStartedCount) * 100
            )
          ).toFixed(1)
        )
      : 0;

  const averageCompletionTimeMs =
    completionDurations.length > 0
      ? Math.round(
          completionDurations.reduce((acc, curr) => acc + curr, 0) /
            completionDurations.length
        )
      : 0;

  // Step-by-step funnel metrics based on unique sessions per step
  const stepMetrics: WizardStepMetric[] = STEP_DEFINITIONS.map((def) => {
    const views = stepViewSessions.get(def.step)?.size || 0;
    const completions = stepCompletionSessions.get(def.step)?.size || 0;
    const explicitAbandons = stepAbandonmentSessions.get(def.step)?.size || 0;
    
    // A step drop-off is either explicit abandon or viewed without completing
    const calculatedDropOffs = Math.max(explicitAbandons, Math.max(0, views - completions));
    const dropOffRatePct =
      views > 0
        ? Number(Math.min(100, Math.max(0, (calculatedDropOffs / views) * 100)).toFixed(1))
        : 0;

    const durations = stepDurations.get(def.step) || [];
    const averageDurationMs =
      durations.length > 0
        ? Math.round(
            durations.reduce((acc, curr) => acc + curr, 0) / durations.length
          )
        : 0;

    return {
      step: def.step,
      stepName: def.stepName,
      views,
      completions,
      dropOffs: calculatedDropOffs,
      dropOffRatePct,
      averageDurationMs,
    };
  });

  // Calculate TTFR metrics
  const sortedLatencies = [...ttfrLatenciesMs].sort((a, b) => a - b);
  const totalMeasurements = sortedLatencies.length;
  const averageTtfrMs =
    totalMeasurements > 0
      ? Math.round(
          sortedLatencies.reduce((acc, val) => acc + val, 0) / totalMeasurements
        )
      : 0;

  const medianTtfrMs = calculatePercentile(sortedLatencies, 50);
  const p95TtfrMs = calculatePercentile(sortedLatencies, 95);
  const minTtfrMs = totalMeasurements > 0 ? sortedLatencies[0] : 0;
  const maxTtfrMs =
    totalMeasurements > 0 ? sortedLatencies[totalMeasurements - 1] : 0;

  // Pricing conversion
  const checkoutConversionRatePct =
    pricingViews > 0
      ? Number(((checkoutsInitiated / pricingViews) * 100).toFixed(1))
      : 0;

  return {
    period,
    totalSessions: sessions.size,
    wizard: {
      started: wizardStartedCount,
      completed: wizardCompletedCount,
      abandoned: wizardAbandonedCount,
      completionRatePct,
      dropOffRatePct,
      averageCompletionTimeMs,
      steps: stepMetrics,
    },
    renderPerformance: {
      totalMeasurements,
      averageTtfrMs,
      averageTtfrSeconds: Number((averageTtfrMs / 1000).toFixed(2)),
      medianTtfrSeconds: Number((medianTtfrMs / 1000).toFixed(2)),
      p95TtfrSeconds: Number((p95TtfrMs / 1000).toFixed(2)),
      minTtfrSeconds: Number((minTtfrMs / 1000).toFixed(2)),
      maxTtfrSeconds: Number((maxTtfrMs / 1000).toFixed(2)),
    },
    pricing: {
      views: pricingViews,
      checkoutsInitiated,
      checkoutConversionRatePct,
    },
  };
}
