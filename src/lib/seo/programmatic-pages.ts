export const ALTERNATIVE_SLUGS = ["threejs", "spline", "lottie"] as const;
export const USE_CASE_SLUGS = [
  "apple-style-product-page",
  "shopify-3d-scroll",
  "ai-scrollytelling",
] as const;

export type AlternativeSlug = (typeof ALTERNATIVE_SLUGS)[number];
export type UseCaseSlug = (typeof USE_CASE_SLUGS)[number];
export type ProgrammaticKind = "alternatives" | "use-cases";

export interface ComparisonRow {
  metric: string;
  orbitflow: string;
  competitor: string;
}

export interface ProgrammaticFaqItem {
  question: string;
  answer: string;
}

export interface EcosystemLink {
  label: string;
  href: string;
}

export interface ProgrammaticSeoPageData {
  kind: ProgrammaticKind;
  slug: string;
  seoTitle: string;
  seoDescription: string;
  badge: string;
  headline: string;
  subheadline: string;
  competitorName: string;
  reviewedBy: string;
  updatedAt: string;
  verdictSummary: string;
  pros: string[];
  cons: string[];
  comparisonRows: ComparisonRow[];
  highlights: string[];
  faqs: ProgrammaticFaqItem[];
  ecosystemLinks: EcosystemLink[];
  ctaLabel: string;
}

const REVIEWER_NAME = "Vinícius Proença (Principal Engineer)";
const UPDATED_DATE = "2026-12-13";

