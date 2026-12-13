import type { Metadata } from "next";
import { notFound } from "next/navigation";
import HomePage from "@/app/page";
import {
  buildHomeMetadata,
  resolveSeoUrlLocale,
} from "@/services/seo/localized-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const seoLocale = resolveSeoUrlLocale(locale);
  if (!seoLocale) return {};
  return {
    ...buildHomeMetadata(seoLocale),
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
}

export default async function LocalizedHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!resolveSeoUrlLocale(locale)) {
    notFound();
  }
  return <HomePage />;
}
