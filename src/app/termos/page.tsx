import type { Metadata } from "next";
import { LegalDocumentPage } from "@/components/legal/LegalDocumentPage";
import { canonicalUrl } from "@/services/seo";

const TERMS_CANONICAL = canonicalUrl("/termos");

export const metadata: Metadata = {
  title: "Termos de Uso",
  description: "Termos de Uso e condições de operação da plataforma Orbit Flow Space.",
  alternates: { canonical: TERMS_CANONICAL },
  openGraph: {
    title: "Termos de Uso | Orbit Flow Space",
    description: "Termos de Uso e condições de operação da plataforma Orbit Flow Space.",
    url: TERMS_CANONICAL,
  },
};

export default function TermsPage() {
  return <LegalDocumentPage tab="terms" />;
}