const ALTERNATIVE_PAGES: Record<AlternativeSlug, ProgrammaticSeoPageData> = {
  threejs: {
    kind: "alternatives",
    slug: "threejs",
    seoTitle: "OrbitFlow vs Three.js: Choosing Between 60 FPS Scroll Video and WebGL",
    seoDescription:
      "Honest engineering comparison between OrbitFlow Studio (2.1MB GOP-8 60 FPS video) and Three.js WebGL (40-80MB GLTF). Learn which fits your product page.",
    badge: "Three.js Comparison",
    headline: "OrbitFlow Studio vs Three.js: Speed vs Real-Time Physics.",
    subheadline:
      "When your goal is an Apple-style product reveal on mobile, 2.1MB hardware-decoded GOP-8 video beats 80MB GLTF shader bundles on Lighthouse and battery.",
    competitorName: "Three.js / WebGL",
    reviewedBy: REVIEWER_NAME,
    updatedAt: UPDATED_DATE,
    verdictSummary:
      "Choose OrbitFlow Studio for marketing launches, e-commerce product pages, and scroll storytelling where mobile Core Web Vitals and fast shipping matter most. Choose Three.js when users must freely rotate CAD parts, play 3D games, or trigger live physics simulations.",
    pros: [
      "Ships a 2.1 MB GOP-8 MP4 stream instead of 40–80 MB of GLTF geometry and HDRI textures.",
      "Uses native hardware video decoding (< 16ms GPU seek) with zero thermal throttling on smartphones.",
      "Generates continuous camera dives from 2–6 studio photos in minutes rather than weeks of shader coding.",
    ],
    cons: [
      "Camera path follows a pre-rendered scroll trajectory rather than free 360-degree mouse dragging.",
      "Not built for real-time multiplayer 3D games, physics engines, or dynamic CAD configurators.",
    ],
    comparisonRows: [
      { metric: "Typical Mobile Payload", orbitflow: "2.1 MB (GOP-8 MP4)", competitor: "40–80 MB (GLTF + HDRI + Runtime)" },
      { metric: "Mobile 60 FPS Stability", orbitflow: "Hardware video decode (Zero lag)", competitor: "Thermal throttling on mid-tier phones" },
      { metric: "Engineering Time", orbitflow: "~2 minutes from 2–6 photos", competitor: "2–6 weeks of shader & camera coding" },
      { metric: "Cumulative Layout Shift", orbitflow: "0.00 CLS", competitor: "Canvas hydration & resize jumps" },
      { metric: "Embed Integration", orbitflow: "1-line Web Component / React / Shopify", competitor: "Custom React-Three-Fiber setup" },
    ],
    highlights: [
      "Hardware-decoded GOP-8 keyframe seeking eliminates reverse-scroll stutter.",
      "AI trajectory synthesis turns static studio photos into continuous camera dives.",
      "Transparent pay-as-you-go pricing ($1.91 per transition) with $2.00 free welcome credits.",
    ],
    faqs: [
      {
        question: "When should I choose OrbitFlow Studio over Three.js?",
        answer:
          "Choose OrbitFlow Studio for e-commerce product reveals, hero landing pages, and scroll storytelling where mobile speed, photorealistic lighting, and fast shipping matter more than real-time physics.",
      },
      {
        question: "Does OrbitFlow work inside React and Next.js without WebGL dependencies?",
        answer:
          "Yes. OrbitFlow exports a lightweight < 15KB player plus GOP-8 video streams with zero Three.js runtime overhead.",
      },
    ],
    ecosystemLinks: [
      { label: "Live Galaxy S26 Ultra Benchmark", href: "/samsung-s26-ultra" },
      { label: "B2B Commercial Showcase", href: "/demonstracao-vendas" },
      { label: "Engineering Methodology (/about)", href: "/about" },
    ],
    ctaLabel: "Build Free 60 FPS Demo in Studio",
  },
  spline: {
    kind: "alternatives",
    slug: "spline",
    seoTitle: "OrbitFlow vs Spline 3D: Zero-Lag 60 FPS Scroll Video",
    seoDescription:
      "Compare OrbitFlow Studio vs Spline 3D for interactive landing pages. Review real payload sizes, mobile GPU impact, and honest trade-offs.",
    badge: "Spline 3D Comparison",
    headline: "Photorealistic 60 FPS Scroll Without Spline GPU Drain.",
    subheadline:
      "Spline embeds run a continuous WebGL loop that can hurt mobile Lighthouse scores. OrbitFlow renders cinematic camera orbits as frame-locked GOP-8 video.",
    competitorName: "Spline 3D",
    reviewedBy: REVIEWER_NAME,
    updatedAt: UPDATED_DATE,
    verdictSummary:
      "OrbitFlow Studio is stronger when you already have product photography and need instant mobile loading with photorealistic studio lighting. Spline remains a better fit if a designer wants to sculpt stylized 3D scenes with hover-triggered states.",
    pros: [
      "Delivers instant first-frame poster paint plus a 2.1 MB stream instead of heavy WASM scene downloads.",
      "Requires zero 3D modeling or rigging — start directly from 2 to 6 existing product photos.",
      "Maintains consistent 60 FPS scrolling on mid-range iOS and Android devices.",
    ],
    cons: [
      "Does not support interactive hover states on individual 3D mesh sub-objects.",
      "Text overlays and CTAs sit in HTML/DOM layers synced to scroll timestamps rather than 3D space.",
    ],
    comparisonRows: [
      { metric: "Visual Realism", orbitflow: "Photorealistic AI + Studio lighting", competitor: "Real-time PBR approximations" },
      { metric: "Mobile Battery & GPU", orbitflow: "Hardware decoder (Minimal drain)", competitor: "Continuous WebGL canvas loop" },
      { metric: "PageSpeed / LCP Impact", orbitflow: "Instant poster + 2.1MB stream", competitor: "Heavy WASM + scene download" },
      { metric: "Asset Input", orbitflow: "2–6 product photos or prompts", competitor: "Manual 3D modeling & rigging" },
    ],
    highlights: [
      "Keep Core Web Vitals green on both desktop and mobile networks.",
      "No 3D modeling skills required — upload existing product photography.",
      "Export directly to Webflow, Shopify, Next.js, or standalone HTML.",
    ],
    faqs: [
      {
        question: "Why is OrbitFlow faster than a Spline embed on mobile?",
        answer:
          "Spline executes a live 3D runtime on every frame. OrbitFlow maps scroll position directly to pre-encoded GOP-8 video keyframes decoded in dedicated silicon.",
      },
      {
        question: "Can I migrate an existing product showcase to OrbitFlow?",
        answer:
          "Yes. Capture 2 to 6 key angles of your product and upload them to /studio to synthesize fluid 60 FPS transitions.",
      },
    ],
    ecosystemLinks: [
      { label: "Live Galaxy S26 Ultra Benchmark", href: "/samsung-s26-ultra" },
      { label: "Apple-Style Product Page Guide", href: "/use-cases/apple-style-product-page" },
      { label: "Engineering Methodology (/about)", href: "/about" },
    ],
    ctaLabel: "Try OrbitFlow vs Spline Free",
  },
  lottie: {
    kind: "alternatives",
    slug: "lottie",
    seoTitle: "OrbitFlow vs LottieFiles for Photorealistic Scroll Motion",
    seoDescription:
      "Compare LottieFiles 2D vector animations against OrbitFlow Studio 60 FPS photorealistic scroll video for hardware and SaaS product launches.",
    badge: "Lottie Comparison",
    headline: "Beyond 2D Vectors: Photorealistic 60 FPS Scroll Worlds.",
    subheadline:
      "Lottie excels at lightweight 2D UI icons and vector micro-interactions. OrbitFlow handles full-bleed photorealistic product dives and hardware reveals.",
    competitorName: "LottieFiles",
    reviewedBy: REVIEWER_NAME,
    updatedAt: UPDATED_DATE,
    verdictSummary:
      "Keep LottieFiles for UI icons, loaders, and 2D vector illustrations. Switch to OrbitFlow Studio when you try to export photorealistic 3D video frames into Lottie JSON and hit multi-megabyte memory spikes.",
    pros: [
      "Compresses photorealistic camera trajectories into 2.1 MB GOP-8 MP4 instead of huge rasterized Lottie JSON files.",
      "Eliminates After Effects and Bodymovin bottlenecks for product marketing teams.",
      "Produces true studio reflections, depth of field, and orbital motion from 2–6 photos.",
    ],
    cons: [
      "Overkill for small UI icons, checkmarks, or 2D vector badges where Lottie JSON is under 20 KB.",
      "Video streams are raster-based rather than infinitely scalable SVG paths.",
    ],
    comparisonRows: [
      { metric: "Content Type", orbitflow: "Photorealistic 3D camera motion", competitor: "2D vector illustrations / JSON" },
      { metric: "Production Workflow", orbitflow: "AI synthesis from 2–6 photos", competitor: "After Effects + Bodymovin plugin" },
      { metric: "Lighting & Reflections", orbitflow: "True studio reflections & depth", competitor: "Flat vector gradients" },
      { metric: "Scroll Scrubbing", orbitflow: "Bidirectional 60 FPS GOP-8", competitor: "DOM/SVG or Canvas frame steps" },
    ],
    highlights: [
      "Eliminate After Effects bottlenecks for marketing and launch teams.",
      "Deliver cinema-grade depth of field and camera orbit transitions.",
      "Drop-in embed for product launches, hardware reveals, and SaaS hero sections.",
    ],
    faqs: [
      {
        question: "Can Lottie handle photorealistic hardware or luxury product reveals?",
        answer:
          "Exporting photorealistic raster sequences into Lottie JSON creates massive multi-megabyte files. OrbitFlow compresses photorealistic motion into 2.1MB GOP-8 streams.",
      },
    ],
    ecosystemLinks: [
      { label: "Live Galaxy S26 Ultra Benchmark", href: "/samsung-s26-ultra" },
      { label: "AI Scrollytelling Guide", href: "/use-cases/ai-scrollytelling" },
      { label: "Engineering Methodology (/about)", href: "/about" },
    ],
    ctaLabel: "Create Photorealistic Scroll Scene",
  },
};

