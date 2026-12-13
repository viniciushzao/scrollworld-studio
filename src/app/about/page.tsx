import type { Metadata } from "next";
import { AboutContent } from "@/components/seo/AboutContent";
import { buildAboutMetadata } from "@/services/seo/localized-metadata";
import { generateOrganizationJsonLd } from "@/services/seo";

export const metadata: Metadata = buildAboutMetadata("en");

export default function AboutPage() {
  const organizationJsonLd = generateOrganizationJsonLd();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(organizationJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <AboutContent />
    </>
  );
}
