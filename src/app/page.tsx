import type { Metadata } from "next";
import { LandingView } from "@/components/landing/LandingView";
import {
  SITE_URL,
  SITE_NAME,
  SITE_HANDLE,
  SITE_TITLE_DEFAULT,
  SITE_KEYWORDS,
  OG_IMAGE_PATH,
  OG_IMAGE_WIDTH,
  OG_IMAGE_HEIGHT,
  AUTHOR_NAME,
} from "@/constants/seo";
import {
  generateSoftwareApplicationJsonLd,
  generateGalaxyS26CaseStudyJsonLd,
  generateGalaxyS26VideoObjectJsonLd,
  generateWebSiteJsonLd,
} from "@/services/seo";

const LANDING_DESCRIPTION =
  "OrbitFlow Studio generates continuous frame-locked 60 FPS interactive video worlds with generative AI, zero buffering, and instant scroll-driven playback.";

export const metadata: Metadata = {
  title: SITE_TITLE_DEFAULT,
  description: LANDING_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  authors: [{ name: AUTHOR_NAME, url: SITE_URL }],
  alternates: {
    canonical: SITE_URL,
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    alternateLocale: ["pt_BR", "zh_CN"],
    url: SITE_URL,
    siteName: SITE_NAME,
    title: SITE_TITLE_DEFAULT,
    description: LANDING_DESCRIPTION,
    images: [
      {
        url: OG_IMAGE_PATH,
        width: OG_IMAGE_WIDTH,
        height: OG_IMAGE_HEIGHT,
        alt: "OrbitFlow Studio - Galaxy S26 Ultra 60 FPS Showcase",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    site: SITE_HANDLE,
    creator: SITE_HANDLE,
    title: SITE_TITLE_DEFAULT,
    description: LANDING_DESCRIPTION,
    images: [OG_IMAGE_PATH],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export default function HomePage() {
  const websiteJsonLd = generateWebSiteJsonLd();
  const softwareAppJsonLd = generateSoftwareApplicationJsonLd();
  const galaxyCaseStudyJsonLd = generateGalaxyS26CaseStudyJsonLd();
  const galaxyVideoJsonLd = generateGalaxyS26VideoObjectJsonLd();

  return (
    <>
      {/* Schema.org Structured Data (JSON-LD) for SEO */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareAppJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(galaxyCaseStudyJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(galaxyVideoJsonLd) }}
      />

      {/* Main Landing Page Experience */}
      <LandingView />
    </>
  );
}
