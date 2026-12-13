import {
  SITE_URL,
  SITE_NAME,
  SITE_DESCRIPTION,
  SITE_SAME_AS_URLS,
  OG_IMAGE_PATH,
} from "@/constants/seo";

export function generateWebSiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: SITE_NAME,
    alternateName: ["OrbitFlow", "OrbitFlow Space", "OrbitFlow AI Scrollytelling"],
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    publisher: { "@id": `${SITE_URL}/#organization` },
    potentialAction: {
      "@type": "SearchAction",
      target: `${SITE_URL}/studio?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };
}

export function generateOrganizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: SITE_NAME,
    alternateName: ["OrbitFlow", "OrbitFlow Space"],
    url: SITE_URL,
    logo: {
      "@type": "ImageObject",
      url: `${SITE_URL}${OG_IMAGE_PATH}`,
      width: 1200,
      height: 630,
    },
    image: `${SITE_URL}${OG_IMAGE_PATH}`,
    description: SITE_DESCRIPTION,
    founder: {
      "@type": "Person",
      name: "Vinícius Proença",
    },
    address: {
      "@type": "PostalAddress",
      addressCountry: "BR",
    },
    areaServed: "Worldwide",
    sameAs: [...SITE_SAME_AS_URLS],
  };
}

export function generateSoftwareApplicationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": `${SITE_URL}/#software`,
    name: SITE_NAME,
    alternateName: ["OrbitFlow", "OrbitFlow Space", "OrbitFlow AI Scrollytelling"],
    applicationCategory: "MultimediaApplication",
    operatingSystem: "Web, iOS, Android, Windows, macOS",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    publisher: { "@id": `${SITE_URL}/#organization` },
    sameAs: [...SITE_SAME_AS_URLS],
    featureList: [
      "Hardware-accelerated 60 FPS video scrubbing",
      "Ultra-low latency GOP-8 frame indexing",
      "AI continuous camera trajectory synthesis from 2-6 photos",
      "Automated narrative and visual keyframe orchestration",
      "Zero layout shift, 2.1MB download vs 80MB WebGL",
      "Universal embed for Web Components, React, Next.js, and Shopify",
    ],
  };
}

export const LANDING_FAQ_ITEMS = [
  {
    question: "What is OrbitFlow Studio (orbitflow.space)?",
    answer:
      "OrbitFlow Studio is an AI scrollytelling and 60 FPS scroll-driven web video engine. It converts 2 to 6 static product photos or prompts into frame-locked interactive web experiences without heavy WebGL bundles.",
  },
  {
    question: "How does OrbitFlow compare to Three.js or Spline 3D on mobile?",
    answer:
      "Traditional Three.js and Spline 3D scenes often require 40MB to 80MB of geometry and shaders, causing mobile lag. OrbitFlow Studio delivers a 2.1MB GOP-8 hardware-decoded stream at native 60 FPS with zero layout shift.",
  },
  {
    question: "Can I build an Apple-style scroll video product page without coding shaders?",
    answer:
      "Yes. Upload 2 to 6 images in OrbitFlow Studio, choose a camera motion preset, and export a production-ready embed for Next.js, React, Shopify, Webflow, or plain HTML.",
  },
  {
    question: "How much does OrbitFlow Studio cost to start?",
    answer:
      "New accounts receive $2.00 in free welcome credits after email verification. Each AI transition connector costs $1.91, with pay-as-you-go top-ups starting at $10.",
  },
  {
    question: "Does OrbitFlow Studio work with Shopify, Webflow, React, and Next.js?",
    answer:
      "Yes. OrbitFlow Studio exports universal Web Components, React/Next.js components, Shopify/Webflow snippets, and standalone HTML bundles.",
  },
  {
    question: "Why is GOP-8 encoding critical for 60 FPS scroll scrubbing?",
    answer:
      "Standard MP4 videos place keyframes every 250 frames, causing stuttering during reverse scroll. OrbitFlow Studio encodes with GOP-8 keyframe intervals for instant frame-accurate bidirectional scrubbing.",
  },
] as const;

export function generateFaqPageJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${SITE_URL}/#faq`,
    mainEntity: LANDING_FAQ_ITEMS.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

export function generateGalaxyS26CaseStudyJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    name: "Galaxy S26 Ultra - 60 FPS Scroll Video Showcase",
    headline: "Galaxy S26 Ultra: Interactive 60 FPS Scroll-Driven Spatial Video Showcase",
    description:
      "Frame-accurate 60 FPS scroll scrubbing showcase demonstrating the Galaxy S26 Ultra titanium chassis and 200MP zoom.",
    url: `${SITE_URL}/samsung-s26-ultra`,
    image: `${SITE_URL}${OG_IMAGE_PATH}`,
    author: { "@id": `${SITE_URL}/#organization` },
    publisher: { "@id": `${SITE_URL}/#organization` },
  };
}

export function generateGalaxyS26VideoObjectJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: "Samsung Galaxy S26 Ultra 60 FPS Scroll Scrub Showcase",
    description:
      "Interactive Samsung Galaxy S26 Ultra presentation with 60 FPS continuous decoding and GOP-8 video compression generated by OrbitFlow Studio.",
    thumbnailUrl: [
      `${SITE_URL}/generated/samsung_s26_scene1_start.png`,
      `${SITE_URL}/generated/samsung_s26_scene1_mid.png`,
      `${SITE_URL}/generated/samsung_s26_scene1_end.png`,
    ],
    uploadDate: "2026-10-10T00:00:00Z",
    duration: "PT4S",
    contentUrl: `${SITE_URL}/generated/samsung_s26_desktop_hd.mp4`,
    embedUrl: `${SITE_URL}/samsung-s26-ultra`,
  };
}
