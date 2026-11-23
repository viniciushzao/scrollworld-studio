import type {
  ComparisonRowText,
  TitleDescItem,
  TitleValueSubItem,
} from "./types-common";

export interface BentoCardText {
  title: string;
  description: string;
  tag: string;
}

export interface CommercialSceneText {
  stepPill: string;
  title: string;
  titleHighlight: string;
  description: string;
  metricBadge: string;
  metricValue: string;
  metricLabel: string;
  tags: string[];
}

export interface PricingPlanText {
  badge: string;
  title: string;
  desc: string;
  priceMonthly: string;
  priceAnnual: string;
  perMonth: string;
  perMonthAnnual: string;
  includedCredits: string;
  cta: string;
  features: string[];
}

export interface S26ArchCardText {
  step: string;
  title: string;
  desc: string;
  meta: string;
}

export interface LandingTranslations {
  hero: {
    tag: string;
    headlineStart: string;
    headlineHighlight: string;
    headlineEnd: string;
    subtitle: string;
    ctaPrimary: string;
    ctaSecondary: string;
    selectWorld: string;
    architectureTitle: string;
    architectureSubtitle: string;
    chapter0TitleStart: string;
    chapter0TitleHighlight: string;
    chapter0Subtitle: string;
    ctaCreateWorld: string;
    ctaCopyExampleCode: string;
    ctaDownloadStarterKit: string;
    ctaDownloadStarterKitShort: string;
    statusCompatibility: string;
    statusReady: string;
    statusPreparing: string;
    chapter1Badge: string;
    chapter1TitleStart: string;
    chapter1TitleSub: string;
    chapter1Desc: string;
    chapter1Tag1: string;
    chapter1Tag2: string;
    chapter1Tag3: string;
    chapter2Badge: string;
    chapter2Title: string;
    chapter2Desc: string;
    chapter2Tag1: string;
    chapter2Tag2: string;
    chapter2Tag3: string;
    chapter3Badge: string;
    chapter3TitleStart: string;
    chapter3TitleHighlight: string;
    chapter3Desc: string;
    ctaViewEmbedCode: string;
    finalCtaBadge: string;
    finalCtaTitle: string;
    finalCtaDesc: string;
    finalCtaPrimary: string;
    finalCtaSecondary: string;
  };
  bento: {
    metrics: {
      videoSize: TitleValueSubItem;
      monotonicFluidity: TitleValueSubItem;
      moreRetention: TitleValueSubItem;
      googlePageSpeed: TitleValueSubItem;
    };
    pipelineTag: string;
    pipelineTitle: string;
    pipelineSubtitle: string;
    cards: {
      gemini: BentoCardText;
      nanoBanana: BentoCardText;
      seedance: BentoCardText;
      transcode: BentoCardText;
    };
    comparisonTag: string;
    comparisonTitle: string;
    comparisonSubtitle: string;
    tableHeaderCriteria: string;
    tableHeaderOrbitFlow: string;
    tableHeaderWebgl: string;
    comparisonRows: {
      downloadWeight: ComparisonRowText;
      mobileFluidity: ComparisonRowText;
      visualFidelity: ComparisonRowText;
      devTime: ComparisonRowText;
      seoImpact: ComparisonRowText;
    };
  };
  commercialBridge: {
    badge: string;
    titleStart: string;
    titleHighlight: string;
    description: string;
    pillRetention: string;
    pillScenes: string;
    pillNoBuffer: string;
    scrollPrompt: string;
  };
  commercialStage: {
    sceneCounter: string;
    ctaCreateWorld: string;
    ctaViewEmbed: string;
    ctaDownloadKit: string;
    scenes: [
      CommercialSceneText,
      CommercialSceneText,
      CommercialSceneText,
      CommercialSceneText,
    ];
  };
  embedSdk: {
    badge: string;
    title: string;
    description: string;
    tabs: { webComponent: string; react: string; shopify: string; standalone: string };
    downloadIndexHtml: string;
    copiedCode: string;
    copyCode: string;
    fileLabels: { webComponent: string; react: string; shopify: string; standalone: string };
    preloadBadge: string;
  };
  pricing: {
    badge: string;
    title: string;
    subtitle: string;
    monthly: string;
    annual: string;
    annualSaveBadge: string;
    checkoutErrorDefault: string;
    checkoutConnectionError: string;
    mostPopularBadge: string;
    pro: PricingPlanText;
    team: PricingPlanText;
    trustStripe: string;
    trustWebhook: string;
    trustCancel: string;
  };
  creditTopup: {
    badge: string;
    title: string;
    desc: string;
    packs: {
      starter10: { name: string; creditsDesc: string; price: string };
      starter25: { name: string; bonusBadge: string; creditsDesc: string; price: string };
      starter50: { name: string; bonusBadge: string; creditsDesc: string; price: string };
    };
    features: string[];
    connectingStripe: string;
    cta: string;
  };
  s26Showcase: {
    breadcrumbCategory: string;
    breadcrumbTitle: string;
    breadcrumbBadge: string;
    stage: {
      sceneNames: [string, string, string];
      progressSuffix: string;
      telemetrySeek: string;
      scene1: { badge: string; titleStart: string; titleHighlight: string; desc: string; scrollHint: string };
      scene2: { badge: string; title: string; desc: string; tags: string[] };
      scene3: { badge: string; titleLine1: string; titleLine2: string; desc: string; ctaButton: string };
    };
    deconstruction: {
      badge: string;
      title: string;
      subtitle: string;
      cards: [S26ArchCardText, S26ArchCardText, S26ArchCardText];
    };
    comparison: {
      title: string;
      headerCriteria: string;
      headerOrbitFlow: string;
      headerWebgl: string;
      rows: {
        download: ComparisonRowText;
        mobileFluidity: ComparisonRowText;
        seoPageSpeed: ComparisonRowText;
      };
    };
    differentials: {
      mobileFirst: TitleDescItem;
      appleInertia: TitleDescItem;
      universalEmbed: TitleDescItem;
      globalCdn: TitleDescItem;
    };
    embedSection: {
      badge: string;
      title: string;
      desc: string;
      tabs: { webComponent: string; react: string; shopify: string; standalone: string; apiRest: string };
      copied: string;
      copyCode: string;
    };
    downloads: {
      badge: string;
      title: string;
      desc: string;
      pillFiles: string;
      pillZeroDeps: string;
      pillFolders: string;
      ctaDownload: string;
      assets: {
        desktopMp4: { label: string; meta: string };
        mobileMp4: { label: string; meta: string };
        posterPng: { label: string; meta: string };
        engineJs: { label: string; meta: string };
      };
    };
    codeSnippets: {
      webComponentComment1: string;
      webComponentComment2: string;
      sceneSubtitle: string;
      sceneDesc: string;
      reactStarterComment: string;
      reactInlineComment: string;
      sceneProgressLabel: string;
      scrollPrompt: string;
      loadingStream: string;
      preparing60fps: string;
      apiComment: string;
      apiPrompt: string;
    };
    finalCta: { title: string; subtitle: string; button: string };
  };
}
