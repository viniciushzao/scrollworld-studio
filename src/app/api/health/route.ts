import { NextRequest, NextResponse } from "next/server";
import { spawn } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { getFfmpegBinaryPath, getFfprobeBinaryPath } from "@/lib/ffmpeg/paths";
import { MonidApiClient } from "@/lib/ai/monid";
import { getAuthenticatedUser } from "@/lib/security/auth";
import { checkRateLimit, getClientIdentifier, createRateLimitHeaders, RateLimitPresets } from "@/lib/security/rate-limit";
import { createSafeErrorResponse, redactSensitiveErrorText } from "@/lib/security/error-sanitizer";

export interface SystemHealthCheckResult {
  healthy: boolean;
  timestamp: string;
  checks: {
    gemini: {
      status: "healthy" | "unhealthy" | "warning";
      textModel: string;
      imageModel: string;
      message: string;
      latencyMs?: number;
    };
    monid: {
      status: "healthy" | "unhealthy" | "warning";
      hasApiKey: boolean;
      activeModel: string;
      balanceUsd?: number;
      message: string;
    };
    ffmpeg: {
      status: "healthy" | "unhealthy";
      ffmpegPath: string;
      ffprobePath: string;
      version?: string;
      message: string;
    };
    storage: {
      status: "healthy" | "unhealthy";
      localPublicWritable: boolean;
      stillsPath: string;
      videosPath: string;
      message: string;
    };
  };
  errors: string[];
}

interface CachedHealth {
  data: SystemHealthCheckResult;
  timestamp: number;
}

let cachedHealth: CachedHealth | null = null;
const CACHE_TTL_MS = 60 * 1000;

