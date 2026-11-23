/**
 * SSRF & Network Security Guard
 */

import dns from "dns";
import http from "node:http";
import https from "node:https";
import { z } from "zod";
import {
  IPRange, BLOCKED_IPV4_RANGES, isBlockedIPv4, parseIPv6Hextets, isBlockedIPv6, isBlockedIp,
} from "./ip-range-validator";

export type { IPRange };
export { BLOCKED_IPV4_RANGES, isBlockedIPv4, parseIPv6Hextets, isBlockedIPv6, isBlockedIp };

export const BLOCKED_HOSTNAMES = new Set([
  "localhost", "localhost.localdomain", "local", "broadcasthost",
  "ip6-localhost", "ip6-loopback", "instance-data",
  "metadata.google.internal", "metadata.internal", "169.254.169.254", "metadata",
]);

export const BLOCKED_TLD_SUFFIXES = [
  ".local", ".localhost", ".internal", ".lan", ".corp",
  ".home", ".intranet", ".test", ".invalid", ".example",
];

const SENSITIVE_REDIRECT_HEADERS = new Set([
  "authorization", "cookie", "x-api-key", "x-internal-secret", "proxy-authorization",
]);

export interface UrlValidationResult {
  valid: boolean;
  error?: string;
  cleanUrl?: string;
  hostname?: string;
}

export function validateBrandUrl(inputUrl: string): UrlValidationResult {
  if (!inputUrl || typeof inputUrl !== "string") {
    return { valid: false, error: "URL must be a non-empty string" };
  }
  const trimmed = inputUrl.trim();
  if (trimmed.length > 2048) {
    return { valid: false, error: "URL exceeds maximum length of 2048 characters" };
  }

  let parsed: URL;
  try {
    const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
    parsed = new URL(hasScheme ? trimmed : `https://${trimmed}`);
  } catch {
    return { valid: false, error: "Invalid URL syntax" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { valid: false, error: `Disallowed protocol: ${parsed.protocol}. Only http: and https: are permitted.` };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: "URLs containing embedded user credentials are not allowed" };
  }
  if (parsed.port && parsed.port !== "80" && parsed.port !== "443") {
    return { valid: false, error: `Disallowed port: ${parsed.port}. Only standard HTTP/HTTPS ports (80, 443) are allowed.` };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\.+|\.+$/g, "");
  if (!hostname) return { valid: false, error: "Hostname cannot be empty" };
  if (BLOCKED_HOSTNAMES.has(hostname)) return { valid: false, error: `Access to internal host '${hostname}' is forbidden` };

  for (const suffix of BLOCKED_TLD_SUFFIXES) {
    if (hostname.endsWith(suffix) || hostname === suffix.slice(1)) {
      return { valid: false, error: `Access to internal domain '${suffix}' is forbidden` };
    }
  }

  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(hostname) && isBlockedIPv4(hostname)) {
    return { valid: false, error: `Access to private/reserved IP '${hostname}' is forbidden` };
  }

  const cleanIpv6 = hostname.replace(/^\[|\]$/g, "");
  if (cleanIpv6.includes(":") && isBlockedIPv6(cleanIpv6)) {
    return { valid: false, error: `Access to private/reserved IPv6 '${hostname}' is forbidden` };
  }

  if (/^(0x[0-9a-f]+|\d+)$/i.test(hostname)) {
    return { valid: false, error: "Numeric or hex obfuscated IP addresses are forbidden" };
  }

  return { valid: true, cleanUrl: parsed.toString(), hostname };
}

