import { SITE_URL, SITE_NAME, SITE_DESCRIPTION } from "@/constants/seo";

export function generateWebSiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    potentialAction: {
      "@type": "SearchAction",
      target: `${SITE_URL}/studio?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };
}

export function generateSoftwareApplicationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: SITE_NAME,
    applicationCategory: "MultimediaApplication",
    operatingSystem: "Web, iOS, Android, Windows, macOS",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    featureList: [
      "Hardware-accelerated 60 FPS video scrubbing",
      "Ultra-low latency frame indexing",
      "AI continuous camera trajectory synthesis",
      "Automated narrative and visual keyframe orchestration",
      "Zero layout shift, 2.1MB download vs 80MB WebGL",
      "Universal embed for Web Components, React, Next.js, and Shopify",
    ],
  };
}

export function generateGalaxyS26CaseStudyJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    name: "Galaxy S26 Ultra - 60 FPS Scroll Video Showcase",
    headline: "Galaxy S26 Ultra: Demonstração de Vídeo Espacial Interativo Dirigido por Scroll",
    description:
      "Experiência de rolagem a 60 FPS com motor de scrubbing frame-accurate demonstrando o Galaxy S26 Ultra em titânio e zoom de 200MP.",
    url: `${SITE_URL}/`,
    image: `${SITE_URL}/generated/samsung_s26_scene1_start.png`,
    author: {
      "@type": "Organization",
      name: SITE_NAME,
      url: SITE_URL,
    },
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      url: SITE_URL,
    },
  };
}

export function generateGalaxyS26VideoObjectJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: "Samsung Galaxy S26 Ultra 60 FPS Scroll Scrub Showcase",
    description:
      "Apresentação interativa do Samsung Galaxy S26 Ultra com decodificação contínua a 60 FPS e compressão de vídeo GOP 8 gerada pelo OrbitFlow Studio.",
    thumbnailUrl: [
      `${SITE_URL}/generated/samsung_s26_scene1_start.png`,
      `${SITE_URL}/generated/samsung_s26_scene1_mid.png`,
      `${SITE_URL}/generated/samsung_s26_scene1_end.png`,
    ],
    uploadDate: "2026-10-10T00:00:00Z",
    duration: "PT4S",
    contentUrl: `${SITE_URL}/generated/samsung_s26_desktop_gop8.mp4`,
    embedUrl: `${SITE_URL}/samsung-s26-ultra`,
    interactionStatistic: {
      "@type": "InteractionCounter",
      interactionType: { "@type": "WatchAction" },
      userInteractionCount: 14820,
    },
  };
}
