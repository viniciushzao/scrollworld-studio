import type { Metadata } from "next";
import { LegalDocumentPage } from "@/components/legal/LegalDocumentPage";
import { canonicalUrl } from "@/services/seo";

const PRIVACY_CANONICAL = canonicalUrl("/privacidade");

export const metadata: Metadata = {
  title: "Política de Privacidade",
  description: "Política de Privacidade (LGPD/GDPR), retenção e direitos dos titulares no Orbit Flow Space.",
  alternates: { canonical: PRIVACY_CANONICAL },
  openGraph: {
    title: "Política de Privacidade | Orbit Flow Space",
    description: "Política de Privacidade (LGPD/GDPR), retenção e direitos dos titulares no Orbit Flow Space.",
    url: PRIVACY_CANONICAL,
  },
};

export default function PrivacyPage() {
  return <LegalDocumentPage tab="privacy" />;
}