const USE_CASE_PAGES: Record<UseCaseSlug, ProgrammaticSeoPageData> = {
  "apple-style-product-page": {
    kind: "use-cases",
    slug: "apple-style-product-page",
    seoTitle: "How to Build an Apple-Style Scroll Video Product Page",
    seoDescription:
      "Practical guide to building an Apple-style 60 FPS scroll-driven product page without 300-image sprite sheets or custom WebGL canvas extractors.",
    badge: "Implementation Guide",
    headline: "Build Apple-Style 60 FPS Scroll Pages in Minutes.",
    subheadline:
      "Turn 2 to 6 static product photos into a seamless, frame-locked scroll journey without managing 300+ JPG sprite sheets or custom canvas frame extractors.",
    competitorName: "Manual Frame Sequence / Canvas",
    reviewedBy: REVIEWER_NAME,
    updatedAt: UPDATED_DATE,
    verdictSummary:
      "Classic Apple-style product pages extract hundreds of individual JPG frames onto an HTML5 Canvas, inflating downloads to 25–60 MB. OrbitFlow automates GOP-8 keyframe encoding and damped scroll seeking in a 2.1 MB stream.",
    pros: [
      "Reduces bandwidth by over 90% compared to 300-frame JPG image sequences (2.1 MB vs 25–60 MB).",
      "Handles both 16:9 desktop and 9:16 mobile viewports with damped scroll inertia.",
      "Includes downloadable Starter Kit (.zip) and live Galaxy S26 Ultra proof you can inspect locally.",
    ],
    cons: [
      "Requires video autoplay/inline playback support (handled automatically via muted playsInline).",
      "Best suited for 4–6 curated hero scenes rather than endless 50-section editorial articles.",
    ],
    comparisonRows: [
      { metric: "Frame Extraction", orbitflow: "Automated GOP-8 + scrub engine", competitor: "Manual 300+ JPG sprite sheets" },
      { metric: "Bandwidth Usage", orbitflow: "2.1 MB adaptive stream", competitor: "25–60 MB image sequences" },
      { metric: "Reverse Scroll", orbitflow: "Instant 60 FPS bidirectional seek", competitor: "Stutters without custom buffering" },
      { metric: "Launch Speed", orbitflow: "Under 5 minutes", competitor: "Weeks of frontend engineering" },
    ],
    highlights: [
      "Includes interactive text overlays, CTAs, and progress indicators per scene.",
      "Dual desktop (16:9) and mobile (9:16) framing automatically handled.",
      "Inspect our live Galaxy S26 Ultra benchmark before creating your own.",
    ],
    faqs: [
      {
        question: "How does Apple achieve smooth video scrubbing on product pages?",
        answer:
          "High-frequency keyframe spacing paired with damped scroll interpolation prevents decoder stalls. OrbitFlow automates both GOP-8 encoding and damped scrub playback.",
      },
    ],
    ecosystemLinks: [
      { label: "Live Galaxy S26 Ultra Benchmark", href: "/samsung-s26-ultra" },
      { label: "OrbitFlow vs Three.js Comparison", href: "/alternatives/threejs" },
      { label: "Engineering Methodology (/about)", href: "/about" },
    ],
    ctaLabel: "Launch Apple-Style Builder",
  },
  "shopify-3d-scroll": {
    kind: "use-cases",
    slug: "shopify-3d-scroll",
    seoTitle: "Interactive 60 FPS Scroll Showcase for Shopify & DTC Stores",
    seoDescription:
      "Add 60 FPS interactive product storytelling to Shopify, Webflow, or WooCommerce without $2,000 CAD modeling fees or slow 3D storefront apps.",
    badge: "Shopify & DTC Guide",
    headline: "High-Converting 60 FPS Product Reveals for Shopify.",
    subheadline:
      "Showcase luxury goods, hardware, watches, and apparel in interactive motion using a single Liquid/HTML snippet that preserves mobile checkout speed.",
    competitorName: "Heavy 3D Shopify Apps",
    reviewedBy: REVIEWER_NAME,
    updatedAt: UPDATED_DATE,
    verdictSummary:
      "Most 3D Shopify apps require expensive CAD modeling and block the main thread on mobile checkout pages. OrbitFlow embeds via one Shadow DOM Web Component tag while keeping CLS at 0.00.",
    pros: [
      "Works with existing catalog photography — zero $500–$3,000 3D CAD modeling fees.",
      "Installs cleanly in Shopify Liquid, Webflow, WordPress, or React via Shadow DOM isolation.",
      "Supports direct checkout CTAs synced to each scroll scene and multilingual storefronts.",
    ],
    cons: [
      "Does not replace standard variant color-swatch selectors on simple apparel SKUs.",
      "Optimal for flagship launches and high-ticket products rather than 1,000-SKU bulk catalogs.",
    ],
    comparisonRows: [
      { metric: "Storefront Speed", orbitflow: "2.1 MB lazy-loaded stream", competitor: "Blocks main thread with 3D runtime" },
      { metric: "Asset Creation", orbitflow: "Uses existing studio photos", competitor: "Requires $500–$3,000 3D CAD models" },
      { metric: "Theme Compatibility", orbitflow: "1 Liquid / HTML snippet", competitor: "Complex theme app extensions" },
    ],
    highlights: [
      "Zero CAD modeling fees — start directly from your existing catalog shots.",
      "Add clickable scene CTAs pointing straight to your Shopify checkout.",
      "Full multilingual support (EN, PT-BR, ES, ZH-CN) for global storefronts.",
    ],
    faqs: [
      {
        question: "Will OrbitFlow slow down my Shopify mobile Lighthouse score?",
        answer:
          "No. OrbitFlow renders an instant first-frame poster and streams a 2.1MB GOP-8 video with zero layout shift.",
      },
    ],
    ecosystemLinks: [
      { label: "B2B Commercial Showcase", href: "/demonstracao-vendas" },
      { label: "OrbitFlow vs Spline 3D", href: "/alternatives/spline" },
      { label: "Engineering Methodology (/about)", href: "/about" },
    ],
    ctaLabel: "Generate Shopify Showcase",
  },
  "ai-scrollytelling": {
    kind: "use-cases",
    slug: "ai-scrollytelling",
    seoTitle: "AI Scrollytelling Workflow: Photos to 60 FPS Web Worlds",
    seoDescription:
      "Learn how AI scrollytelling combines generative camera motion with GOP-8 video encoding to turn 2-6 photos into 60 FPS interactive web experiences.",
    badge: "AI Scrollytelling Workflow",
    headline: "Turn 2–6 Photos into Continuous 60 FPS Web Worlds.",
    subheadline:
      "Select your camera choreography, inspect desktop and mobile side-by-side in Studio, and export clean React, Web Component, or standalone HTML.",
    competitorName: "Static Landing Page Builders",
    reviewedBy: REVIEWER_NAME,
    updatedAt: UPDATED_DATE,
    verdictSummary:
      "AI scrollytelling bridges the gap between static image grids and costly custom video shoots. OrbitFlow enforces strict zero-retention draft privacy in Studio while giving developers full code ownership on export.",
    pros: [
      "Full export ownership: clean React/Next.js components, Web Component, or offline HTML bundle.",
      "Zero-retention draft workspace protects unreleased product photos in browser memory only.",
      "Includes $2.00 welcome credits after email verification to test real renders immediately.",
    ],
    cons: [
      "AI-generated camera transitions take ~2–4 minutes to synthesize and GOP-encode per world.",
      "Requires clear, well-lit input photos for highest photorealistic fidelity.",
    ],
    comparisonRows: [
      { metric: "Visitor Engagement", orbitflow: "Interactive scroll-driven storytelling", competitor: "Passive static image grids" },
      { metric: "Camera Transitions", orbitflow: "AI forward-dive, orbital, macro zoom", competitor: "Basic CSS fade/slide" },
      { metric: "Export Ownership", orbitflow: "Clean React, Web Component & HTML", competitor: "Locked inside proprietary hosting" },
    ],
    highlights: [
      "Zero-retention draft workspace protects unreleased product photography.",
      "Built-in dual preview validates 16:9 desktop and 9:16 mobile before export.",
      "Start with $2.00 in free credits upon email verification.",
    ],
    faqs: [
      {
        question: "What is AI scrollytelling?",
        answer:
          "AI scrollytelling combines generative camera motion synthesis with scroll-synchronized playback so visitors control the narrative pace as they scroll.",
      },
    ],
    ecosystemLinks: [
      { label: "Live Galaxy S26 Ultra Benchmark", href: "/samsung-s26-ultra" },
      { label: "OrbitFlow vs LottieFiles", href: "/alternatives/lottie" },
      { label: "Engineering Methodology (/about)", href: "/about" },
    ],
    ctaLabel: "Open AI Scrollytelling Studio",
  },
};

export function getProgrammaticPage(
  kind: ProgrammaticKind,
  slug: string
): ProgrammaticSeoPageData | null {
  if (kind === "alternatives") {
    return ALTERNATIVE_PAGES[slug as AlternativeSlug] ?? null;
  }
  return USE_CASE_PAGES[slug as UseCaseSlug] ?? null;
}

export function getAllProgrammaticPages(): ProgrammaticSeoPageData[] {
  return [
    ...Object.values(ALTERNATIVE_PAGES),
    ...Object.values(USE_CASE_PAGES),
  ];
}
