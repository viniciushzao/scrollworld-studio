import type { Metadata } from "next";
import { LandingView } from "@/components/landing/LandingView";
import { buildHomeMetadata } from "@/services/seo/localized-metadata";
import {
  generateOrganizationJsonLd,
  generateSoftwareApplicationJsonLd,
  generateGalaxyS26CaseStudyJsonLd,
  generateGalaxyS26VideoObjectJsonLd,
  generateWebSiteJsonLd,
  generateFaqPageJsonLd,
} from "@/services/seo";

export const metadata: Metadata = {
  ...buildHomeMetadata("en"),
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
  const organizationJsonLd = generateOrganizationJsonLd();
  const websiteJsonLd = generateWebSiteJsonLd();
  const softwareAppJsonLd = generateSoftwareApplicationJsonLd();
  const faqPageJsonLd = generateFaqPageJsonLd();
  const galaxyCaseStudyJsonLd = generateGalaxyS26CaseStudyJsonLd();
  const galaxyVideoJsonLd = generateGalaxyS26VideoObjectJsonLd();

  return (
    <>
      {/* Schema.org Structured Data (JSON-LD) for SEO */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd).replace(/</g, "\\u003c") }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd).replace(/</g, "\\u003c") }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareAppJsonLd).replace(/</g, "\\u003c") }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqPageJsonLd).replace(/</g, "\\u003c") }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(galaxyCaseStudyJsonLd).replace(/</g, "\\u003c") }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(galaxyVideoJsonLd).replace(/</g, "\\u003c") }}
      />

      {/* Main Landing Page Experience */}
      <LandingView />
    </>
  );
}