export async function resolveAndValidateDns(
  hostname: string
): Promise<{ safe: boolean; reason?: string; resolvedIps?: string[] }> {
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(hostname)) {
    return isBlockedIPv4(hostname)
      ? { safe: false, reason: `Direct access to blocked private/reserved IPv4: ${hostname}` }
      : { safe: true, resolvedIps: [hostname] };
  }

  const cleanIpv6 = hostname.replace(/^\[|\]$/g, "");
  if (cleanIpv6.includes(":")) {
    return isBlockedIPv6(cleanIpv6)
      ? { safe: false, reason: `Direct access to blocked private/reserved IPv6: ${cleanIpv6}` }
      : { safe: true, resolvedIps: [cleanIpv6] };
  }

  try {
    const addresses = await dns.promises.lookup(hostname, { all: true, verbatim: true });
    if (!addresses || addresses.length === 0) {
      return { safe: false, reason: `Could not resolve DNS for host: ${hostname}` };
    }

    const resolvedIps: string[] = [];
    for (const record of addresses) {
      resolvedIps.push(record.address);
      if (record.family === 4 && isBlockedIPv4(record.address)) {
        return { safe: false, reason: `Host ${hostname} resolves to blocked IPv4: ${record.address}`, resolvedIps };
      }
      if (record.family === 6 && isBlockedIPv6(record.address)) {
        return { safe: false, reason: `Host ${hostname} resolves to blocked IPv6: ${record.address}`, resolvedIps };
      }
    }
    return { safe: true, resolvedIps };
  } catch (err: any) {
    return { safe: false, reason: `DNS lookup failure for host ${hostname}: ${err?.message || err}` };
  }
}

export async function isSafePublicUrl(
  urlStr: string
): Promise<{ safe: boolean; reason?: string; resolvedIp?: string }> {
  const initialCheck = validateBrandUrl(urlStr);
  if (!initialCheck.valid || !initialCheck.hostname) {
    return { safe: false, reason: initialCheck.error };
  }

  const result = await resolveAndValidateDns(initialCheck.hostname);
  return result.safe
    ? { safe: true, resolvedIp: result.resolvedIps?.[0] }
    : { safe: false, reason: result.reason, resolvedIp: result.resolvedIps?.[0] };
}

function stripSensitiveHeaders(headers?: HeadersInit): Record<string, string> {
  const sanitized: Record<string, string> = {};
  if (!headers) return sanitized;
  if (typeof (headers as any).forEach === "function") {
    (headers as any).forEach((val: string, key: string) => {
      if (!SENSITIVE_REDIRECT_HEADERS.has(key.toLowerCase())) sanitized[key] = val;
    });
  } else if (Array.isArray(headers)) {
    for (const [k, v] of headers) {
      if (!SENSITIVE_REDIRECT_HEADERS.has(k.toLowerCase())) sanitized[k] = v;
    }
  } else {
    for (const [k, v] of Object.entries(headers)) {
      if (v !== undefined && !SENSITIVE_REDIRECT_HEADERS.has(k.toLowerCase())) sanitized[k] = String(v);
    }
  }
  return sanitized;
}

function pinnedRequest(
  url: URL,
  resolvedIp: string,
  options: RequestInit & { maxResponseBytes?: number },
  signal: AbortSignal
): Promise<Response> {
  const maxBytes = options.maxResponseBytes ?? 100 * 1024 * 1024;
  return new Promise((resolve, reject) => {
    const transport = url.protocol === "https:" ? https : http;
    const family = resolvedIp.includes(":") ? 6 : 4;

    const customLookup = (
      _hostname: string,
      lookupOpts: unknown,
      cb: (err: Error | null, res: any, family?: number) => void
    ) => {
      const callback = typeof lookupOpts === "function" ? lookupOpts : cb;
      const isAll = lookupOpts && typeof lookupOpts === "object" && (lookupOpts as any).all;
      callback(null, isAll ? [{ address: resolvedIp, family }] : resolvedIp, isAll ? undefined : family);
    };

    const headers: Record<string, string> = {
      "User-Agent": "ScrollWorld-Studio-Bot/1.0 (+https://scrollworld.studio/bot-info)",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
      Host: url.host,
    };
    if (options.headers) {
      if (typeof (options.headers as any).forEach === "function") {
        (options.headers as any).forEach((val: string, key: string) => { headers[key] = val; });
      } else if (Array.isArray(options.headers)) {
        for (const [k, v] of options.headers) headers[k] = v;
      } else {
        Object.assign(headers, options.headers);
      }
    }

    const req = transport.request(
      url,
      { method: options.method || "GET", headers, lookup: customLookup, servername: url.hostname },
      (res) => {
        const chunks: Buffer[] = [];
        let totalReceived = 0;
        let exceededLimit = false;

        res.on("data", (chunk) => {
          if (exceededLimit) return;
          const buf = Buffer.from(chunk);
          totalReceived += buf.length;
          if (totalReceived > maxBytes) {
            exceededLimit = true;
            req.destroy(new Error(`Response body exceeded maximum allowed size of ${maxBytes} bytes`));
            return;
          }
          chunks.push(buf);
        });
        res.on("end", () => {
          if (exceededLimit) return;
          const responseHeaders = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (v) {
              if (Array.isArray(v)) for (const item of v) responseHeaders.append(k, item);
              else responseHeaders.set(k, v);
            }
          }
          resolve(
            new Response(Buffer.concat(chunks), {
              status: res.statusCode || 200,
              statusText: res.statusMessage || "OK",
              headers: responseHeaders,
            })
          );
        });
      }
    );

    req.on("error", (err: any) => {
      if (signal.aborted) {
        const abortErr = new Error("The operation was aborted");
        abortErr.name = "AbortError";
        reject(abortErr);
      } else {
        reject(err);
      }
    });

    if (signal) {
      if (signal.aborted) req.destroy(new Error("The operation was aborted"));
      else signal.addEventListener("abort", () => req.destroy(new Error("The operation was aborted")), { once: true });
    }

    if (options.body && (typeof options.body === "string" || Buffer.isBuffer(options.body))) {
      req.write(options.body);
    }
    req.end();
  });
}

