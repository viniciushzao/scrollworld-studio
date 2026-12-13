import { canonicalUrl, localizedPath, type SeoUrlLocale } from "@/services/seo";
import {
  ALTERNATIVE_SLUGS,
  USE_CASE_SLUGS,
} from "@/lib/seo/programmatic-pages";

export type SitemapEntry = {
  url: string;
  lastModified?: string | Date;
};

const SEO_LOCALES: readonly SeoUrlLocale[] = ["en", "pt-BR", "es"];
const FIXED_LAST_MODIFIED = "2026-12-13";

export default function sitemap(): SitemapEntry[] {
  const localizedRoutes: string[] = [
    "/",
    "/about",
    "/samsung-s26-ultra",
    "/demonstracao-vendas",
    ...ALTERNATIVE_SLUGS.map((slug) => `/alternatives/${slug}`),
    ...USE_CASE_SLUGS.map((slug) => `/use-cases/${slug}`),
  ];

  const localizedEntries: SitemapEntry[] = localizedRoutes.flatMap((route) =>
    SEO_LOCALES.map((locale) => ({
      url: canonicalUrl(localizedPath(route, locale)),
      lastModified: FIXED_LAST_MODIFIED,
    }))
  );

  const legalEntries: SitemapEntry[] = [
    { url: canonicalUrl("/privacidade"), lastModified: FIXED_LAST_MODIFIED },
    { url: canonicalUrl("/termos"), lastModified: FIXED_LAST_MODIFIED },
  ];

  return [...localizedEntries, ...legalEntries];
}
