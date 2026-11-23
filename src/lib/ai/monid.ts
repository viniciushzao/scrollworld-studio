/**
 * Monid REST API Client (ByteDance Seedance 2.0 & Kling 3.0 Fallback)
 * Enterprise AI Video Engine for ScrollWorld Studio
 */

import * as fs from "fs";
import * as path from "path";
import {
  VideoGenerationTaskRequest,
  VideoTaskStatus,
  SfsUploadResult,
} from "../types/pipeline";
import {
  DEFAULT_MONID_BASE_URL,
  MODEL_SEEDANCE_2_0,
  MODEL_KLING_3_0,
  MonidApiClientOptions,
  MonidHealthStatus,
  VideoTaskSubmissionResult,
  PollTaskOptions,
  GenerateDiveOptions,
  GenerateConnectorOptions,
} from "./monid-types";
import {
  pollMonidTask,
  createTimeoutSignal,
  extractMonidVideoUrl,
} from "./monid-polling";
import {
  checkMonidApiHealth,
  buildGenerationPayload,
} from "./monid-cli";

export * from "./monid-types";
export * from "./monid-polling";
export * from "./monid-cli";

export function normalizeBaseUrl(rawUrl?: string): string {
  const url = (
    rawUrl ||
    process.env.MONID_API_URL ||
    process.env.MONID_API_BASE_URL ||
    DEFAULT_MONID_BASE_URL
  )
    .trim()
    .replace(/\/+$/, "");

  if (!url.endsWith("/v1") && !url.includes("/v1/")) {
    return `${url}/v1`;
  }
  return url;
}

export class MonidApiClient {
  private apiKey: string;
  private baseUrl: string;
  private timeoutMs: number;
  private maxRetries: number;
  private initialPollIntervalMs: number;
  private maxPollIntervalMs: number;
  private backoffFactor: number;
  private pollTimeoutMs: number;
  private videosDir: string;

  constructor(optionsOrApiKey?: string | MonidApiClientOptions, legacyBaseUrl?: string) {
    if (typeof optionsOrApiKey === "string" || legacyBaseUrl !== undefined) {
      this.apiKey = optionsOrApiKey ? String(optionsOrApiKey) : process.env.MONID_API_KEY || "";
      this.baseUrl = normalizeBaseUrl(
        legacyBaseUrl || process.env.MONID_API_URL || process.env.MONID_API_BASE_URL
      );
      this.timeoutMs = 30000;
      this.maxRetries = 3;
      this.initialPollIntervalMs = 2000;
      this.maxPollIntervalMs = 8000;
      this.backoffFactor = 1.5;
      this.pollTimeoutMs = 600000;
    } else {
      const opts = optionsOrApiKey || {};
      this.apiKey = opts.apiKey !== undefined ? opts.apiKey : process.env.MONID_API_KEY || "";
      this.baseUrl = normalizeBaseUrl(
        opts.baseUrl || process.env.MONID_API_URL || process.env.MONID_API_BASE_URL
      );
      this.timeoutMs = opts.timeoutMs ?? 30000;
      this.maxRetries = opts.maxRetries ?? 3;
      this.initialPollIntervalMs = opts.initialPollIntervalMs ?? 2000;
      this.maxPollIntervalMs = opts.maxPollIntervalMs ?? 8000;
      this.backoffFactor = opts.backoffFactor ?? 1.5;
      this.pollTimeoutMs = opts.pollTimeoutMs ?? 600000;
    }

    this.videosDir = path.join(process.cwd(), "public", "generated", "videos");
    if (!fs.existsSync(this.videosDir)) {
      try {
        fs.mkdirSync(this.videosDir, { recursive: true });
      } catch {}
    }
  }

