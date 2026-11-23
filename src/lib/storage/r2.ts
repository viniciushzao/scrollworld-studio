/**
 * Cloudflare R2 / AWS S3 High-Performance Storage Client
 * Enterprise Media Asset Layer for ScrollWorld Studio
 */

import * as fs from "fs";
import * as path from "path";
import type { ListObjectsV2CommandOutput, S3Client } from "@aws-sdk/client-s3";
import {
  StorageUploadOptions,
  StorageUploadResult,
  StorageRangeResult,
  PresignedUploadResult,
  PresignedDownloadResult,
} from "../types/pipeline";
import {
  DEFAULT_CACHE_CONTROL,
  inferContentType,
  sanitizeStorageKey,
  toBuffer,
} from "./r2-utils";
import {
  getStorageObjectStream,
  serveStorageMediaRangeResponse,
  S3StreamConfig,
} from "./r2-stream";
import {
  saveLocalFallbackUpload,
  saveLocalFallbackBuffer,
  checkLocalFallbackExists,
  deleteLocalFallbackPrefix,
  deleteLocalFallbackAsset,
  getLocalFallbackMetadata,
} from "./r2-local-fallback";

export * from "./r2-utils";
export * from "./r2-stream";

function normalizePublicCdnUrl(raw?: string): string {
  const trimmed = (raw || "").trim().replace(/\/+$/, "");
  if (!trimmed || trimmed.includes("media.scrollworld.app")) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function buildLocalApiUploadUrl(cleanKey: string): string {
  return `/api/upload?key=${encodeURIComponent(cleanKey)}`;
}

export class CloudflareR2Client {
  private bucketName: string;
  private publicCdnUrl: string;
  private isConfiguredState: boolean;
  private localDevUploadDir: string;
  private s3ClientInstance: S3Client | null = null;
  private lastSecretKey: string = "";

  constructor() {
    const accountId = process.env.R2_ACCOUNT_ID || "";
    const accessKeyId = process.env.R2_ACCESS_KEY_ID || "";
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || "";
    this.bucketName = process.env.R2_BUCKET_NAME || "scrollworld-media";
    this.publicCdnUrl = normalizePublicCdnUrl(
      process.env.R2_PUBLIC_DOMAIN || process.env.R2_PUBLIC_URL || ""
    );
    this.isConfiguredState = Boolean(
      accountId &&
      accessKeyId &&
      secretAccessKey &&
      accountId !== "your_cloudflare_account_id" &&
      accessKeyId !== "your_r2_access_key_id" &&
      secretAccessKey !== "your_r2_secret_access_key"
    );

    this.localDevUploadDir = path.join(process.cwd(), "public", "uploads");
    if (!this.isConfiguredState && !fs.existsSync(this.localDevUploadDir)) {
      try { fs.mkdirSync(this.localDevUploadDir, { recursive: true }); } catch {}
    }
  }

  private getPublicCdnBase(): string {
    const dynamicUrl = normalizePublicCdnUrl(
      process.env.R2_PUBLIC_DOMAIN || process.env.R2_PUBLIC_URL || ""
    );
    return dynamicUrl || (process.env.R2_PUBLIC_DOMAIN === undefined && process.env.R2_PUBLIC_URL === undefined ? this.publicCdnUrl : "");
  }

  public isConfigured(): boolean {
    return this.isConfiguredState;
  }

  private async getS3Client(): Promise<S3Client> {
    const currentSecretKey = process.env.R2_SECRET_ACCESS_KEY || "";
    const currentAccessKey = process.env.R2_ACCESS_KEY_ID || "";
    const accountId = process.env.R2_ACCOUNT_ID || "";
    const endpoint = process.env.R2_ENDPOINT || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "");

    if (!this.s3ClientInstance || this.lastSecretKey !== currentSecretKey) {
      this.lastSecretKey = currentSecretKey;
      const { S3Client: AwsS3Client } = await import("@aws-sdk/client-s3");
      const { NodeHttpHandler } = await import("@smithy/node-http-handler");
      this.s3ClientInstance = new AwsS3Client({
        region: process.env.AWS_REGION || "auto",
        endpoint,
        credentials: { accessKeyId: currentAccessKey, secretAccessKey: currentSecretKey },
        requestHandler: new NodeHttpHandler({ connectionTimeout: 10000, requestTimeout: 60000 }),
      });
    }
    return this.s3ClientInstance;
  }

  private getStreamConfig(): S3StreamConfig {
    return {
      bucketName: this.bucketName,
      isConfigured: this.isConfiguredState,
      localDevUploadDir: this.localDevUploadDir,
      getS3Client: () => this.getS3Client(),
    };
  }

  public async uploadAsset(options: StorageUploadOptions): Promise<StorageUploadResult> {
    const cleanKey = sanitizeStorageKey(options.key);
    const contentType = options.contentType || inferContentType(cleanKey);
    const cacheControl = options.cacheControl || DEFAULT_CACHE_CONTROL;

    if (!this.isConfiguredState) {
      return saveLocalFallbackUpload(this.localDevUploadDir, cleanKey, contentType, options);
    }

    const rawBuffer = await toBuffer(options.buffer ?? options.stream);
    const sizeBytes = rawBuffer.length;

    try {
      const s3 = await this.getS3Client();
      const { PutObjectCommand } = await import("@aws-sdk/client-s3");
      const res = await s3.send(new PutObjectCommand({
        Bucket: this.bucketName, Key: cleanKey, Body: rawBuffer,
        ContentType: contentType, CacheControl: cacheControl, Metadata: options.metadata,
      }));
      const cdnBase = this.getPublicCdnBase();
      const assetUrl = options.isPublic !== false && cdnBase
        ? `${cdnBase}/${cleanKey}`
        : buildLocalApiUploadUrl(cleanKey);
      return { key: cleanKey, url: assetUrl, publicCdnUrl: assetUrl, sizeBytes, etag: res.ETag?.replace(/"/g, ""), contentType };
    } catch (s3Err) {
      console.error(`[r2Client.uploadAsset] S3 upload error for key "${cleanKey}":`, s3Err);
      if (process.env.NODE_ENV === "production") throw s3Err;
      return saveLocalFallbackBuffer(this.localDevUploadDir, cleanKey, rawBuffer, contentType);
    }
  }

  public async uploadSceneAsset(
    projectId: string,
    sceneIndex: number,
    assetType: "still" | "video_desktop" | "video_mobile" | "boundary_start" | "boundary_end" | "knockout",
    data: Buffer | Uint8Array | NodeJS.ReadableStream | string,
    mimeType?: string,
    versionOrHash?: string
  ): Promise<StorageUploadResult> {
    const safeProjectId = path.basename(projectId).replace(/[^a-zA-Z0-9_-]/g, "");
    const safeAssetType = path.basename(assetType).replace(/[^a-zA-Z0-9_-]/g, "");
    const safeIndex = Math.max(0, Math.floor(Number(sceneIndex) || 0));
    const inferredMime = mimeType || (safeAssetType.startsWith("video") ? "video/mp4" : "image/png");
    const ext = inferredMime.includes("mp4") ? "mp4" : inferredMime.includes("webp") ? "webp" : inferredMime.includes("jpeg") || inferredMime.includes("jpg") ? "jpg" : "png";
    const versionSuffix = versionOrHash ? `_${path.basename(versionOrHash).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 16)}` : "";
    const key = `projects/${safeProjectId}/scene_${safeIndex}/${safeAssetType}${versionSuffix}.${ext}`;
    const isRawBuffer = typeof data === "string" || Buffer.isBuffer(data) || data instanceof Uint8Array;
    const res = await this.uploadAsset({
      key,
      ...(isRawBuffer
        ? { buffer: typeof data === "string" ? Buffer.from(data) : Buffer.from(data) }
        : { stream: data as NodeJS.ReadableStream }),
      contentType: inferredMime,
      cacheControl: DEFAULT_CACHE_CONTROL,
    });
    this.purgeCdnCache([key]).catch(() => {});
    return res;
  }

  public async getPresignedUploadUrl(
    key: string,
    contentType?: string,
    expiresInSeconds: number = 3600
  ): Promise<PresignedUploadResult> {
    const cleanKey = sanitizeStorageKey(key);
    const ext = cleanKey.split(".").pop()?.toLowerCase();
    if (ext === "svg" || ext === "html" || ext === "htm" || ext === "xml") {
      throw new Error(`Upload of vector scripts or HTML formats (.${ext}) is prohibited.`);
    }
    const mime = contentType || inferContentType(cleanKey);
    const headers = { "Content-Type": mime, "Cache-Control": DEFAULT_CACHE_CONTROL };
    const fallbackUrl = buildLocalApiUploadUrl(cleanKey);
    if (!this.isConfiguredState) {
      return { uploadUrl: fallbackUrl, key: cleanKey, publicCdnUrl: fallbackUrl, expiresInSeconds, headers };
    }
    try {
      const s3 = await this.getS3Client();
      const { PutObjectCommand } = await import("@aws-sdk/client-s3");
      const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
      const uploadUrl = await getSignedUrl(s3, new PutObjectCommand({ Bucket: this.bucketName, Key: cleanKey, ContentType: mime, CacheControl: DEFAULT_CACHE_CONTROL }), { expiresIn: expiresInSeconds });
      const cdnBase = this.getPublicCdnBase();
      return { uploadUrl, key: cleanKey, publicCdnUrl: cdnBase ? `${cdnBase}/${cleanKey}` : fallbackUrl, expiresInSeconds, headers };
    } catch {
      return { uploadUrl: fallbackUrl, key: cleanKey, publicCdnUrl: fallbackUrl, expiresInSeconds };
    }
  }

  public async getPresignedDownloadUrl(
    key: string,
    expiresInSeconds: number = 3600,
    requiredPrefix?: string
  ): Promise<PresignedDownloadResult> {
    const cleanKey = sanitizeStorageKey(key);
    if (requiredPrefix) {
      const cleanPrefix = sanitizeStorageKey(requiredPrefix).replace(/\/+$/, "");
      if (!cleanKey.startsWith(cleanPrefix + "/") && cleanKey !== cleanPrefix) {
        throw new Error(`Access Denied: key "${cleanKey}" does not match required tenant boundary "${cleanPrefix}"`);
      }
    }
    const headers = { "Cache-Control": "private, no-store, max-age=0" };
    const fallbackUrl = buildLocalApiUploadUrl(cleanKey);
    if (!this.isConfiguredState) {
      return { downloadUrl: fallbackUrl, key: cleanKey, expiresInSeconds, headers };
    }
    try {
      const s3 = await this.getS3Client();
      const { GetObjectCommand } = await import("@aws-sdk/client-s3");
      const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
      const downloadUrl = await getSignedUrl(s3, new GetObjectCommand({ Bucket: this.bucketName, Key: cleanKey, ResponseCacheControl: "private, no-store, max-age=0" }), { expiresIn: expiresInSeconds });
      return { downloadUrl, key: cleanKey, expiresInSeconds, headers };
    } catch {
      const cdnBase = this.getPublicCdnBase();
      return { downloadUrl: cdnBase ? `${cdnBase}/${cleanKey}` : fallbackUrl, key: cleanKey, expiresInSeconds, headers };
    }
  }

  public async getObjectStream(key: string, rangeHeader?: string | null): Promise<StorageRangeResult> {
    return getStorageObjectStream(this.getStreamConfig(), key, rangeHeader);
  }

  public async serveMediaRangeResponse(key: string, rangeHeader?: string | null): Promise<Response> {
    return serveStorageMediaRangeResponse(this.getStreamConfig(), key, rangeHeader);
  }

  public async checkAssetExists(key: string): Promise<boolean> {
    try {
      const cleanKey = sanitizeStorageKey(key);
      if (!this.isConfiguredState) return checkLocalFallbackExists(this.localDevUploadDir, cleanKey);
      const s3 = await this.getS3Client();
      const { HeadObjectCommand } = await import("@aws-sdk/client-s3");
      await s3.send(new HeadObjectCommand({ Bucket: this.bucketName, Key: cleanKey }));
      return true;
    } catch { return false; }
  }

  /**
   * Resolves a media asset URL (R2 key, CDN URL, or local path) to a publicly accessible HTTPS URL
   * suitable for cloud synthesis engines (e.g., Monid Seedance 2.0).
   * Generates a signed R2 URL if the asset is hosted on R2 and no custom public CDN is configured.
   */
  public async resolveSafePublicAssetUrl(rawUrlOrKey: string, expiresInSeconds: number = 7200): Promise<string> {
    if (!rawUrlOrKey || typeof rawUrlOrKey !== "string") return "";
    const trimmed = rawUrlOrKey.trim();
    if (trimmed.startsWith("data:")) return trimmed;

    const cdnBase = this.getPublicCdnBase();
    let storageKey = "";

    if (cdnBase && trimmed.startsWith(cdnBase)) {
      storageKey = trimmed.slice(cdnBase.length).replace(/^\/+/, "");
    } else if (trimmed.startsWith("https://media.scrollworld.app/")) {
      storageKey = trimmed.replace("https://media.scrollworld.app/", "").replace(/^\/+/, "");
    } else if (trimmed.startsWith("/api/upload?key=")) {
      const match = trimmed.match(/[?&]key=([^&]+)/);
      if (match) storageKey = decodeURIComponent(match[1]);
    } else if (trimmed.startsWith("https://") && trimmed.includes(".r2.cloudflarestorage.com/")) {
      const parts = trimmed.split(".r2.cloudflarestorage.com/");
      storageKey = (parts[1] || "").split("?")[0].replace(/^\/+/, "");
    } else if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
      storageKey = trimmed.replace(/^\/+/, "");
    }

    if (storageKey && this.isConfiguredState) {
      try {
        const cleanKey = sanitizeStorageKey(storageKey);
        const presigned = await this.getPresignedDownloadUrl(cleanKey, expiresInSeconds);
        if (presigned.downloadUrl) {
          return presigned.downloadUrl;
        }
      } catch {
        // Fall back to original trimmed string
      }
    }

    return trimmed;
  }

  public async purgeCdnCache(urlsOrPrefixes: string[]): Promise<boolean> {
    const zoneId = process.env.CLOUDFLARE_ZONE_ID;
    const apiToken = process.env.CLOUDFLARE_API_TOKEN || process.env.CLOUDFLARE_PURGE_API_TOKEN;
    if (!zoneId || !apiToken || urlsOrPrefixes.length === 0) return true;
    const cdnBase = this.getPublicCdnBase();
    const files = urlsOrPrefixes
      .map((item) => (item.startsWith("http") ? item : cdnBase ? `${cdnBase}/${item.replace(/^\/+/, "")}` : ""))
      .filter(Boolean);
    if (files.length === 0) return true;
    try {
      const response = await fetch(`https://api.cloudflare.com/client/v4/zones/${zoneId}/purge_cache`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ files }),
      });
      return response.ok;
    } catch (err) {
      console.error("[r2Client.purgeCdnCache] Failed to purge CDN cache:", err);
      return false;
    }
  }

  public async deletePrefix(prefix: string): Promise<number> {
    const cleanPrefix = sanitizeStorageKey(prefix).replace(/^\/+/, "");
    if (!cleanPrefix) return 0;
    if (!this.isConfiguredState) return deleteLocalFallbackPrefix(this.localDevUploadDir, cleanPrefix);
    let deletedCount = 0;
    try {
      const s3 = await this.getS3Client();
      const { ListObjectsV2Command, DeleteObjectsCommand } = await import("@aws-sdk/client-s3");
      let continuationToken: string | undefined = undefined;
      do {
        const listRes: ListObjectsV2CommandOutput = await s3.send(new ListObjectsV2Command({
          Bucket: this.bucketName,
          Prefix: cleanPrefix.endsWith("/") ? cleanPrefix : `${cleanPrefix}/`,
          ContinuationToken: continuationToken,
        }));
        const objectsToDelete = (listRes.Contents || [])
          .filter((obj): obj is { Key: string } => Boolean(obj.Key))
          .map((obj) => ({ Key: obj.Key }));
        if (objectsToDelete.length > 0) {
          await s3.send(new DeleteObjectsCommand({ Bucket: this.bucketName, Delete: { Objects: objectsToDelete } }));
          deletedCount += objectsToDelete.length;
        }
        continuationToken = listRes.NextContinuationToken;
      } while (continuationToken);
      return deletedCount;
    } catch (err) {
      console.error(`[r2Client.deletePrefix] Error deleting prefix "${cleanPrefix}":`, err);
      return deletedCount;
    }
  }

  public async deleteAsset(key: string): Promise<boolean> {
    try {
      const cleanKey = sanitizeStorageKey(key);
      if (!this.isConfiguredState) return deleteLocalFallbackAsset(this.localDevUploadDir, cleanKey);
      const s3 = await this.getS3Client();
      const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
      await s3.send(new DeleteObjectCommand({ Bucket: this.bucketName, Key: cleanKey }));
      return true;
    } catch { return false; }
  }

  public async getAssetMetadata(
    key: string
  ): Promise<{ size: number; contentType: string; etag?: string; lastModified?: Date } | null> {
    try {
      const cleanKey = sanitizeStorageKey(key);
      if (!this.isConfiguredState) return getLocalFallbackMetadata(this.localDevUploadDir, cleanKey);
      const s3 = await this.getS3Client();
      const { HeadObjectCommand } = await import("@aws-sdk/client-s3");
      const res = await s3.send(new HeadObjectCommand({ Bucket: this.bucketName, Key: cleanKey }));
      return {
        size: res.ContentLength || 0,
        contentType: res.ContentType || inferContentType(cleanKey),
        etag: res.ETag?.replace(/"/g, ""),
        lastModified: res.LastModified,
      };
    } catch { return null; }
  }

  public getPublicUrl(key: string): string {
    const cleanKey = sanitizeStorageKey(key);
    const cdnBase = this.getPublicCdnBase();
    return !this.isConfiguredState || !cdnBase ? buildLocalApiUploadUrl(cleanKey) : `${cdnBase}/${cleanKey}`;
  }
}

export const r2Client = new CloudflareR2Client();
export const storage = r2Client;
