/**
 * Storage Layer for ScrollWorld Studio
 * Unified exports for Cloudflare R2 / S3 Storage, Presigned URLs, and Range Request Streaming
 */

export * from "./r2";
export {
  CloudflareR2Client,
  r2Client,
  storage,
  DEFAULT_CACHE_CONTROL,
  inferContentType,
} from "./r2";
export type {
  StorageUploadOptions,
  StorageUploadResult,
  StorageRangeResult,
  PresignedUploadResult,
  PresignedDownloadResult,
} from "../types/pipeline";