  public getApiKey(): string {
    return this.apiKey;
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  public isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  public async checkHealth(): Promise<MonidHealthStatus> {
    return checkMonidApiHealth(this.baseUrl, this.apiKey);
  }

  public async uploadToSfsWorkspace(
    fileBuffer: Buffer | Uint8Array,
    fileName: string,
    mimeType = "image/png"
  ): Promise<SfsUploadResult> {
    const framesDir = path.join(process.cwd(), "public", "generated", "frames");
    if (!fs.existsSync(framesDir)) {
      fs.mkdirSync(framesDir, { recursive: true });
    }

    const sanitizedFileName = path.basename(fileName).replace(/[^a-zA-Z0-9_.-]/g, "");
    const localPath = path.join(framesDir, sanitizedFileName);
    fs.writeFileSync(localPath, Buffer.from(fileBuffer));

    return {
      sfsUri: `sfs://frames/${sanitizedFileName}`,
      publicUrl: `/generated/frames/${sanitizedFileName}`,
      fileSizeBytes: fileBuffer.length,
      mimeType,
    };
  }

  private async postJsonTask(
    url: string,
    payload: Record<string, unknown>,
    signal?: AbortSignal,
    extraHeaders?: Record<string, string>
  ): Promise<{ ok: boolean; status: number; taskId?: string; errorText: string }> {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "ScrollWorld-Studio/1.0",
        ...extraHeaders,
      },
      body: JSON.stringify(payload),
      signal: createTimeoutSignal(30_000, signal),
    });

    if (res.ok) {
      const data = (await res.json()) as { runId?: string; id?: string; taskId?: string; run_id?: string };
      const taskId = data.runId || data.id || data.taskId || data.run_id;
      if (taskId) return { ok: true, status: res.status, taskId, errorText: "" };
      return { ok: false, status: res.status, errorText: "Monid API returned 2xx without runId" };
    }

    const errorText = await res.text().catch(() => "");
    return { ok: false, status: res.status, errorText };
  }

  public async submitVideoTask(
    req: VideoGenerationTaskRequest,
    options?: { signal?: AbortSignal }
  ): Promise<VideoTaskSubmissionResult> {
    if (!this.apiKey) {
      if (process.env.NODE_ENV === "production" || req.disallowMockFallback) {
        throw new Error("MONID_API_KEY is not configured.");
      }
      return {
        taskId: `mock_monid_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        model: MODEL_SEEDANCE_2_0,
        provider: "seedance-2.0",
      };
    }

    if (options?.signal?.aborted) {
      throw new Error("Video generation task submission was cancelled");
    }

    const preferredModel = req.preferredModel || "seedance-2.0";
    const primaryModelId = preferredModel.includes("kling") ? MODEL_KLING_3_0 : MODEL_SEEDANCE_2_0;
    const primaryProvider = primaryModelId === MODEL_KLING_3_0 ? "kling-3.0" : "seedance-2.0";
    const providerSlug = primaryModelId === MODEL_KLING_3_0 ? "kuaishou" : "bytedance";
    const endpointPath = primaryModelId === MODEL_KLING_3_0 ? "/v1/video/kling-v3.0" : "/v1/video/seedance-2.0";
    const seedanceBody = buildGenerationPayload(req, primaryModelId, { includeModelField: false });

    try {
      const runResult = await this.postJsonTask(
        `${this.baseUrl}/run`,
        { provider: providerSlug, endpoint: endpointPath, input: { body: seedanceBody } },
        options?.signal,
        { "X-Monid-Client": "cli" }
      );
      if (runResult.ok && runResult.taskId) {
        return { taskId: runResult.taskId, model: primaryModelId, provider: primaryProvider };
      }

      if (runResult.status === 404 && this.apiKey.startsWith("sk_")) {
        const legacyPayload = buildGenerationPayload(req, primaryModelId, { includeModelField: true });
        const legacyRes = await this.postJsonTask(`${this.baseUrl}/video/generations`, legacyPayload, options?.signal);
        if (legacyRes.ok && legacyRes.taskId) {
          return { taskId: legacyRes.taskId, model: primaryModelId, provider: primaryProvider };
        }
        const isLegacyFailover =
          (legacyRes.status === 429 || legacyRes.status >= 500) && primaryModelId === MODEL_SEEDANCE_2_0;
        if (isLegacyFailover) {
          const fbPayload = buildGenerationPayload(req, MODEL_KLING_3_0, { includeModelField: true });
          const fbRes = await this.postJsonTask(`${this.baseUrl}/video/generations`, fbPayload, options?.signal);
          if (fbRes.ok && fbRes.taskId) {
            return {
              taskId: fbRes.taskId,
              model: MODEL_KLING_3_0,
              provider: "kling-3.0",
              failoverTriggered: true,
              failoverReason: `Seedance 2.0 returned HTTP ${legacyRes.status}: ${legacyRes.errorText.slice(0, 120)}`,
            };
          }
        }
        throw new Error(`[Monid Seedance 2.0] API error HTTP ${legacyRes.status}: ${legacyRes.errorText}`);
      }

      const lowerErr = runResult.errorText.toLowerCase();
      const isRateLimitedOrServer =
        runResult.status === 429 ||
        runResult.status >= 500 ||
        lowerErr.includes("rate limit") ||
        lowerErr.includes("capacity");

      if (isRateLimitedOrServer && primaryModelId === MODEL_SEEDANCE_2_0) {
        const fbBody = buildGenerationPayload(req, MODEL_KLING_3_0, { includeModelField: false });
        const fbRun = await this.postJsonTask(
          `${this.baseUrl}/run`,
          { provider: "kuaishou", endpoint: "/v1/video/kling-v3.0", input: { body: fbBody } },
          options?.signal,
          { "X-Monid-Client": "cli" }
        );
        if (fbRun.ok && fbRun.taskId) {
          return {
            taskId: fbRun.taskId,
            model: MODEL_KLING_3_0,
            provider: "kling-3.0",
            failoverTriggered: true,
            failoverReason: `Seedance 2.0 returned HTTP ${runResult.status}: ${runResult.errorText.slice(0, 120)}`,
          };
        }
      }

      throw new Error(`[Monid Seedance 2.0] API error HTTP ${runResult.status}: ${runResult.errorText}`);
    } catch (err: unknown) {
      const errObj = err instanceof Error ? err : new Error(String(err));
      if (options?.signal?.aborted) {
        throw new Error("Video generation task submission was cancelled");
      }
      if (errObj.name === "AbortError" || errObj.name === "TimeoutError") {
        throw new Error("Monid API request timed out after 30s");
      }
      throw errObj;
    }
  }

  public async pollTaskStatus(
    taskId: string,
    optionsOrProgress?: PollTaskOptions | ((percent: number, status: string) => void)
  ): Promise<VideoTaskStatus> {
    return pollMonidTask(
      {
        apiKey: this.apiKey,
        baseUrl: this.baseUrl,
        videosDir: this.videosDir,
        initialIntervalMs: this.initialPollIntervalMs,
        maxIntervalMs: this.maxPollIntervalMs,
        backoffFactor: this.backoffFactor,
        pollTimeoutMs: this.pollTimeoutMs,
      },
      taskId,
      optionsOrProgress
    );
  }

  public async generateDive(options: GenerateDiveOptions): Promise<VideoTaskStatus> {
    const task = await this.submitVideoTask(
      {
        prompt: options.prompt,
        startImageUrl: options.startImageUrl,
        durationSeconds: options.durationSeconds ?? 4,
        quality: options.quality ?? "1080p",
        aspectRatio: options.aspectRatio ?? "16:9",
        preferredModel: options.preferredModel ?? "seedance-2.0",
        type: "dive",
      },
      { signal: options.signal }
    );

    return this.pollTaskStatus(task.taskId, {
      onProgress: options.onProgress,
      signal: options.signal,
    });
  }

  public async generateConnector(options: GenerateConnectorOptions): Promise<VideoTaskStatus> {
    const prompt =
      options.prompt ||
      "Seamless cinematic camera transition between scenes, continuous forward gliding camera, 60fps match cut.";

    const task = await this.submitVideoTask(
      {
        prompt,
        startImageUrl: options.fromImageUrl,
        endImageUrl: options.toImageUrl,
        durationSeconds: options.durationSeconds ?? 4,
        quality: options.quality ?? "1080p",
        aspectRatio: options.aspectRatio ?? "16:9",
        preferredModel: options.preferredModel ?? "seedance-2.0",
        type: "connector",
      },
      { signal: options.signal }
    );

    return this.pollTaskStatus(task.taskId, {
      onProgress: options.onProgress,
      signal: options.signal,
    });
  }

  public async generateVideoChainClip(
    req: VideoGenerationTaskRequest,
    optionsOrProgress?: PollTaskOptions | ((percent: number, status: string) => void)
  ): Promise<VideoTaskStatus> {
    const options: PollTaskOptions =
      typeof optionsOrProgress === "function"
        ? { onProgress: optionsOrProgress }
        : optionsOrProgress || {};

    const task = await this.submitVideoTask(req, { signal: options.signal });
    return this.pollTaskStatus(task.taskId, options);
  }
}

export const monidClient = new MonidApiClient();
