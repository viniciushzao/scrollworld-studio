import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

interface WebpackFallbackConfig {
  resolve?: {
    fallback?: Record<string, boolean | string | string[]>;
  };
}

function resolveR2ConnectOrigin(): string {
  const raw = (process.env.R2_PUBLIC_DOMAIN || "").trim();
  if (!raw || /[\s;]/.test(raw)) return "";
  try {
    const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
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
    !prod ? "ws: wss:" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return `
    default-src 'self';
    script-src 'self' 'unsafe-inline' ${!prod ? "'unsafe-eval'" : ""} https://challenges.cloudflare.com https://connect.facebook.net https://www.googletagmanager.com;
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
    { key: "X-XSS-Protection", value: "1; mode=block" },
    ...(prod
      ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
      : []),
  ];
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
  images: {
    dangerouslyAllowSVG: false,
    contentDispositionType: "attachment",
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
    ],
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
