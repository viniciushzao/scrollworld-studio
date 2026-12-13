import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  USE_CASE_SLUGS,
  getProgrammaticPage,
} from "@/lib/seo/programmatic-pages";
import { buildProgrammaticMetadata } from "@/services/seo";
import { resolveSeoUrlLocale } from "@/services/seo/localized-metadata";
import { ProgrammaticLandingTemplate } from "@/components/seo/ProgrammaticLandingTemplate";

export const dynamicParams = false;

export function generateStaticParams() {
  return (["pt", "es"] as const).flatMap((locale) =>
    USE_CASE_SLUGS.map((slug) => ({ locale, slug }))
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const seoLocale = resolveSeoUrlLocale(locale);
  const data = getProgrammaticPage("use-cases", slug);
  return seoLocale && data ? buildProgrammaticMetadata(data, seoLocale) : {};
}

export default async function LocalizedUseCasePage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  if (!resolveSeoUrlLocale(locale)) notFound();
  const data = getProgrammaticPage("use-cases", slug);
  if (!data) notFound();

  return <ProgrammaticLandingTemplate data={data} />;
}
