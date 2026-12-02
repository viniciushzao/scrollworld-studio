import { canonicalUrl } from "@/services/seo";

export type SitemapEntry = {
  url: string;
  lastModified?: string | Date;
  changeFrequency?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: number;
};

export default function sitemap(): SitemapEntry[] {
  const lastModified = new Date();

  return [
    {
      url: canonicalUrl("/"),
      lastModified,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: canonicalUrl("/samsung-s26-ultra"),
      lastModified,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: canonicalUrl("/login"),
      lastModified,
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: canonicalUrl("/termos"),
      lastModified,
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: canonicalUrl("/privacidade"),
      lastModified,
      changeFrequency: "monthly",
      priority: 0.3,
    },
  ];
}
