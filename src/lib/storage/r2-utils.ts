/**
 * Cloudflare R2 / S3 Storage Utilities and Sanitization Helpers
 */

import * as path from "path";

export const DEFAULT_CACHE_CONTROL = "public, max-age=31536000, immutable";

export function isUserOwnedProjectId(projectId?: string | null): boolean {
  return Boolean(
    projectId &&
    !projectId.startsWith("sample-") &&
    !projectId.startsWith("demo-") &&
    projectId !== "samsung-s26-ultra"
  );
}

export function decodeUrlStrict(raw: string): string | null {
  let decoded = "";
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  const hasTraversal = (val: string) =>
    val.includes("\0") || /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(val);
  if (hasTraversal(decoded)) return null;

  for (let pass = 0; pass < 4; pass++) {
    const next = decoded.replace(/(?:%[0-9a-fA-F]{2})+/g, (seq) => {
      try {
        return decodeURIComponent(seq);
      } catch {
        return seq;
      }
    });
    if (hasTraversal(next)) return null;
    if (next === decoded) return decoded;
    decoded = next;
  }
  return null;
}

export function normalizeR2KeyPath(rawKey: string): string {
  return rawKey
    .trim()
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/^\/+/, "");
}

export function getConfiguredR2CdnBases(): Array<{ origin: string; basePath: string }> {
  const env = typeof process !== "undefined" ? process.env : undefined;
  const rawValues = [
    env?.R2_PUBLIC_DOMAIN,
    env?.R2_PUBLIC_URL,
    env?.CLOUDFLARE_R2_PUBLIC_URL,
    env?.NEXT_PUBLIC_CDN_URL,
    env?.R2_ENDPOINT,
  ];
  const bases: Array<{ origin: string; basePath: string }> = [];
  const seen = new Set<string>();
  for (const raw of rawValues) {
    const trimmed = (raw || "").trim().replace(/\/+$/, "");
    if (!trimmed || trimmed.includes("media.scrollworld.app")) continue;
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(withProto);
      const entry = {
        origin: parsed.origin.toLowerCase(),
        basePath: parsed.pathname.replace(/\/+$/, ""),
      };
      const cacheKey = `${entry.origin}${entry.basePath}`;
      if (!seen.has(cacheKey)) {
        seen.add(cacheKey);
        bases.push(entry);
      }
    } catch {}
  }
  return bases;
}

export function stripR2BucketPrefix(normalizedKey: string): string {
  const env = typeof process !== "undefined" ? process.env : undefined;
  const bucket = (env?.R2_BUCKET_NAME || "scrollworld-media").trim();
  if (bucket && normalizedKey.startsWith(`${bucket}/`)) {
    return normalizedKey.slice(bucket.length + 1);
  }
  return normalizedKey;
}

export function normalizeMediaUrl(url?: string | null): string {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (trimmed.startsWith("https://media.scrollworld.app/")) {
    const key = trimmed.replace("https://media.scrollworld.app/", "");
    return `/api/upload?key=${encodeURIComponent(key)}`;
  }
  if (trimmed.startsWith("http://media.scrollworld.app/")) {
    const key = trimmed.replace("http://media.scrollworld.app/", "");
    return `/api/upload?key=${encodeURIComponent(key)}`;
  }
  return trimmed;
}

export function inferContentType(key: string): string {
  const ext = path.extname(key).toLowerCase().replace(/^\./, "");
  const mimeMap: Record<string, string> = {
    mp4: "video/mp4",
    webm: "video/webm",
    png: "image/png",
    webp: "image/webp",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    svg: "image/svg+xml",
    json: "application/json",
  };
  return mimeMap[ext] || "application/octet-stream";
}

export function sanitizeStorageKey(key: string): string {
  if (!key || typeof key !== "string") {
    throw new Error("Invalid storage key: must be a non-empty string");
  }
  const clean = key.replace(/^[\\\/]+/, "").replace(/\\/g, "/");
  if (clean.includes("..") || clean.split("/").some((segment) => segment === "." || segment === "..")) {
    throw new Error(`Invalid storage key: directory traversal attempt detected in "${key}"`);
  }
  const normalized = path.posix.normalize(clean);
  if (normalized.startsWith("../") || normalized === ".." || normalized.includes("/../")) {
    throw new Error(`Invalid storage key: directory traversal attempt detected in "${key}"`);
  }
  return normalized;
}

export function resolveSafeLocalPath(baseDir: string, key: string): string {
  const cleanKey = sanitizeStorageKey(key);
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(baseDir, cleanKey);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep) && resolvedTarget !== resolvedBase) {
    throw new Error(`Access Denied: path traversal outside target directory ("${cleanKey}")`);
  }
  return resolvedTarget;
}

export async function toBuffer(data: any, timeoutMs: number = 60000): Promise<Buffer> {
  if (!data) return Buffer.alloc(0);
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof Uint8Array) return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  if (typeof data === "string") return Buffer.from(data);

  if (typeof data.on === "function") {
    const chunks: Buffer[] = [];
    return new Promise((resolve, reject) => {
      let timer: NodeJS.Timeout | null = setTimeout(() => {
        timer = null;
        if (typeof data.destroy === "function") {
          data.destroy();
        }
        reject(new Error(`toBuffer timed out after ${timeoutMs}ms while reading stream`));
      }, timeoutMs);

      data.on("data", (c: any) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
      data.on("end", () => {
        if (timer) clearTimeout(timer);
        resolve(Buffer.concat(chunks));
      });
      data.on("error", (err: any) => {
        if (timer) clearTimeout(timer);
        reject(err);
      });
    });
  }

  if (typeof data.getReader === "function") {
    const reader = data.getReader();
    const chunks: Uint8Array[] = [];
    let timer: NodeJS.Timeout | null = null;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timer = null;
        reject(new Error(`toBuffer timed out after ${timeoutMs}ms while reading stream`));
      }, timeoutMs);
      if (typeof timer.unref === "function") timer.unref();
    });

    const readPromise = (async () => {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) chunks.push(value);
      }
      return Buffer.concat(chunks.map((c) => Buffer.from(c)));
    })();

    try {
      return await Promise.race([readPromise, timeoutPromise]);
    } finally {
      if (timer) clearTimeout(timer);
      if (typeof reader.cancel === "function") {
        void Promise.resolve(reader.cancel()).catch(() => {});
      }
    }
  }

  return Buffer.from(String(data));
}
