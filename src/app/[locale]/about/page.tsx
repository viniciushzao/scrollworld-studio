import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AboutPage from "@/app/about/page";
import {
  buildAboutMetadata,
  resolveSeoUrlLocale,
} from "@/services/seo/localized-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const seoLocale = resolveSeoUrlLocale(locale);
  return seoLocale ? buildAboutMetadata(seoLocale) : {};
}

export default async function LocalizedAboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!resolveSeoUrlLocale(locale)) {
    notFound();
  }
  return <AboutPage />;
}
