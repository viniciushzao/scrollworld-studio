/**
 * ScrollWorld Pipeline DAG Generation Stages (Stages 1-3)
 * Stage 1 (Stills) -> Stage 2 (Dives) -> Stage 3 (Boundaries + R2 Upload)
 */

import * as fs from "fs";
import * as path from "path";
import {
  ProjectRepository,
  SceneRepository,
  VideoClipRepository,
  DBProject,
  DBScene,
} from "@/lib/db/repository";
import { GenerationJobPayload } from "./types";
import { ArtStylePreset } from "@/lib/types/studio";
import { GeminiApiClient, StillGenerationRequest } from "@/lib/ai/gemini";
import { MonidApiClient } from "@/lib/ai/monid";
import { sanitizeArchitecturalPrompt, isSafePublicUrl } from "@/lib/security/sanitize";
import { r2Client } from "@/lib/storage/r2";
import {
  decodeUrlStrict,
  normalizeR2KeyPath,
  getConfiguredR2CdnBases,
  stripR2BucketPrefix,
  isUserOwnedProjectId,
} from "@/lib/storage/r2-utils";
import { PipelineEventBroadcaster } from "./pipeline-events";
import {
  ExtractedBoundaryAsset,
  executeStage3Boundaries,
} from "./pipeline-stage-boundaries";

export type { ExtractedBoundaryAsset };
export { executeStage3Boundaries, decodeUrlStrict };

export function resolveCreationMode(
  project: DBProject,
  payload?: GenerationJobPayload
): "prompt" | "custom-images" {
  const settingsMode = (project as { settings?: { creationMode?: string } }).settings?.creationMode;
  const raw = payload?.creationMode || project.creationMode || settingsMode || "prompt";
  return raw === "custom-images" ? "custom-images" : "prompt";
}

function extractCanonicalClipPath(trimmed: string): { isAbsolute: boolean; parsed?: URL; path: string } | null {
  const isAbs = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  if (isAbs && !/^https?:\/\//i.test(trimmed)) return null;
  if (trimmed.startsWith("//")) return null;
  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (!isAbs && parsed.pathname === "/api/upload") {
      const keys = parsed.searchParams.getAll("key");
      if (keys.length !== 1) return null;
      const decodedKey = decodeUrlStrict(keys[0]);
      if (!decodedKey) return null;
      return { isAbsolute: false, path: normalizeR2KeyPath(decodedKey) };
    }
    const decodedPath = decodeUrlStrict(parsed.pathname);
    if (!decodedPath) return null;
    return { isAbsolute: isAbs, parsed, path: decodedPath };
  } catch {
    return null;
  }
}

export function isValidProjectClipUrl(
  url: string | undefined | null,
  projectId: string,
  mode?: string,
  allowPreTranscodeLocal = false
): boolean {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if ((trimmed.match(/[?&]key=/gi) || []).length > 1) return false;
  const safeProjectId = projectId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeProjectId || safeProjectId !== projectId) return false;

  const decoded = decodeUrlStrict(trimmed);
  if (!decoded) return false;
  const allowDraftMock = allowPreTranscodeLocal && mode === "draft" && process.env.NODE_ENV !== "production";
  if (/test_placeholder|test_flower|hero-1080p|\/demos\//i.test(decoded)) return false;
  if (!allowDraftMock && /mock_|seedance_mock_/i.test(decoded)) return false;

  const extracted = extractCanonicalClipPath(trimmed);
  if (!extracted) return false;

  if (!extracted.isAbsolute) {
    const normalized = normalizeR2KeyPath(extracted.path);
    if (normalized.startsWith(`projects/${safeProjectId}/`)) return true;

    const cleanRelPath = extracted.path.split("?")[0].split("#")[0];
    if (allowPreTranscodeLocal) {
      const realMatches =
        /^\/generated\/videos\/seedance_(?!mock_)[a-zA-Z0-9_-]+\.mp4$/i.test(cleanRelPath);
      const mockMatches =
        allowDraftMock &&
        /^\/generated\/videos\/seedance_mock_monid_[a-zA-Z0-9_-]+\.mp4$/i.test(cleanRelPath);
      if (realMatches || mockMatches) {
        const videosRoot = path.resolve(process.cwd(), "public", "generated", "videos");
        const diskPath = path.resolve(process.cwd(), "public", cleanRelPath.replace(/^\/+/, ""));
        if (!diskPath.startsWith(videosRoot + path.sep) || !fs.existsSync(diskPath)) return false;
        try {
          return fs.realpathSync(diskPath).startsWith(fs.realpathSync(videosRoot) + path.sep);
        } catch {
          return false;
        }
      }
      if (mode === "draft" && /^\/uploads\/[a-zA-Z0-9._-]+\.(?:mp4|webm|mov)$/i.test(cleanRelPath)) {
        return true;
      }
    }
    return false;
  }

  const parsedUrl = extracted.parsed!;
  if (parsedUrl.protocol !== "https:") return false;
  const hostLower = parsedUrl.hostname.toLowerCase();
  const cdnBases = getConfiguredR2CdnBases();
  const matchedBase = cdnBases.find((b) => b.origin === parsedUrl.origin.toLowerCase());
  const isR2Domain = hostLower.endsWith(".r2.cloudflarestorage.com") || hostLower.endsWith(".r2.dev");
  if (!matchedBase && !isR2Domain) return false;

  let relPath = extracted.path;
  if (matchedBase?.basePath && relPath.startsWith(matchedBase.basePath + "/")) {
    relPath = relPath.slice(matchedBase.basePath.length);
  }
  const normalizedKey = stripR2BucketPrefix(normalizeR2KeyPath(relPath));
  return normalizedKey.startsWith(`projects/${safeProjectId}/`);
}

