/**
 * Cloudflare R2 / S3 Streaming and HTTP 206 Partial Content Handlers
 */

import * as fs from "fs";
import * as path from "path";
import { Readable } from "stream";
import { StorageRangeResult } from "../types/pipeline";
import {
  DEFAULT_CACHE_CONTROL,
  inferContentType,
  sanitizeStorageKey,
  resolveSafeLocalPath,
} from "./r2-utils";

export interface S3StreamConfig {
  bucketName: string;
  isConfigured: boolean;
  localDevUploadDir: string;
  getS3Client: () => Promise<any>;
}

export async function getStorageObjectStream(
  config: S3StreamConfig,
  key: string,
  rangeHeader?: string | null
): Promise<StorageRangeResult> {
  const cleanKey = sanitizeStorageKey(key);
  const contentType = inferContentType(cleanKey);

  if (!config.isConfigured) {
    let localPath = resolveSafeLocalPath(config.localDevUploadDir, cleanKey);
    if (!fs.existsSync(localPath)) {
      const publicUploadsDir = path.resolve(process.cwd(), "public", "uploads");
      const publicGeneratedDir = path.resolve(process.cwd(), "public", "generated");
      const publicDemosDir = path.resolve(process.cwd(), "public", "demos");
      const altPath = resolveSafeLocalPath(path.join(process.cwd(), "public"), cleanKey);
      const isAllowedPublicMedia =
        altPath.startsWith(publicUploadsDir + path.sep) ||
        altPath.startsWith(publicGeneratedDir + path.sep) ||
        altPath.startsWith(publicDemosDir + path.sep);
      if (isAllowedPublicMedia && fs.existsSync(altPath)) localPath = altPath;
      else throw new Error(`File not found: ${cleanKey}`);
    }

    // Resolve canonical symlink to prevent out-of-bounds symlink traversal
    const canonicalPath = fs.realpathSync(localPath);
    const allowedRoots = [
      path.resolve(config.localDevUploadDir),
      path.resolve(process.cwd(), "public", "uploads"),
      path.resolve(process.cwd(), "public", "generated"),
      path.resolve(process.cwd(), "public", "demos"),
    ];
    const isConfined = allowedRoots.some(
      (root) => canonicalPath === root || canonicalPath.startsWith(root + path.sep)
    );
    if (!isConfined) {
      throw new Error(`Access denied: path traversal or symlink out of bounds: ${cleanKey}`);
    }

    const stats = fs.statSync(canonicalPath);
    const totalSize = stats.size;

    if (rangeHeader && rangeHeader.startsWith("bytes=")) {
      const spec = rangeHeader.replace(/^bytes=/, "").trim();
      const parts = spec.split("-");
      let rawStart: number;
      let rawEnd: number;

      if (parts[0] === "") {
        // Suffix byte range: bytes=-500000 (SEC-003)
        const suffixLength = parseInt(parts[1], 10);
        if (isNaN(suffixLength) || suffixLength <= 0 || totalSize === 0) {
          return {
            stream: Buffer.alloc(0),
            statusCode: 416,
            contentType,
            contentLength: 0,
            contentRange: `bytes */${totalSize}`,
            acceptRanges: "bytes",
            cacheControl: DEFAULT_CACHE_CONTROL,
            totalSize,
          };
        }
        rawStart = Math.max(0, totalSize - suffixLength);
        rawEnd = totalSize - 1;
      } else {
        rawStart = parseInt(parts[0], 10);
        if (isNaN(rawStart) || rawStart < 0 || rawStart >= totalSize || totalSize === 0) {
          return {
            stream: Buffer.alloc(0),
            statusCode: 416,
            contentType,
            contentLength: 0,
            contentRange: `bytes */${totalSize}`,
            acceptRanges: "bytes",
            cacheControl: DEFAULT_CACHE_CONTROL,
            totalSize,
          };
        }
        if (parts[1] !== undefined && parts[1].trim() !== "") {
          const parsedEnd = parseInt(parts[1], 10);
          if (isNaN(parsedEnd) || parsedEnd < rawStart) {
            return {
              stream: Buffer.alloc(0),
              statusCode: 416,
              contentType,
              contentLength: 0,
              contentRange: `bytes */${totalSize}`,
              acceptRanges: "bytes",
              cacheControl: DEFAULT_CACHE_CONTROL,
              totalSize,
            };
          }
          // Clamp oversized range end to totalSize - 1 per RFC 9110 (SEC-009)
          rawEnd = Math.min(parsedEnd, totalSize - 1);
        } else {
          rawEnd = totalSize - 1;
        }
      }

      const stream = fs.createReadStream(canonicalPath, { start: rawStart, end: rawEnd });
      return {
        stream,
        statusCode: 206,
        contentType,
        contentLength: rawEnd - rawStart + 1,
        contentRange: `bytes ${rawStart}-${rawEnd}/${totalSize}`,
        acceptRanges: "bytes",
        cacheControl: DEFAULT_CACHE_CONTROL,
        etag: `local_${stats.mtimeMs}`,
        totalSize,
      };
    }

    return {
      stream: fs.createReadStream(canonicalPath),
      statusCode: 200,
      contentType,
      contentLength: totalSize,
      acceptRanges: "bytes",
      cacheControl: DEFAULT_CACHE_CONTROL,
      etag: `local_${stats.mtimeMs}`,
      totalSize,
    };
  }

  const s3 = await config.getS3Client();
  const { GetObjectCommand, HeadObjectCommand } = await import("@aws-sdk/client-s3");
  const head = await s3.send(new HeadObjectCommand({ Bucket: config.bucketName, Key: cleanKey }));
  const totalSize = head.ContentLength || 0;

  try {
    const res = await s3.send(
      new GetObjectCommand({
        Bucket: config.bucketName,
        Key: cleanKey,
        Range: rangeHeader || undefined,
      })
    );

    return {
      stream: res.Body as any,
      statusCode: rangeHeader && res.ContentRange ? 206 : 200,
      contentType: res.ContentType || contentType,
      contentLength: res.ContentLength || totalSize,
      contentRange: res.ContentRange,
      acceptRanges: "bytes",
      cacheControl: res.CacheControl || DEFAULT_CACHE_CONTROL,
      etag: res.ETag?.replace(/"/g, ""),
      totalSize,
    };
  } catch (err: any) {
    // S3 range exception handling (SEC-012)
    if (
      err?.name === "InvalidRange" ||
      err?.$metadata?.httpStatusCode === 416 ||
      err?.name === "RangeNotSatisfiable" ||
      err?.message?.includes?.("RangeNotSatisfiable") ||
      err?.message?.includes?.("InvalidRange")
    ) {
      return {
        stream: Buffer.alloc(0),
        statusCode: 416,
        contentType,
        contentLength: 0,
        contentRange: `bytes */${totalSize}`,
        acceptRanges: "bytes",
        cacheControl: DEFAULT_CACHE_CONTROL,
        totalSize,
      };
    }
    throw err;
  }
}

export async function serveStorageMediaRangeResponse(
  config: S3StreamConfig,
  key: string,
  rangeHeader?: string | null
): Promise<Response> {
  try {
    const result = await getStorageObjectStream(config, key, rangeHeader);
    const headers = new Headers();
    headers.set("Content-Type", result.contentType);
    headers.set("Accept-Ranges", "bytes");
    headers.set("Cache-Control", result.cacheControl);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Content-Security-Policy", "default-src 'none'; media-src 'self' blob:; img-src 'self' data: blob:; style-src 'unsafe-inline'");
    headers.set("Cross-Origin-Resource-Policy", "cross-origin");
    if (result.etag) headers.set("ETag", result.etag);

    if (result.statusCode === 206 && result.contentRange) {
      headers.set("Content-Range", result.contentRange);
      headers.set("Content-Length", String(result.contentLength));
    } else if (result.statusCode === 200) {
      headers.set("Content-Length", String(result.contentLength));
    } else if (result.statusCode === 416) {
      headers.set("Content-Range", result.contentRange || "bytes */*");
      return new Response(null, { status: 416, headers });
    }

    let body: any = result.stream;
    if (result.stream && typeof (result.stream as any).pipe === "function") {
      body = Readable.toWeb(result.stream as Readable);
    }
    return new Response(body, { status: result.statusCode, headers });
  } catch (err: any) {
    if (
      err?.name === "InvalidRange" ||
      err?.$metadata?.httpStatusCode === 416 ||
      err?.name === "RangeNotSatisfiable" ||
      err?.message?.includes?.("RangeNotSatisfiable") ||
      err?.message?.includes?.("InvalidRange")
    ) {
      const headers = new Headers();
      headers.set("Accept-Ranges", "bytes");
      headers.set("Content-Range", "bytes */*");
      return new Response(null, { status: 416, headers });
    }
    return new Response(JSON.stringify({ error: err.message || "File not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }
}
