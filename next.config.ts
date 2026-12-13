import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

interface WebpackFallbackConfig {
  resolve?: {
    fallback?: Record<string, boolean | string | string[]>;
  };
}

function isSafePublicHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (!lower || lower.includes("*")) return false;
  if (lower === "localhost" || lower.endsWith(".local") || lower.endsWith(".internal")) return false;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(lower) || lower.includes(":")) return false;
  return true;
}

function resolveR2ConnectOrigin(): string {
  const raw = (process.env.R2_PUBLIC_DOMAIN || "").trim();
  if (!raw || /[\s;]/.test(raw)) return "";
  try {
    const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const parsed = new URL(withScheme);
    if (isProd && parsed.protocol !== "https:") return "";
    if (!isProd && parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    if (!isSafePublicHostname(parsed.hostname)) return "";
    return parsed.origin;
  } catch {
    return "";
  }
}

function buildCsp(frameAncestors: string): string {
  const prod = process.env.NODE_ENV === "production";
  const appUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "").trim().toLowerCase();
  const shouldUpgradeInsecure = prod && appUrl.startsWith("https://");
  const r2Origin = resolveR2ConnectOrigin();
  const connectSources = [
    "'self'",
    "blob:",
    "data:",
    "https://*.r2.cloudflarestorage.com",
    r2Origin,
    "https://api.stripe.com",
    "https://us.i.posthog.com",
    "https://challenges.cloudflare.com",
    "https://www.facebook.com",
    "https://connect.facebook.net",
    "https://www.google-analytics.com",
    "https://analytics.google.com",
    "https://stats.g.doubleclick.net",
    "https://*.google.com",
    "https://cloudflareinsights.com",
    !prod ? "ws: wss:" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return `
    default-src 'self';
    script-src 'self' 'unsafe-inline' ${!prod ? "'unsafe-eval'" : ""} https://challenges.cloudflare.com https://connect.facebook.net https://www.googletagmanager.com https://static.cloudflareinsights.com;
    style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
    img-src 'self' blob: data: https: https://www.facebook.com https://www.google-analytics.com https://www.googletagmanager.com;
    media-src 'self' blob: data: https:;
    font-src 'self' https://fonts.gstatic.com data:;
    connect-src ${connectSources};
    worker-src 'self' blob:;
    frame-ancestors ${frameAncestors};
    form-action 'self';
    base-uri 'self';
    object-src 'none';
    ${shouldUpgradeInsecure ? "upgrade-insecure-requests;" : ""}
  `
    .replace(/\s{2,}/g, " ")
    .trim();
}

function buildSecurityHeaders() {
  const prod = process.env.NODE_ENV === "production";
  return [
    { key: "Content-Security-Policy", value: buildCsp("'self'") },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "SAMEORIGIN" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
    ...(prod
      ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
      : []),
  ];
}

function buildImageRemotePatterns(): Array<{ protocol: "https"; hostname: string }> {
  const patterns: Array<{ protocol: "https"; hostname: string }> = [
    { protocol: "https", hostname: "orbitflow.space" },
    { protocol: "https", hostname: "www.orbitflow.space" },
    { protocol: "https", hostname: "lh3.googleusercontent.com" },
    { protocol: "https", hostname: "avatars.githubusercontent.com" },
  ];
  const r2AccountId = (process.env.R2_ACCOUNT_ID || "").trim();
  if (/^[a-zA-Z0-9-]+$/.test(r2AccountId)) {
    patterns.push({ protocol: "https", hostname: `${r2AccountId}.r2.cloudflarestorage.com` });
  }
  const r2Origin = resolveR2ConnectOrigin();
  if (r2Origin) {
    try {
      const host = new URL(r2Origin).hostname;
      if (isSafePublicHostname(host) && !patterns.some((p) => p.hostname === host)) {
        patterns.push({ protocol: "https", hostname: host });
      }
    } catch {}
  }
  return patterns;
}

const nextConfig: NextConfig = {
  output: isProd ? "standalone" : undefined,
  productionBrowserSourceMaps: false,
  reactStrictMode: true,
  poweredByHeader: false,
  eslint: {
    ignoreDuringBuilds: true,
  },
  serverExternalPackages: [
    "@prisma/client",
    "prisma",
    "bullmq",
    "ioredis",
    "pg",
    "@prisma/adapter-pg",
  ],
  webpack: (config: WebpackFallbackConfig, { isServer }: { isServer: boolean }): WebpackFallbackConfig => {
    if (!isServer) {
      config.resolve = config.resolve ?? {};
      config.resolve.fallback = {
        ...config.resolve.fallback,
        crypto: false,
        fs: false,
        path: false,
        os: false,
        stream: false,
        buffer: false,
      };
    }
    return config;
  },
  compress: true,
  generateEtags: true,
  images: {
    dangerouslyAllowSVG: false,
    contentDispositionType: "attachment",
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    remotePatterns: buildImageRemotePatterns(),
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "50mb",
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: buildSecurityHeaders(),
      },
      {
        source: "/uploads/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
        ],
      },
      {
        source: "/generated/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET, HEAD, OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "Range, Content-Type" },
          { key: "Access-Control-Expose-Headers", value: "Content-Length, Content-Range, Accept-Ranges" },
          { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
        ],
      },
      {
        source: "/downloads/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
        ],
      },
      {
        source: "/api/((?!upload).*)*",
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-store, max-age=0",
          },
        ],
      },
      {
        source: "/api/embed/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET, OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "Content-Type, Authorization" },
          { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
        ],
      },
      {
        source: "/embed/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET, OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "Content-Type, Authorization" },
          { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
          { key: "Content-Security-Policy", value: buildCsp("*") },
        ],
      },
    ];
  },
};

export default nextConfig;
