/**
 * Public Base URL & Internal Redirect Builder (Edge & Node Safe)
 *
 * Prevents container bind addresses (`0.0.0.0:3000`, `[::]:3000`, `127.0.0.1:3000`)
 * from leaking into HTTP `Location` redirects when running Next.js standalone
 * behind reverse proxies (Caddy / Cloudflare) with `HOSTNAME=0.0.0.0`.
 */

const BIND_ANY_HOSTNAMES = new Set(["0.0.0.0", "::", "[::]", "::ffff:0:0", "[::ffff:0:0]", ""]);
const DEV_ALLOWED_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const STRICT_HOST_HEADER_REGEX =
  /^[a-zA-Z0-9.-]+(?::\d{1,5})?$|^\[[0-9a-fA-F:]+\](?::\d{1,5})?$/;
const DEFAULT_PRODUCTION_ORIGIN = "https://orbitflow.space";
const DEFAULT_DEV_ORIGIN = "http://localhost:3000";

function parseSafeHttpOrigin(rawUrl: string | undefined | null): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (BIND_ANY_HOSTNAMES.has(parsed.hostname.toLowerCase())) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Resolves the canonical public origin for redirects and OAuth callbacks.
 * Strictly trusts explicit environment variables in production to prevent Host header poisoning.
 */
export function resolvePublicBaseUrl(req?: Request): string {
  const configuredOrigin =
    parseSafeHttpOrigin(process.env.NEXTAUTH_URL) ||
    parseSafeHttpOrigin(process.env.APP_URL) ||
    parseSafeHttpOrigin(process.env.NEXT_PUBLIC_APP_URL);

  if (configuredOrigin) {
    return configuredOrigin;
  }

  if (process.env.NODE_ENV === "production") {
    return DEFAULT_PRODUCTION_ORIGIN;
  }

  if (req) {
    let reqParsed: URL | null = null;
    try {
      reqParsed = new URL(req.url);
    } catch {
      reqParsed = null;
    }

    const rawProto = req.headers.get("x-forwarded-proto");
    const forwardedProto = rawProto ? rawProto.split(",")[0].trim().toLowerCase() : null;
    const proto = forwardedProto === "https" || (!forwardedProto && reqParsed?.protocol === "https:")
      ? "https"
      : "http";

    const rawHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
    if (rawHost) {
      const candidateHost = rawHost.split(",")[0].trim();
      if (STRICT_HOST_HEADER_REGEX.test(candidateHost)) {
        const headerOrigin = parseSafeHttpOrigin(`${proto}://${candidateHost}`);
        if (headerOrigin) {
          const parsedHeader = new URL(headerOrigin);
          const isDevLocal = DEV_ALLOWED_HOSTNAMES.has(parsedHeader.hostname.toLowerCase());
          const matchesReqHost =
            reqParsed !== null &&
            !BIND_ANY_HOSTNAMES.has(reqParsed.hostname.toLowerCase()) &&
            parsedHeader.host.toLowerCase() === reqParsed.host.toLowerCase();
          if (isDevLocal || matchesReqHost) {
            return headerOrigin;
          }
        }
      }
    }

    const reqOrigin = parseSafeHttpOrigin(req.url);
    if (reqOrigin) {
      return reqOrigin;
    }
  }

  return DEFAULT_DEV_ORIGIN;
}

/**
 * Builds an absolute same-origin URL anchored to `resolvePublicBaseUrl(req)`
 * while strictly blocking protocol-relative (`//`) and backslash (`/\`) redirects.
 */
export function buildPublicUrl(targetPath: string, req?: Request): URL {
  const baseOrigin = resolvePublicBaseUrl(req);
  const trimmed = typeof targetPath === "string" ? targetPath.trim() : "/";
  const safePath =
    !trimmed ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("\\") ||
    /[\x00-\x1F\x7F]/.test(trimmed)
      ? "/"
      : trimmed;

  const constructed = new URL(safePath, baseOrigin);
  if (constructed.origin !== baseOrigin) {
    return new URL("/", baseOrigin);
  }
  return constructed;
}
