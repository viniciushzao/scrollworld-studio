/**
 * Commercial Metrics Domain Service
 * 
 * Implements strict calculation of the 7 approved commercial metrics,
 * Gemini 3.8 Flash token cost formula, and runtime enforcement against
 * the 8 prohibited metrics.
 */

import { CommercialRepository } from "../../lib/db/commercial-repository";

// Gemini 3.8 Flash Pricing Constants (Official Spec)
export const GEMINI_38_FLASH_RATES = {
  INPUT_TOKEN_USD: 0.00000075,   // $0.75 per 1,000,000 input tokens
  OUTPUT_TOKEN_USD: 0.00000375,  // $3.75 per 1,000,000 output tokens
} as const;

// The 8 Prohibited Metrics (Strict Executive Ban)
export const PROHIBITED_METRICS_LIST = [
  "activation_rate",
  "activationrate",
  "activation",
  "pql_volume",
  "pqls",
  "pql",
  "opportunity_rate",
  "opportunityconversionrate",
  "opportunity",
  "sla_minutes",
  "sla_response_time",
  "slaresponsetime",
  "sla",
  "sales_cycle",
  "salescycle",
  "sales_cycle_days",
  "churn_rate",
  "churnrate",
  "churn",
  "expansion_revenue",
  "expansionrevenue",
  "upsell_revenue",
  "upsell",
  "expansion",
  "nrr",
  "net_revenue_retention",
  "netrevenueretention",
] as const;

export interface ProductEventRecord {
  eventName: string;
  userId?: string | null;
  createdAt?: Date | string;
  metadataJson?: any;
}

export interface AgentLogRecord {
  costUsd?: number | { toNumber?: () => number; toString?: () => string };
  tokensInput?: number;
  tokensOutput?: number;
}

export interface ProposalRecord {
  actionType: string;
  status: string;
}

export interface DealRecord {
  annualValueUsd?: number;
  metadataJson?: any;
}

export interface SnapshotComputationParams {
  events: ProductEventRecord[];
  agentLogs: AgentLogRecord[];
  approvals: ProposalRecord[];
  deals?: DealRecord[];
  fixedToolsCostUsd?: number;
  averageCustomerLifetimeYears?: number;
}

export interface CommercialSnapshotResult {
  ttvMinutes: number;
  freeToPaidRate: number;
  winRate: number;
  newMrrUsd: number;
  acvUsd: number;
  cacUsd: number;
  ltvCacRatio: number;
  fixedToolsCostUsd: number;
  updatedAt?: Date;
}

export class CommercialMetricsService {
  /**
   * Calculates Gemini 3.8 Flash API token cost in USD.
   * Formula: (tokensInput * 0.00000075) + (tokensOutput * 0.00000375)
   */
  public static calculateTokenCost(tokensInput: number, tokensOutput: number): number {
    const validIn = Math.max(0, Number(tokensInput) || 0);
    const validOut = Math.max(0, Number(tokensOutput) || 0);
    const cost =
      validIn * GEMINI_38_FLASH_RATES.INPUT_TOKEN_USD +
      validOut * GEMINI_38_FLASH_RATES.OUTPUT_TOKEN_USD;
    return Number(cost.toFixed(6));
  }

  /**
   * Asserts that a metric name is NOT among the 8 prohibited metrics.
   * Throws an error immediately upon matching any prohibited term.
   */
  public static assertNoProhibitedMetric(metricName: string): void {
    if (!metricName || typeof metricName !== "string") return;
    const normalized = metricName.toLowerCase().replace(/[^a-z0-9]/g, "");

    for (const prohibited of PROHIBITED_METRICS_LIST) {
      const cleanProhibited = prohibited.replace(/[^a-z0-9]/g, "");
      if (normalized === cleanProhibited || normalized.includes(cleanProhibited)) {
        throw new Error(
          `[CommercialMetricsService] Access denied: Metric '${metricName}' is strictly prohibited by executive policy.`
        );
      }
    }
  }

