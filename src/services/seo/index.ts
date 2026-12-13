import type { Metadata } from "next";
import {
  SITE_URL,
  SITE_NAME,
  SITE_HANDLE,
  SITE_LOCALE,
  OG_IMAGE_PATH,
  OG_IMAGE_WIDTH,
  OG_IMAGE_HEIGHT,
} from "@/constants/seo";
import type { ProgrammaticSeoPageData } from "@/lib/seo/programmatic-pages";

export * from "./structured-data";

export type SeoUrlLocale = "en" | "pt-BR" | "es";

/**
 * Maps a clean public route path to its English root or localized subfolder (/pt, /es).
 */
export function localizedPath(path: string = "/", locale: SeoUrlLocale = "en"): string {
  const normalized = (path.startsWith("/") ? path : `/${path}`).replace(/\/+$/, "") || "/";
  if (locale === "en") return normalized;
  const prefix = locale === "pt-BR" ? "/pt" : "/es";
  return normalized === "/" ? prefix : `${prefix}${normalized}`;
}

/**
 * Builds a normalized, absolute canonical URL for any route path.
 */
export function canonicalUrl(path: string = "/"): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  if (cleanPath === "/") {
    return SITE_URL;
  }
  return `${SITE_URL}${cleanPath.replace(/\/+$/, "")}`;
}

/**
 * Builds canonical + hreflang alternates (en, pt-BR, es, x-default) for a public route.
 */
export function buildLocalizedAlternates(
  path: string = "/",
  locale: SeoUrlLocale = "en"
): NonNullable<Metadata["alternates"]> {
  return {
    canonical: canonicalUrl(localizedPath(path, locale)),
    languages: {
      en: canonicalUrl(localizedPath(path, "en")),
      "pt-BR": canonicalUrl(localizedPath(path, "pt-BR")),
      es: canonicalUrl(localizedPath(path, "es")),
      "x-default": canonicalUrl(localizedPath(path, "en")),
    },
  };
}

/**
 * Builds standardized OpenGraph, Twitter Card, canonical, and hreflang Metadata for programmatic SEO pages.
 */
export function buildProgrammaticMetadata(
  data: ProgrammaticSeoPageData,
  locale: SeoUrlLocale = "en"
): Metadata {
  const basePath = `/${data.kind}/${data.slug}`;
  const alternates = buildLocalizedAlternates(basePath, locale);
  const url = String(alternates.canonical);
  const ogLocale = locale === "pt-BR" ? "pt_BR" : locale === "es" ? "es_ES" : SITE_LOCALE;
  return {
    title: data.seoTitle,
    description: data.seoDescription,
    alternates,
    openGraph: {
      type: "article",
      locale: ogLocale,
      alternateLocale: ["en_US", "pt_BR", "es_ES"].filter((item) => item !== ogLocale),
      url,
      siteName: SITE_NAME,
      title: data.seoTitle,
      description: data.seoDescription,
      images: [
        {
          url: OG_IMAGE_PATH,
          width: OG_IMAGE_WIDTH,
          height: OG_IMAGE_HEIGHT,
          alt: `${data.seoTitle} — ${SITE_NAME}`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      site: SITE_HANDLE,
      creator: SITE_HANDLE,
      title: data.seoTitle,
      description: data.seoDescription,
      images: [OG_IMAGE_PATH],
    },
  };
}