export async function GET(request: NextRequest) {
  try {
  // 1. Rate limiting
  const clientIp = getClientIdentifier(request);
  const rateCheck = await checkRateLimit(clientIp, RateLimitPresets.PUBLIC_API);
  if (!rateCheck.success) {
    return NextResponse.json(
      { success: false, error: "Too many requests" },
      { status: 429, headers: createRateLimitHeaders(rateCheck) }
    );
  }

  const now = Date.now();
  let baseResult: SystemHealthCheckResult;

  if (cachedHealth && now - cachedHealth.timestamp < CACHE_TTL_MS) {
    baseResult = cachedHealth.data;
  } else {
    const errors: string[] = [];
    const timestamp = new Date().toISOString();

    // 1. Check Gemini configuration (non-billable check)
    const geminiApiKey = process.env.GEMINI_API_KEY || "";
    let geminiStatus: "healthy" | "unhealthy" | "warning" = "unhealthy";
    let geminiMessage = "";

    if (!geminiApiKey || geminiApiKey.trim() === "") {
      geminiStatus = "warning";
      geminiMessage = "GEMINI_API_KEY is not configured in environment variables.";
    } else if (geminiApiKey.length < 10) {
      geminiStatus = "warning";
      geminiMessage = "GEMINI_API_KEY appears invalid or malformed.";
    } else {
      geminiStatus = "healthy";
      geminiMessage = "Google Gemini configured and ready.";
    }

    // 2. Check Monid REST API Client
    const monidClient = new MonidApiClient();
    let monidStatus: "healthy" | "unhealthy" | "warning" = "unhealthy";
    let monidMessage = "";
    let monidBalance: number | undefined = undefined;

    try {
      const health = await monidClient.checkHealth();
      monidStatus = health.status === "healthy" ? "healthy" : "warning";
      monidMessage = health.message;
      monidBalance = health.balanceUsd;
    } catch (e: unknown) {
      monidStatus = "warning";
      monidMessage = `Monid check fallback: ${redactSensitiveErrorText(e instanceof Error ? e.message : String(e))}`;
    }

    // 3. Check FFmpeg & FFprobe
    const ffmpegPath = getFfmpegBinaryPath();
    const ffprobePath = getFfprobeBinaryPath();
    let ffmpegStatus: "healthy" | "unhealthy" = "unhealthy";
    let ffmpegMessage = "";
    let ffmpegVersion = "";

    try {
      const ffmpegResult = await new Promise<{ code: number; version: string }>((resolve) => {
        const proc = spawn(ffmpegPath, ["-version"]);
        let out = "";
        proc.stdout?.on("data", (d) => (out += d.toString()));
        proc.on("close", (code) => resolve({ code: code || 0, version: out.split("\n")[0] }));
        proc.on("error", () => resolve({ code: 1, version: "" }));
      });

      if (ffmpegResult.code === 0) {
        ffmpegStatus = "healthy";
        ffmpegVersion = ffmpegResult.version;
        ffmpegMessage = `FFmpeg binary verified at: ${ffmpegPath}`;
      } else {
        ffmpegStatus = "unhealthy";
        ffmpegMessage = `FFmpeg binary failed execution at: ${ffmpegPath}`;
        errors.push(ffmpegMessage);
      }
    } catch (e: unknown) {
      ffmpegStatus = "unhealthy";
      ffmpegMessage = `Error testing FFmpeg: ${redactSensitiveErrorText(e instanceof Error ? e.message : String(e))}`;
      errors.push(ffmpegMessage);
    }

    // 4. Check Local Public Storage Writable
    let storageStatus: "healthy" | "unhealthy" = "unhealthy";
    let storageMessage = "";
    const publicDir = path.join(process.cwd(), "public");
    const stillsDir = path.join(publicDir, "generated", "stills");
    const videosDir = path.join(publicDir, "generated", "videos");

    try {
      if (!fs.existsSync(stillsDir)) fs.mkdirSync(stillsDir, { recursive: true });
      if (!fs.existsSync(videosDir)) fs.mkdirSync(videosDir, { recursive: true });

      const testFile = path.join(stillsDir, ".write_test");
      fs.writeFileSync(testFile, "ok");
      fs.unlinkSync(testFile);

      storageStatus = "healthy";
      storageMessage = "Public generated asset storage directories are writable.";
    } catch (e: unknown) {
      storageStatus = "unhealthy";
      storageMessage = `Failed to create/write asset directories: ${redactSensitiveErrorText(e instanceof Error ? e.message : String(e))}`;
      errors.push(storageMessage);
    }

    const isAllHealthy =
      (geminiStatus === "healthy" || geminiStatus === "warning") &&
      (monidStatus === "healthy" || monidStatus === "warning") &&
      ffmpegStatus === "healthy" &&
      storageStatus === "healthy";

    baseResult = {
      healthy: isAllHealthy,
      timestamp,
      checks: {
        gemini: {
          status: geminiStatus,
          textModel: process.env.GEMINI_MODEL || "gemini-3.8-flash",
          imageModel: process.env.IMAGE_MODEL || "gemini-3.1-flash-lite-image",
          message: geminiMessage,
        },
        monid: {
          status: monidStatus,
          hasApiKey: monidClient.isConfigured(),
          activeModel: "bytedance/video/seedance-2.0",
          balanceUsd: monidBalance,
          message: monidMessage,
        },
        ffmpeg: {
          status: ffmpegStatus,
          ffmpegPath,
          ffprobePath,
          version: ffmpegVersion,
          message: ffmpegMessage,
        },
        storage: {
          status: storageStatus,
          localPublicWritable: storageStatus === "healthy",
          stillsPath: stillsDir,
          videosPath: videosDir,
          message: storageMessage,
        },
      },
      errors,
    };

    cachedHealth = { data: baseResult, timestamp: now };
  }

  // 5. Redact paths and balance unless caller has ADMIN role
  const authUser = getAuthenticatedUser(request.headers);
  const isAdmin = authUser?.role === "ADMIN";

  const responseResult: SystemHealthCheckResult = {
    healthy: baseResult.healthy,
    timestamp: baseResult.timestamp,
    checks: {
      gemini: {
        status: baseResult.checks.gemini.status,
        textModel: baseResult.checks.gemini.textModel,
        imageModel: baseResult.checks.gemini.imageModel,
        message: baseResult.checks.gemini.message,
      },
      monid: {
        status: baseResult.checks.monid.status,
        hasApiKey: baseResult.checks.monid.hasApiKey,
        activeModel: baseResult.checks.monid.activeModel,
        balanceUsd: isAdmin ? baseResult.checks.monid.balanceUsd : undefined,
        message: isAdmin ? baseResult.checks.monid.message : "Monid video synthesis check completed",
      },
      ffmpeg: {
        status: baseResult.checks.ffmpeg.status,
        ffmpegPath: isAdmin ? baseResult.checks.ffmpeg.ffmpegPath : "[REDACTED]",
        ffprobePath: isAdmin ? baseResult.checks.ffmpeg.ffprobePath : "[REDACTED]",
        version: baseResult.checks.ffmpeg.version,
        message: isAdmin ? baseResult.checks.ffmpeg.message : "FFmpeg binary operational",
      },
      storage: {
        status: baseResult.checks.storage.status,
        localPublicWritable: baseResult.checks.storage.localPublicWritable,
        stillsPath: isAdmin ? baseResult.checks.storage.stillsPath : "[REDACTED]",
        videosPath: isAdmin ? baseResult.checks.storage.videosPath : "[REDACTED]",
        message: isAdmin ? baseResult.checks.storage.message : "Storage check completed",
      },
    },
    errors: isAdmin ? baseResult.errors : [],
  };

  return NextResponse.json(responseResult, { status: 200 });
  } catch (error: unknown) {
    return createSafeErrorResponse(error, {
      logPrefix: "[GET /api/health]",
      publicError: "Erro interno ao verificar saúde do sistema.",
    });
  }
}