  /**
   * Validates that an entire object does not contain any of the 8 prohibited metrics as keys.
   */
  public static assertNoProhibitedKeys(record: Record<string, any>): void {
    if (!record || typeof record !== "object") return;
    for (const key of Object.keys(record)) {
      this.assertNoProhibitedMetric(key);
    }
  }

  /**
   * Metric 1: Time-to-Value (TTV) in minutes.
   * Computes the average time from SIGNUP to the FIRST_VALUE_ACHIEVED.
   * Handles unsorted event order and multiple first value events per user.
   */
  public static calculateTtv(events: ProductEventRecord[]): number {
    if (!Array.isArray(events) || events.length === 0) return 0;

    const earliestSignupByUser = new Map<string, number>();
    const earliestFirstValueByUser = new Map<string, number>();

    for (const evt of events) {
      if (!evt.userId || !evt.createdAt) continue;
      const eventTime = new Date(evt.createdAt).getTime();
      if (isNaN(eventTime)) continue;

      if (evt.eventName === "SIGNUP") {
        const existing = earliestSignupByUser.get(evt.userId);
        if (existing === undefined || eventTime < existing) {
          earliestSignupByUser.set(evt.userId, eventTime);
        }
      } else if (evt.eventName === "FIRST_VALUE_ACHIEVED") {
        const existing = earliestFirstValueByUser.get(evt.userId);
        if (existing === undefined || eventTime < existing) {
          earliestFirstValueByUser.set(evt.userId, eventTime);
        }
      }
    }

    const durationsMinutes: number[] = [];
    for (const [userId, firstValueTime] of earliestFirstValueByUser.entries()) {
      const signupTime = earliestSignupByUser.get(userId);
      if (signupTime !== undefined && firstValueTime >= signupTime) {
        durationsMinutes.push((firstValueTime - signupTime) / (1000 * 60));
      }
    }

    if (durationsMinutes.length === 0) return 0;
    const sum = durationsMinutes.reduce((acc, curr) => acc + curr, 0);
    return Number((sum / durationsMinutes.length).toFixed(2));
  }

  /**
   * Metric 2: Free-to-Paid Conversion Rate (%).
   * Percentage of signup users who reached PAYMENT_SUCCESS.
   */
  public static calculateFreeToPaidRate(events: ProductEventRecord[]): number {
    if (!Array.isArray(events) || events.length === 0) return 0;

    const signupUsers = new Set<string>();
    const paidUsers = new Set<string>();

    for (const evt of events) {
      if (!evt.userId) continue;
      if (evt.eventName === "SIGNUP") {
        signupUsers.add(evt.userId);
      } else if (evt.eventName === "PAYMENT_SUCCESS") {
        paidUsers.add(evt.userId);
      }
    }

    if (signupUsers.size === 0) return 0;

    let convertedCount = 0;
    for (const u of paidUsers) {
      if (signupUsers.has(u)) {
        convertedCount++;
      }
    }
    // Fallback if paid users were tracked without signup events in current window
    if (convertedCount === 0 && paidUsers.size > 0) {
      convertedCount = Math.min(paidUsers.size, signupUsers.size);
    }

    const rate = Math.min(100, (convertedCount / signupUsers.size) * 100);
    return Number(rate.toFixed(2));
  }

  /**
   * Metric 3: Win Rate (%).
   * Percentage of sales proposals with status APPROVED.
   */
  public static calculateWinRate(approvals: ProposalRecord[]): number {
    if (!Array.isArray(approvals) || approvals.length === 0) return 0;

    const proposals = approvals.filter(
      (a) => a.actionType === "SALES_PROPOSAL" || a.actionType === "EMAIL_DISPATCH"
    );

    if (proposals.length === 0) return 0;

    const approvedCount = proposals.filter((p) => p.status === "APPROVED").length;
    const rate = (approvedCount / proposals.length) * 100;
    return Number(rate.toFixed(2));
  }

