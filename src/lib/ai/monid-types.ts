/**
 * Monid AI Video Engine - Type Definitions & Constants
 * ByteDance Seedance 2.0 & Kling 3.0 Fallback Specifications
 */

export const DEFAULT_MONID_BASE_URL =
  process.env.MONID_API_URL || process.env.MONID_API_BASE_URL || "https://api.monid.com/v1";

export const MODEL_SEEDANCE_2_0 = "bytedance/seedance-2.0";
export const MODEL_KLING_3_0 = "kuaishou/kling-v3.0";
export const MODEL_KLING_1_5 = "kuaishou/kling-v1.5";

export interface MonidApiClientOptions {
  apiKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  initialPollIntervalMs?: number;
  maxPollIntervalMs?: number;
  backoffFactor?: number;
  pollTimeoutMs?: number;
}

export interface MonidHealthStatus {
  status: "healthy" | "unhealthy";
  mode: "rest" | "mock" | "cli";
  balanceUsd?: number;
  message: string;
}

export interface VideoTaskSubmissionResult {
  taskId: string;
  model: string;
  provider: "seedance-2.0" | "kling-3.0";
  failoverTriggered?: boolean;
  failoverReason?: string;
}

export interface PollTaskOptions {
  onProgress?: (percent: number, status: string) => void;
  timeoutMs?: number;
  signal?: AbortSignal;
  initialIntervalMs?: number;
  maxIntervalMs?: number;
  backoffFactor?: number;
}

export interface GenerateDiveOptions {
  prompt: string;
  startImageUrl: string;
  durationSeconds?: number;
  quality?: "720p" | "1080p";
  aspectRatio?: "16:9" | "9:16" | string;
  preferredModel?: "seedance-2.0" | "kling-3.0" | string;
  signal?: AbortSignal;
  onProgress?: (percent: number, status: string) => void;
}

export interface GenerateConnectorOptions {
  prompt?: string;
  fromImageUrl: string;
  toImageUrl: string;
  durationSeconds?: number;
  quality?: "720p" | "1080p";
  aspectRatio?: "16:9" | "9:16" | string;
  preferredModel?: "seedance-2.0" | "kling-3.0" | string;
  signal?: AbortSignal;
  onProgress?: (percent: number, status: string) => void;
}
