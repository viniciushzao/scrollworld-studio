import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CommercialShowcasePage from "@/app/demonstracao-vendas/page";
import {
  buildCommercialMetadata,
  resolveSeoUrlLocale,
} from "@/services/seo/localized-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const seoLocale = resolveSeoUrlLocale(locale);
  return seoLocale ? buildCommercialMetadata(seoLocale) : {};
}

export default async function LocalizedCommercialShowcasePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!resolveSeoUrlLocale(locale)) {
    notFound();
  }
  return <CommercialShowcasePage />;
}