  /**
   * Metric 4: New MRR (USD).
   * Sum of monthly recurring revenue from new payment events.
   */
  public static calculateNewMrr(events: ProductEventRecord[]): number {
    if (!Array.isArray(events) || events.length === 0) return 0;

    let totalMrr = 0;

    for (const evt of events) {
      if (evt.eventName !== "PAYMENT_SUCCESS") continue;
      let meta = evt.metadataJson;
      if (typeof meta === "string") {
        try {
          meta = JSON.parse(meta);
        } catch {
          meta = null;
        }
      }
      if (!meta) continue;

      const mrr = meta.mrrUsd ?? meta.mrr_usd;
      const amount =
        meta.amountUsd ??
        meta.amount_usd ??
        (typeof meta.amount === "number" && meta.amount > 100 ? meta.amount / 100 : meta.amount);
      const interval = meta.interval || meta.billingInterval || "month";

      if (typeof mrr === "number") {
        totalMrr += mrr;
      } else if (typeof amount === "number") {
        if (interval === "year") {
          totalMrr += amount / 12;
        } else {
          totalMrr += amount;
        }
      }
    }

    return Number(totalMrr.toFixed(2));
  }

  /**
   * Metric 5: Annual Contract Value (ACV) in USD.
   * Average annualized value of closed deals.
   */
  public static calculateAcv(dealsOrEvents: Array<{ annualValueUsd?: number; metadataJson?: any }>): number {
    if (!Array.isArray(dealsOrEvents) || dealsOrEvents.length === 0) return 0;

    const values: number[] = [];

    for (const item of dealsOrEvents) {
      if (typeof item.annualValueUsd === "number") {
        values.push(item.annualValueUsd);
      } else if (item.metadataJson) {
        let meta = item.metadataJson;
        if (typeof meta === "string") {
          try {
            meta = JSON.parse(meta);
          } catch {
            meta = null;
          }
        }
        if (!meta) continue;

        const annual = meta.annualValueUsd ?? meta.annual_value_usd;
        const mrr = meta.mrrUsd ?? meta.mrr_usd;
        const amount =
          meta.amountUsd ??
          meta.amount_usd ??
          (typeof meta.amount === "number" && meta.amount > 100 ? meta.amount / 100 : meta.amount);
        const interval = meta.interval || "month";

        if (typeof annual === "number") {
          values.push(annual);
        } else if (typeof mrr === "number") {
          values.push(mrr * 12);
        } else if (typeof amount === "number") {
          values.push(interval === "year" ? amount : amount * 12);
        }
      }
    }

    if (values.length === 0) return 0;
    const sum = values.reduce((acc, curr) => acc + curr, 0);
    return Number((sum / values.length).toFixed(2));
  }

  /**
   * Metric 6: Customer Acquisition Cost (CAC) in USD.
   * (Total AI Agent Token Costs + Fixed Tools Cost) / New Customers Count.
   */
  public static calculateCac(
    agentLogs: AgentLogRecord[],
    newCustomersCount: number,
    fixedToolsCostUsd: number = 0
  ): number {
    if (newCustomersCount <= 0) return 0;

    let totalAgentCost = 0;
    for (const log of agentLogs) {
      if (!log) continue;
      const rawCost = log.costUsd;
      let cost = 0;
      if (typeof rawCost === "number") {
        cost = rawCost;
      } else if (rawCost && typeof (rawCost as any).toNumber === "function") {
        cost = (rawCost as any).toNumber();
      } else if (rawCost) {
        const strVal = typeof rawCost.toString === "function" ? rawCost.toString() : String(rawCost);
        cost = Number(strVal) || 0;
      } else if (log.tokensInput !== undefined || log.tokensOutput !== undefined) {
        cost = this.calculateTokenCost(log.tokensInput || 0, log.tokensOutput || 0);
      }
      totalAgentCost += cost;
    }

    const totalSpend = totalAgentCost + (Number(fixedToolsCostUsd) || 0);
    const cac = totalSpend / newCustomersCount;
    return Number(cac.toFixed(2));
  }

