import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SamsungS26UltraPage from "@/app/samsung-s26-ultra/page";
import {
  buildS26Metadata,
  resolveSeoUrlLocale,
} from "@/services/seo/localized-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const seoLocale = resolveSeoUrlLocale(locale);
  return seoLocale ? buildS26Metadata(seoLocale) : {};
}

export default async function LocalizedSamsungS26UltraPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!resolveSeoUrlLocale(locale)) {
    notFound();
  }
  return <SamsungS26UltraPage />;
}
