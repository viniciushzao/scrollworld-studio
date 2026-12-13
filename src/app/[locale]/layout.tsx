import { notFound } from "next/navigation";
import { resolveSeoUrlLocale } from "@/services/seo/localized-metadata";

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: "pt" }, { locale: "es" }];
}

export default async function LocalizedLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!resolveSeoUrlLocale(locale)) {
    notFound();
  }
  return children;
}
