import type { LabelDescItem } from "./types-common";

export interface HealthServiceText {
  name: string;
  category: string;
  defaultMsg: string;
  meta: string;
}

export interface DashboardAdminTranslations {
  dashboard: {
    badge: string;
    greeting: string;
    defaultUserName: string;
    subtitle: string;
    ctaNewWorld: string;
    ctaShowcase: string;
    ctaAdminPanel: string;
    refreshTitle: string;
    projectsTitle: string;
    projectSingular: string;
    projectPlural: string;
    tipTitle: string;
    tipBody: string;
  };
  wallet: {
    title: string;
    currencyCode: string;
    topUpButton: string;
    manageBillingButton: string;
    portalUnavailable: string;
    portalConnectionError: string;
    recentHistoryTitle: string;
    recentEntriesLabel: string;
    emptyTransactions: string;
    defaultTopUpDesc: string;
    defaultRenderDesc: string;
  };
  projectGrid: {
    searchPlaceholder: string;
    filterAll: string;
    deleteConfirm: string;
    loadingProjects: string;
    emptyTitle: string;
    emptyFilteredSubtitle: string;
    emptyDefaultSubtitle: string;
    emptyCta: string;
    noDescription: string;
    sceneSingular: string;
    scenePlural: string;
    openInStudio: string;
    downloadZip: string;
    previewTitle: string;
    deleteTitle: string;
    statuses: {
      ALL: string;
      READY: string;
      GENERATING: string;
      PROCESSING: string;
      DRAFT: string;
      FAILED: string;
      ERROR: string;
    };
  };
  admin: {
    badge: string;
    title: string;
    subtitle: string;
    ctaAutonomousCommercial: string;
    ctaBackToDashboard: string;
    refreshButton: string;
    tabFunnel: string;
    tabHealth: string;
  };
  funnel: {
    loading: string;
    kpis: {
      completionRate: { label: string; sub: string };
      dropOffRate: { label: string; sub: string };
      medianTtfr: { label: string; sub: string };
      p95Ttfr: { label: string; sub: string };
    };
    wizardFunnelTitle: string;
    groupedSessionsBadge: string;
    stepLabel: string;
    viewsLabel: string;
    completedLabel: string;
    dropOffLabel: string;
    tooltipCompletion: string;
    tooltipDropOff: string;
    latencyDetailTitle: string;
    avgLabel: string;
    medianLabel: string;
    p95Label: string;
    minLabel: string;
    samplesLabel: string;
  };
  systemHealth: {
    title: string;
    subtitle: string;
    refreshButton: string;
    detailsLabel: string;
    lastCheckLabel: string;
    justNow: string;
    globalHealthy: string;
    globalWarning: string;
    statuses: {
      healthy: string;
      warning: string;
      unhealthy: string;
    };
    services: {
      database: HealthServiceText;
      queue: HealthServiceText;
      storage: HealthServiceText;
      gemini: { name: string; category: string; defaultMsg: string; latencySuffix: string };
      monid: { name: string; category: string; defaultMsg: string; balancePrefix: string };
    };
  };
  adminCommercial: {
    page: {
      fetchErrorPrefix: string;
      apiError: string;
      connectionError: string;
      decisionError: string;
      badge: string;
      title: string;
      subtitle: string;
      backToAdmin: string;
      refreshButton: string;
      tablistLabel: string;
      tabOverview: string;
      tabApprovals: string;
      tabLogs: string;
    };
    metrics: {
      loading: string;
      healthyBadge: string;
      warningBadge: string;
      clusterGrowthTitle: string;
      ttvUnit: string;
      ttv: LabelDescItem;
      freeToPaid: LabelDescItem;
      clusterSalesTitle: string;
      winRate: LabelDescItem;
      newMrr: LabelDescItem;
      acv: LabelDescItem;
      clusterBoardTitle: string;
      cac: LabelDescItem;
      ltvCac: LabelDescItem;
    };
    statusBadge: {
      loading: string;
      noActiveWorker: string;
      online: string;
      offline: string;
      workerLabel: string;
      monthlySpendLabel: string;
      ceilingLabel: string;
    };
    approvals: {
      title: string;
      pendingSingular: string;
      pendingPlural: string;
      subtitle: string;
      recentDate: string;
      actionErrorFallback: string;
      loading: string;
      emptyTitle: string;
      emptySubtitle: string;
      recipientLabel: string;
      detailsButton: string;
      detailsTitle: string;
      rejectButton: string;
      approveAndDispatchButton: string;
      modalCloseLabel: string;
      modalDescriptionLabel: string;
      modalRecipientLabel: string;
      modalSubjectLabel: string;
      modalBodyLabel: string;
    };
    logs: {
      title: string;
      eventsCount: string;
      subtitle: string;
      searchPlaceholder: string;
      agentOptions: {
        all: string;
        dataAnalyst: string;
        growthPm: string;
        uxSweOptimizer: string;
        salesAssist: string;
        insideSalesAe: string;
      };
      levelOptions: {
        all: string;
        low: string;
        medium: string;
        high: string;
      };
      loading: string;
      empty: string;
      totalTokensSuffix: string;
      viewPayloadTitle: string;
      paginationLabel: string;
      outputPayloadSuffix: string;
      modalCloseLabel: string;
      columns: {
        interactionId: string;
        agent: string;
        thinking: string;
        trigger: string;
        summary: string;
        tokens: string;
        cost: string;
        status: string;
        actions: string;
      };
      statuses: {
        success: string;
        error: string;
        pending: string;
      };
    };
  };
}