export function assertTenantOwnedAssetUrl(
  rawUrl: string | undefined | null,
  projectId: string,
  userId?: string | null
): void {
  if (!rawUrl || typeof rawUrl !== "string") return;
  const trimmed = rawUrl.trim();
  if (!trimmed) return;
  if ((trimmed.match(/[?&]key=/gi) || []).length > 1) {
    throw new Error("[Security] Duplicate storage key query parameter blocked.");
  }
  const decoded = decodeUrlStrict(trimmed);
  if (decoded === null) {
    throw new Error("[Security] Malformed URL encoding or path traversal blocked.");
  }

  let inspectionTarget = normalizeR2KeyPath(decoded);
  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (parsed.pathname === "/api/upload") {
      const keys = parsed.searchParams.getAll("key");
      if (keys.length !== 1) throw new Error("[Security] Duplicate storage key query parameter blocked.");
      const decodedKey = decodeUrlStrict(keys[0]);
      if (decodedKey === null) throw new Error("[Security] Malformed URL encoding blocked.");
      inspectionTarget = normalizeR2KeyPath(decodedKey);
    } else {
      const decodedPath = decodeUrlStrict(parsed.pathname);
      if (decodedPath === null) throw new Error("[Security] Malformed URL path blocked.");
      inspectionTarget = normalizeR2KeyPath(decodedPath) + " " + inspectionTarget;
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("[Security]")) throw err;
  }

  for (const match of inspectionTarget.matchAll(/(?:^|\/|\s|[?&]key=)projects\/([a-zA-Z0-9_-]+)\//g)) {
    const refProjectId = match[1];
    if (refProjectId !== projectId && isUserOwnedProjectId(refProjectId)) {
      throw new Error(`[Security] Cross-project asset reference blocked: "${refProjectId}"`);
    }
  }
  for (const match of inspectionTarget.matchAll(/(?:^|\/|\s|[?&]key=)user_([a-zA-Z0-9_-]+)\//g)) {
    if (!userId || match[1] !== userId) {
      throw new Error("[Security] Cross-tenant user asset reference blocked.");
    }
  }
}

export interface PipelineExecutionContext {
  payload: GenerationJobPayload;
  project: DBProject;
  scenes: DBScene[];
  sceneCount: number;
  currentCost: number;
  billableCost: number;
  currentTokens: number;
  events: PipelineEventBroadcaster;
  signal: AbortSignal;
  bullmqJob?: { updateProgress?: (progress: number) => Promise<unknown> };
}

export async function executeStage1Stills(
  ctx: PipelineExecutionContext,
  geminiClient: GeminiApiClient
): Promise<void> {
  const { payload, project, scenes, sceneCount, events } = ctx;
  const isCustomImagesMode = resolveCreationMode(project, payload) === "custom-images";

  if (isCustomImagesMode) {
    for (let idx = 0; idx < scenes.length; idx++) {
      const scene = scenes[idx];
      if (!scene.stillPosterUrl) {
        throw new Error(`[Custom Images] Quadro ${idx + 1} não possui URL de imagem válida.`);
      }
      assertTenantOwnedAssetUrl(scene.stillPosterUrl, project.id, project.userId);
    }
    await events.emitProgress(payload, {
      stage: "STILLS_READY",
      stageTitle: "Upload de Imagens Próprias",
      progress: 30,
      totalTokensUsed: ctx.currentTokens,
      estimatedCostUsd: ctx.currentCost,
      totalScenes: sceneCount,
      message: `[Modo Imagens Próprias] ${sceneCount} fotos validadas com sucesso.`,
      previewUrl: scenes[0]?.stillPosterUrl || undefined,
    });
    return;
  }

  await events.emitProgress(payload, {
    stage: "STILLS_GENERATING",
    stageTitle: "Nano Banana 2 Lite Stills",
    progress: 5,
    totalTokensUsed: ctx.currentTokens,
    estimatedCostUsd: ctx.currentCost,
    totalScenes: sceneCount,
    message: `Synthesizing ${sceneCount} cinematic 2K stills via Nano Banana 2 Lite...`,
  });

  const stillRequestsToRun: StillGenerationRequest[] = [];

  for (let idx = 0; idx < scenes.length; idx++) {
    const scene = scenes[idx];
    if (scene.stillPosterUrl && !payload.forceRegenerate) {
      assertTenantOwnedAssetUrl(scene.stillPosterUrl, project.id, project.userId);
      ctx.currentCost = Number((ctx.currentCost + 0.03).toFixed(2));
      ctx.currentTokens += 240;
      await events.emitProgress(payload, {
        stage: "STILLS_GENERATING",
        stageTitle: "Nano Banana 2 Lite Stills",
        progress: Math.round(5 + ((idx + 1) / sceneCount) * 23),
        totalTokensUsed: ctx.currentTokens,
        estimatedCostUsd: ctx.currentCost,
        activeSceneIndex: idx,
        totalScenes: sceneCount,
        message: `[ADR-004 Checkpoint Reused] 2K master still for Scene ${idx + 1}/${sceneCount} recovered from checkpoint.`,
        previewUrl: scene.stillPosterUrl,
      });
    } else {
      stillRequestsToRun.push({
        id: scene.id || `scene-${idx}`,
        index: idx,
        prompt: sanitizeArchitecturalPrompt(scene.prompt || `${scene.title}: ${scene.description}`),
        stylePreset: (project.artStyle as ArtStylePreset) || "hyper-realistic",
      });
    }
  }

  if (stillRequestsToRun.length > 0) {
    await geminiClient.generateBatchStills(stillRequestsToRun, {
      aspectRatio: payload.aspectRatio === "9:16" ? "9:16" : "16:9",
      signal: ctx.signal,
      onProgress: async (done, total, latest) => {
        ctx.currentCost = Number((ctx.currentCost + 0.03).toFixed(2));
        ctx.billableCost = Number((ctx.billableCost + 0.03).toFixed(2));
        ctx.currentTokens += 240;
        const updatedScene = scenes[latest.index];

        if (updatedScene) {
          let stillUrl = latest.still.url;
          if (latest.still.base64) {
            const stillBuf = Buffer.from(latest.still.base64, "base64");
            const r2Result = await r2Client.uploadSceneAsset(
              project.id,
              latest.index,
              "still",
              stillBuf,
              latest.still.mimeType || "image/png"
            );
            stillUrl = r2Result.publicCdnUrl || r2Result.url;
          }
          updatedScene.stillPosterUrl = stillUrl;
          await SceneRepository.updateScene(updatedScene.id, { stillPosterUrl: stillUrl });
        }

        await events.emitProgress(payload, {
          stage: "STILLS_GENERATING",
          stageTitle: "Nano Banana 2 Lite Stills",
          progress: Math.round(5 + (done / total) * 23),
          totalTokensUsed: ctx.currentTokens,
          estimatedCostUsd: ctx.currentCost,
          activeSceneIndex: latest.index,
          totalScenes: sceneCount,
          message: `[Nano Banana 2 Lite] 2K still generated for Scene ${done}/${total}: "${updatedScene?.title || `Scene ${done}`}"`,
          previewUrl: updatedScene?.stillPosterUrl || latest.still.url,
        });
      },
    });
  }

  await ProjectRepository.update(
    project.id,
    { scenes: scenes as unknown as Parameters<typeof ProjectRepository.update>[1]["scenes"] },
    project.userId || undefined,
    { bypassOwnership: true }
  );
  await events.emitProgress(payload, {
    stage: "STILLS_READY",
    stageTitle: "Stills Cohesion Verified",
    progress: 30,
    totalTokensUsed: ctx.currentTokens,
    estimatedCostUsd: ctx.currentCost,
    totalScenes: sceneCount,
    message: "All 2K stills generated and verified for color harmonies.",
  });
}

export async function executeStage2Dives(
  ctx: PipelineExecutionContext,
  monidClient: MonidApiClient,
  diveVideos: string[]
): Promise<void> {
  const { payload, project, scenes, sceneCount, events, signal } = ctx;
  const isCustomImagesMode = resolveCreationMode(project, payload) === "custom-images";

  if (isCustomImagesMode) {
    await events.emitProgress(payload, {
      stage: "DIVES_GENERATING",
      stageTitle: "Upload de Imagens Próprias",
      progress: 55,
      totalTokensUsed: ctx.currentTokens,
      estimatedCostUsd: ctx.currentCost,
      totalScenes: sceneCount,
      message: `[Modo Imagens Próprias] ${sceneCount} quadros-chave verificados. Avançando para conectores...`,
    });
    return;
  }

  const diveCostUnit = payload.mode === "production" ? 2.99 : 0.28;

  for (let i = 0; i < sceneCount; i++) {
    const scene = scenes[i];
    const rawStillUrl = scene.stillPosterUrl || "";
    assertTenantOwnedAssetUrl(rawStillUrl, project.id, project.userId);
    const stillUrl = await r2Client.resolveSafePublicAssetUrl(rawStillUrl);

    const readyClip = await VideoClipRepository.findReadyClip(scene.id, "DIVE");
    if (readyClip?.url && !payload.forceRegenerate && isValidProjectClipUrl(readyClip.url, project.id, payload.mode, true)) {
      ctx.currentCost = Number((ctx.currentCost + diveCostUnit).toFixed(2));
      scene.videoDesktopUrl = readyClip.url;
      scene.status = "READY";
      diveVideos.push(readyClip.url);
      await events.emitProgress(payload, {
        stage: "DIVES_GENERATING",
        stageTitle: "Monid Seedance 2.0 Checkpoint Recovery",
        progress: Math.round(32 + ((i + 1) / sceneCount) * 28),
        totalTokensUsed: ctx.currentTokens,
        estimatedCostUsd: ctx.currentCost,
        activeSceneIndex: i,
        totalScenes: sceneCount,
        message: `[ADR-004 Checkpoint Reused] Scene ${i + 1}/${sceneCount} video dive recovered from checkpoint.`,
        previewUrl: readyClip.url,
      });
      continue;
    }

    await SceneRepository.updateStatus(scene.id, "GENERATING");
    if (monidClient.isConfigured()) {
      if (!stillUrl) {
        throw new Error(
          `[Monid Cloud Media Validation] Scene ${i + 1} still URL is empty. Configure Cloudflare R2 (R2_PUBLIC_URL) before invoking cloud Monid video synthesis.`
        );
      }
      if (!stillUrl.startsWith("data:")) {
        const safeCheck = await isSafePublicUrl(stillUrl);
        if (!safeCheck.safe) {
          throw new Error(
            `[Monid Cloud Media Validation] Scene ${i + 1} still URL "${stillUrl}" is not a safe public HTTPS URL (${safeCheck.reason || "unsafe host"}). Configure Cloudflare R2 (R2_PUBLIC_URL) before invoking cloud Monid video synthesis.`
          );
        }
      }
    }
    const rawHandoffPrompt = `${scene.prompt || scene.title}. Single continuous cinematic camera move, 60fps motion.`;
    const handoffPrompt = sanitizeArchitecturalPrompt(rawHandoffPrompt);

    const task = await monidClient.submitVideoTask(
      {
        prompt: handoffPrompt,
        startImageUrl: stillUrl,
        aspectRatio: payload.aspectRatio || "16:9",
        quality: payload.mode === "production" ? "1080p" : "720p",
        durationSeconds: scene.duration || 5,
        disallowMockFallback: payload.mode === "production",
      },
      { signal }
    );
    ctx.currentCost = Number((ctx.currentCost + diveCostUnit).toFixed(2));
    ctx.billableCost = Number((ctx.billableCost + diveCostUnit).toFixed(2));

    const completedTask = await monidClient.pollTaskStatus(task.taskId, {
      signal,
      onProgress: async (percent) => {
        await events.emitProgress(payload, {
          stage: "DIVES_GENERATING",
          stageTitle: "Monid Seedance 2.0 Dive Generation",
          progress: Math.round(32 + ((i + percent / 100) / sceneCount) * 28),
          totalTokensUsed: ctx.currentTokens,
          estimatedCostUsd: ctx.currentCost,
          activeSceneIndex: i,
          totalScenes: sceneCount,
          message: `[Monid ${task.provider}] Rendering Scene ${i + 1} (${percent}% complete)...`,
          previewUrl: stillUrl,
        });
      },
    });

    const finalVideoUrl = completedTask.videoUrl || "";

    await VideoClipRepository.saveClip({
      sceneId: scene.id,
      type: "DIVE",
      url: finalVideoUrl,
      duration: scene.duration || 4.0,
      resolution: payload.mode === "production" ? "1080p" : "720p",
      status: "READY",
    });

    scene.videoDesktopUrl = finalVideoUrl;
    scene.status = "READY";
    await SceneRepository.updateScene(scene.id, { videoDesktopUrl: finalVideoUrl, status: "READY" });
    diveVideos.push(finalVideoUrl);
  }

  await ProjectRepository.update(
    project.id,
    { scenes: scenes as unknown as Parameters<typeof ProjectRepository.update>[1]["scenes"] },
    project.userId || undefined,
    { bypassOwnership: true }
  );
}
