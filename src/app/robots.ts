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

const PRIVATE_DISALLOW = ["/api/", "/*?q="];

export default function robots(): RobotsConfig {
  return {
    rules: [
      {
        userAgent: [
          "Googlebot",
          "Bingbot",
          "GPTBot",
          "OAI-SearchBot",
          "ChatGPT-User",
          "PerplexityBot",
          "ClaudeBot",
          "Google-Extended",
          "*",
        ],
        allow: "/",
        disallow: PRIVATE_DISALLOW,
      },
    ],
    sitemap: canonicalUrl("/sitemap.xml"),
    host: canonicalUrl("/"),
  };
}