export async function safeFetch(
  urlStr: string,
  options: RequestInit & { maxRedirects?: number; timeoutMs?: number; maxResponseBytes?: number } = {}
): Promise<Response> {
  const maxRedirects = options.maxRedirects ?? 3;
  const timeoutMs = options.timeoutMs ?? 10000;
  let currentUrl = urlStr;
  let currentOptions = { ...options };
  let redirectsCount = 0;

  while (redirectsCount <= maxRedirects) {
    const brandCheck = validateBrandUrl(currentUrl);
    if (!brandCheck.valid || !brandCheck.hostname) {
      throw new Error(`SSRF Prevention: Refused to fetch unsafe URL (${brandCheck.error})`);
    }

    const dnsCheck = await resolveAndValidateDns(brandCheck.hostname);
    const resolvedIp = dnsCheck.resolvedIps?.[0];
    if (!dnsCheck.safe || !resolvedIp) {
      throw new Error(`SSRF Prevention: Refused to fetch unsafe URL (${dnsCheck.reason || "Unsafe host"})`);
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    let abortListener: (() => void) | null = null;
    if (currentOptions.signal) {
      if (currentOptions.signal.aborted) controller.abort(currentOptions.signal.reason);
      else {
        abortListener = () => controller.abort(currentOptions.signal!.reason);
        currentOptions.signal.addEventListener("abort", abortListener);
      }
    }

    try {
      const parsedCurrent = new URL(currentUrl);
      const response = await pinnedRequest(parsedCurrent, resolvedIp, currentOptions, controller.signal);

      clearTimeout(timeoutId);
      if (currentOptions.signal && abortListener) {
        currentOptions.signal.removeEventListener("abort", abortListener);
      }

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        if (!location) throw new Error(`Redirect response (${response.status}) missing Location header`);

        redirectsCount++;
        if (redirectsCount > maxRedirects) throw new Error(`Exceeded maximum allowed redirects (${maxRedirects})`);

        const nextUrl = new URL(location, currentUrl);
        if (nextUrl.origin !== parsedCurrent.origin && currentOptions.headers) {
          currentOptions = { ...currentOptions, headers: stripSensitiveHeaders(currentOptions.headers) };
        }
        currentUrl = nextUrl.toString();
        continue;
      }

      return response;
    } catch (err: any) {
      clearTimeout(timeoutId);
      if (currentOptions.signal && abortListener) {
        currentOptions.signal.removeEventListener("abort", abortListener);
      }
      if (err.name === "AbortError") {
        if (currentOptions.signal?.aborted) throw err;
        throw new Error(`Request timed out after ${timeoutMs}ms`);
      }
      throw err;
    }
  }

  throw new Error("Too many redirects");
}

export const BrandIntakeUrlSchema = z.string().min(1, "URL is required").max(2048).refine(
  (url) => validateBrandUrl(url).valid,
  { message: "Invalid URL or unauthorized host (SSRF protection enabled)" }
);
