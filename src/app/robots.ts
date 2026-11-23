import { canonicalUrl } from "@/services/seo";

export type RobotsConfig = {
  rules: {
    userAgent?: string | string[];
    allow?: string | string[];
    disallow?: string | string[];
    crawlDelay?: number;
  }[];
  sitemap?: string | string[];
  host?: string;
};

export default function robots(): RobotsConfig {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/preview/"],
      },
    ],
    sitemap: canonicalUrl("/sitemap.xml"),
  };
}