  /**
   * Metric 7: LTV / CAC Ratio.
   * Compares Customer Lifetime Value to Customer Acquisition Cost.
   */
  public static calculateLtvCacRatio(ltvUsd: number, cacUsd: number): number {
    if (cacUsd <= 0 || ltvUsd <= 0) return 0;
    const ratio = ltvUsd / cacUsd;
    return Number(ratio.toFixed(2));
  }

  /**
   * Helper: Determines if LTV/CAC ratio is considered healthy (>= 3.0).
   */
  public static isHealthyLtvCac(ratio: number): boolean {
    return Number(ratio) >= 3.0;
  }

  /**
   * Aggregates and calculates the complete Commercial Metrics Snapshot.
   */
  public static computeSnapshot(params: SnapshotComputationParams): CommercialSnapshotResult {
    const {
      events = [],
      agentLogs = [],
      approvals = [],
      deals = [],
      fixedToolsCostUsd = 0,
      averageCustomerLifetimeYears = 3,
    } = params;

    const ttvMinutes = this.calculateTtv(events);
    const freeToPaidRate = this.calculateFreeToPaidRate(events);
    const winRate = this.calculateWinRate(approvals);
    const newMrrUsd = this.calculateNewMrr(events);
    const acvUsd = this.calculateAcv(deals.length > 0 ? deals : events);

    // Count paying users from PAYMENT_SUCCESS events
    const payingUsers = new Set<string>();
    let paymentCount = 0;
    for (const evt of events) {
      if (evt.eventName === "PAYMENT_SUCCESS") {
        paymentCount++;
        if (evt.userId) {
          payingUsers.add(evt.userId);
        }
      }
    }
    const resolvedPayingCount = payingUsers.size > 0 ? payingUsers.size : paymentCount;
    const newCustomersCount = Math.max(resolvedPayingCount, deals.length);

    const cacUsd = this.calculateCac(agentLogs, newCustomersCount, fixedToolsCostUsd);

    // LTV estimation: ACV * average customer lifetime in years
    const estimatedLtv =
      acvUsd > 0
        ? acvUsd * averageCustomerLifetimeYears
        : newMrrUsd * 12 * averageCustomerLifetimeYears;
    const ltvCacRatio = this.calculateLtvCacRatio(estimatedLtv, cacUsd);

    const result: CommercialSnapshotResult = {
      ttvMinutes,
      freeToPaidRate,
      winRate,
      newMrrUsd,
      acvUsd,
      cacUsd,
      ltvCacRatio,
      fixedToolsCostUsd,
      updatedAt: new Date(),
    };

    return result;
  }

  /**
   * Saves the computed snapshot to the database via CommercialRepository.
   */
  public static async saveSnapshot(data: CommercialSnapshotResult): Promise<any> {
    return CommercialRepository.saveSnapshot(data);
  }

  /**
   * Retrieves the latest metrics snapshot from the database via CommercialRepository.
   */
  public static async getLatestSnapshot(): Promise<any> {
    return CommercialRepository.getLatestSnapshot();
  }

  /**
   * Reads from database tables/repository, computes snapshot, validates bans, and saves snapshot.
   */
  public static async refreshSnapshotFromDatabase(params?: {
    fixedToolsCostUsd?: number;
    averageCustomerLifetimeYears?: number;
  }): Promise<CommercialSnapshotResult> {
    const events = await CommercialRepository.listAllEvents(1000);
    const agentLogs = await CommercialRepository.listRecentLogs(500);
    const approvals = await CommercialRepository.getPendingApprovals();

    const snapshot = this.computeSnapshot({
      events,
      agentLogs,
      approvals,
      fixedToolsCostUsd: params?.fixedToolsCostUsd ?? 0,
      averageCustomerLifetimeYears: params?.averageCustomerLifetimeYears ?? 3,
    });

    this.assertNoProhibitedKeys(snapshot);
    await this.saveSnapshot(snapshot);
    return snapshot;
  }
}

export default CommercialMetricsService;
