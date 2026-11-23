import { SITE_URL } from "@/constants/seo";

export * from "./structured-data";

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
