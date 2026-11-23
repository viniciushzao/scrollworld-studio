/**
 * ScrollWorld Pipeline DAG Stages Execution Module
 * Stage 4 (Connectors) -> Stage 5 (Transcode + R2) -> Stage 6 (Complete)
 */

import * as path from "path";
import * as fs from "fs";
import {
  ProjectRepository,
  SceneRepository,
  VideoClipRepository,
} from "@/lib/db/repository";
import { MonidApiClient } from "@/lib/ai/monid";
import { sanitizeArchitecturalPrompt, isSafePublicUrl } from "@/lib/security/sanitize";
import { VideoTranscoder } from "@/lib/ffmpeg/encoder";
import { r2Client } from "@/lib/storage/r2";
import { normalizeMediaUrl } from "@/lib/storage/r2-utils";
import {
  PipelineExecutionContext,
  ExtractedBoundaryAsset,
  isValidProjectClipUrl,
  assertTenantOwnedAssetUrl,
  resolveCreationMode,
} from "./pipeline-stages-generation";

export * from "./pipeline-stages-generation";

export function getMotionDescription(cameraMovement?: string): string {
  switch (cameraMovement) {
    case "orbital-pan":
      return "Smooth 360-degree orbital rotation pivoting around the subject revealing multi-angle perspective at 60fps.";
    case "macro-zoom":
      return "Extreme optical macro zoom penetrating into micro-textures, intricate surface details, and fine craftsmanship at 60fps.";
    case "gentle-glide":
      return "Silky horizontal lateral camera glide with subtle parallax depth and cinematic lateral tracking at 60fps.";
    case "infinite-plunge":
      return "Deep vertical plunge downward through the core of the scene with gravitational acceleration at 60fps.";
    case "spiral-ascend":
      return "Upward corkscrew camera ascend orbiting upward around the subject at 60fps.";
    case "forward-dive":
    default:
      return "Continuous forward dive plunge penetrating into the center of the scene with smooth linear velocity at 60fps.";
  }
}

export async function executeStage4Connectors(
  ctx: PipelineExecutionContext,
  monidClient: MonidApiClient,
  boundaryAssets: ExtractedBoundaryAsset[]
): Promise<void> {
  const { payload, project, scenes, sceneCount, signal, events } = ctx;
  const connectorCount = Math.max(0, sceneCount - 1);
  if (connectorCount === 0) return;

  const isCustomImagesMode = resolveCreationMode(project, payload) === "custom-images";
  const connectorCostUnit =
    isCustomImagesMode || payload.mode === "production" ? 3.49 : 0.49;

  for (let i = 0; i < connectorCount; i++) {
    if (signal.aborted) {
      throw new Error("Job cancelled by user");
    }

    const fromScene = scenes[i];
    const nextScene = scenes[i + 1];
    const readyConnector = await VideoClipRepository.findReadyClip(fromScene.id, "CONNECTOR");
    if (readyConnector?.url && !payload.forceRegenerate && isValidProjectClipUrl(readyConnector.url, project.id, payload.mode, true)) {
      ctx.currentCost = Number((ctx.currentCost + connectorCostUnit).toFixed(2));
      fromScene.connectorVideoUrl = readyConnector.url;
      if (isCustomImagesMode || !fromScene.videoDesktopUrl) {
        fromScene.videoDesktopUrl = readyConnector.url;
        fromScene.status = "READY";
      }
      await SceneRepository.updateScene(fromScene.id, {
        connectorVideoUrl: readyConnector.url,
        videoDesktopUrl: fromScene.videoDesktopUrl,
        status: fromScene.status,
      });
      await events.emitProgress(payload, {
        stage: "CONNECTORS_GENERATING",
        stageTitle: "Monid Seedance 2.0 Connector Checkpoint",
        progress: Math.round(72 + ((i + 1) / connectorCount) * 14),
        totalTokensUsed: ctx.currentTokens,
        estimatedCostUsd: ctx.currentCost,
        activeSceneIndex: i,
        totalScenes: sceneCount,
        message: `[ADR-004 Checkpoint Reused] Connector ${i + 1}/${connectorCount} recovered from checkpoint.`,
        previewUrl: readyConnector.url,
      });
      continue;
    }

    const rawStartUrl = boundaryAssets[i]?.lastFrameUrl || fromScene.stillPosterUrl || "";
    const rawEndUrl = boundaryAssets[i + 1]?.firstFrameUrl || nextScene?.stillPosterUrl || "";
    assertTenantOwnedAssetUrl(rawStartUrl, project.id, project.userId);
    assertTenantOwnedAssetUrl(rawEndUrl, project.id, project.userId);

    const startUrl = await r2Client.resolveSafePublicAssetUrl(rawStartUrl);
    const endUrl = await r2Client.resolveSafePublicAssetUrl(rawEndUrl);

    if (monidClient.isConfigured()) {
      for (const [label, frameUrl] of [
        ["startImageUrl", startUrl],
        ["endImageUrl", endUrl],
      ] as const) {
        if (!frameUrl) {
          throw new Error(
            `[Monid Cloud Media Validation] Connector ${i + 1} ${label} is empty. Configure Cloudflare R2 (R2_PUBLIC_URL) before invoking cloud Monid synthesis.`
          );
        }
        if (!frameUrl.startsWith("data:")) {
          const safeCheck = await isSafePublicUrl(frameUrl);
          if (!safeCheck.safe) {
            throw new Error(
              `[Monid Cloud Media Validation] Connector ${i + 1} ${label} "${frameUrl}" is not a safe public HTTPS URL (${safeCheck.reason || "unsafe host"}). Configure Cloudflare R2 (R2_PUBLIC_URL) before invoking cloud Monid synthesis.`
            );
          }
        }
      }
    }

    const motionType = fromScene.cameraMovement || payload.cameraMotion || "forward-dive";
    const motionDesc = getMotionDescription(motionType);
    const rawConnPrompt = `Seamless cinematic camera transition from Scene ${i + 1} to Scene ${i + 2}. ${motionDesc}`;
    const connPrompt = sanitizeArchitecturalPrompt(rawConnPrompt);

    await events.emitProgress(payload, {
      stage: "CONNECTORS_GENERATING",
      stageTitle: "Monid Seedance 2.0 Connectors",
      progress: Math.round(72 + (i / connectorCount) * 14),
      totalTokensUsed: ctx.currentTokens,
      estimatedCostUsd: ctx.currentCost,
      activeSceneIndex: i,
      totalScenes: sceneCount,
      message: `Generating transition connector ${i + 1}/${connectorCount} with Seedance 2.0...`,
    });

    const task = await monidClient.submitVideoTask(
      {
        prompt: connPrompt,
        startImageUrl: startUrl,
        endImageUrl: endUrl,
        aspectRatio: payload.aspectRatio || "16:9",
        quality: payload.mode === "production" ? "1080p" : "720p",
        durationSeconds: 4,
        disallowMockFallback: payload.mode === "production",
      },
      { signal }
    );
    ctx.currentCost = Number((ctx.currentCost + connectorCostUnit).toFixed(2));
    ctx.billableCost = Number((ctx.billableCost + connectorCostUnit).toFixed(2));

    const completed = await monidClient.pollTaskStatus(task.taskId, {
      signal,
      onProgress: async (percent) => {
        await events.emitProgress(payload, {
          stage: "CONNECTORS_GENERATING",
          stageTitle: "Monid Seedance 2.0 Connectors",
          progress: Math.round(72 + ((i + percent / 100) / connectorCount) * 14),
          totalTokensUsed: ctx.currentTokens,
          estimatedCostUsd: ctx.currentCost,
          activeSceneIndex: i,
          totalScenes: sceneCount,
          message: `[Monid ${task.provider}] Rendering connector ${i + 1}/${connectorCount} (${percent}% complete)...`,
        });
      },
    });
    const finalConnUrl = completed.videoUrl || "";

    await VideoClipRepository.saveClip({
      sceneId: fromScene.id,
      type: "CONNECTOR",
      url: finalConnUrl,
      duration: 4.0,
      resolution: payload.mode === "production" ? "1080p" : "720p",
      status: "READY",
    });

    fromScene.connectorVideoUrl = finalConnUrl;
    fromScene.firstFramePosterUrl = fromScene.stillPosterUrl || rawStartUrl;
    fromScene.lastFramePosterUrl = nextScene?.stillPosterUrl || rawEndUrl;
    if (isCustomImagesMode || !fromScene.videoDesktopUrl) {
      fromScene.videoDesktopUrl = finalConnUrl;
      fromScene.status = "READY";
    }
    await SceneRepository.updateScene(fromScene.id, {
      connectorVideoUrl: finalConnUrl,
      firstFramePosterUrl: fromScene.firstFramePosterUrl,
      lastFramePosterUrl: fromScene.lastFramePosterUrl,
      videoDesktopUrl: fromScene.videoDesktopUrl,
      status: fromScene.status,
    });
  }
}

function resolveSafeTranscodeInput(
  rawUrl: string,
  projectId: string,
  userId: string | null | undefined,
  mode?: string
): string {
  const normalized = normalizeMediaUrl(rawUrl) || rawUrl;
  assertTenantOwnedAssetUrl(normalized, projectId, userId);
  if (!isValidProjectClipUrl(normalized, projectId, mode, true)) {
    throw new Error("[Security] Untrusted video clip URL blocked from Stage 5 transcoding.");
  }
  const cleanRel = normalized.split("?")[0].split("#")[0].replace(/^\/+/, "");
  const videosRoot = path.resolve(process.cwd(), "public", "generated", "videos");
  const resolved = path.resolve(process.cwd(), "public", cleanRel);
  if (resolved.startsWith(videosRoot + path.sep) && fs.existsSync(resolved)) {
    try {
      const realResolved = fs.realpathSync(resolved);
      const realRoot = fs.realpathSync(videosRoot);
      if (realResolved.startsWith(realRoot + path.sep)) return realResolved;
    } catch {}
  }
  return normalized;
}

export async function executeStage5Transcode(
  ctx: PipelineExecutionContext,
  transcoder: VideoTranscoder
): Promise<void> {
  const { payload, project, scenes, events } = ctx;
  const isCustomImagesMode = resolveCreationMode(project, payload) === "custom-images";

  await events.emitProgress(payload, {
    stage: "TRANSCODING",
    stageTitle: "FFmpeg GOP 8 / GOP 4 Transcoding & R2 Upload",
    progress: 88,
    totalTokensUsed: ctx.currentTokens,
    estimatedCostUsd: ctx.currentCost,
    totalScenes: scenes.length,
    message: "Transcoding videos to seekable GOP 8 streams and uploading to R2...",
  });

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    if (isCustomImagesMode && scenes.length > 1 && i === scenes.length - 1) continue;
    if (!scene.videoDesktopUrl && !scene.connectorVideoUrl) continue;

    const isMobileAspect = payload.aspectRatio === "9:16";
    const targetPreset = isMobileAspect ? "mobile" : "desktop";
    const targetKeyint = isMobileAspect ? 4 : 8;
    const targetCrf = isMobileAspect ? 22 : 20;
    const existingMeta =
      scene.metadata && typeof scene.metadata === "object"
        ? (scene.metadata as Record<string, unknown>)
        : {};
    let preservedHdDesktopUrl =
      typeof existingMeta.hdVideoDesktopUrl === "string" &&
      isValidProjectClipUrl(existingMeta.hdVideoDesktopUrl, project.id, payload.mode, false)
        ? existingMeta.hdVideoDesktopUrl
        : "";

    const sameConnectorAsDesktop = Boolean(
      scene.connectorVideoUrl && scene.connectorVideoUrl === scene.videoDesktopUrl
    );
    let persistentDesktopVideoUrl = "";

    if (scene.videoDesktopUrl) {
      let tempOutputPath: string | null = null;
      try {
        const preTranscodeDesktopUrl = scene.videoDesktopUrl;
        const inputVideo = resolveSafeTranscodeInput(
          scene.videoDesktopUrl,
          project.id,
          project.userId,
          payload.mode
        );

        const transcoded = await transcoder.transcodeVideo(inputVideo, targetPreset, {
          includeBuffer: false,
          disallowMockFallback: payload.mode === "production",
          signal: ctx.signal,
        });
        tempOutputPath = transcoded.outputPath;

        let videoStream: fs.ReadStream | null = null;
        let persistentVideoUrl = "";
        try {
          videoStream = fs.createReadStream(transcoded.outputPath);
          const r2Video = await r2Client.uploadSceneAsset(
            project.id,
            i,
            isMobileAspect ? "video_mobile" : "video_desktop",
            videoStream,
            "video/mp4"
          );
          persistentVideoUrl = r2Video.publicCdnUrl || r2Video.url;
        } finally {
          if (videoStream) {
            try { videoStream.destroy(); } catch {}
          }
        }

        if (!preservedHdDesktopUrl) {
          preservedHdDesktopUrl =
            isValidProjectClipUrl(preTranscodeDesktopUrl, project.id, payload.mode, false) &&
            preTranscodeDesktopUrl !== persistentVideoUrl
              ? preTranscodeDesktopUrl
              : persistentVideoUrl;
        }

        persistentDesktopVideoUrl = persistentVideoUrl;
        scene.videoDesktopUrl = persistentVideoUrl;
        if (isMobileAspect) {
          scene.videoMobileUrl = persistentVideoUrl;
        }

        await VideoClipRepository.saveClip({
          sceneId: scene.id,
          type: "DIVE",
          url: persistentVideoUrl,
          status: "READY",
          keyint: targetKeyint,
          crf: targetCrf,
        });
      } finally {
        if (tempOutputPath) {
          try {
            await fs.promises.unlink(tempOutputPath);
          } catch {}
        }
      }
    }

    if (sameConnectorAsDesktop && persistentDesktopVideoUrl) {
      scene.connectorVideoUrl = persistentDesktopVideoUrl;
      await VideoClipRepository.saveClip({
        sceneId: scene.id,
        type: "CONNECTOR",
        url: persistentDesktopVideoUrl,
        status: "READY",
        keyint: targetKeyint,
        crf: targetCrf,
      });
    } else if (scene.connectorVideoUrl && (isCustomImagesMode || i < scenes.length - 1)) {
      let tempConnOutputPath: string | null = null;
      try {
        const inputConnVideo = resolveSafeTranscodeInput(
          scene.connectorVideoUrl,
          project.id,
          project.userId,
          payload.mode
        );

        const transcodedConn = await transcoder.transcodeVideo(inputConnVideo, targetPreset, {
          includeBuffer: false,
          disallowMockFallback: payload.mode === "production",
          signal: ctx.signal,
        });
        tempConnOutputPath = transcodedConn.outputPath;

        let connStream: fs.ReadStream | null = null;
        let persistentConnUrl = "";
        try {
          connStream = fs.createReadStream(transcodedConn.outputPath);
          const r2Conn = await r2Client.uploadAsset({
            key: `projects/${project.id}/scene_${i}/connector.mp4`,
            stream: connStream,
            contentType: "video/mp4",
          });
          persistentConnUrl = r2Conn.publicCdnUrl || r2Conn.url;
        } finally {
          if (connStream) {
            try { connStream.destroy(); } catch {}
          }
        }

        scene.connectorVideoUrl = persistentConnUrl;

        await VideoClipRepository.saveClip({
          sceneId: scene.id,
          type: "CONNECTOR",
          url: persistentConnUrl,
          status: "READY",
          keyint: targetKeyint,
          crf: targetCrf,
        });
      } finally {
        if (tempConnOutputPath) {
          try {
            await fs.promises.unlink(tempConnOutputPath);
          } catch {}
        }
      }
    }

    const normalizedTitle =
      resolveCreationMode(project, payload) === "custom-images" &&
      (!scene.title ||
        /^(still_scene_|Gemini_Generated_|upload_|IMG_|DSC_|Screenshot)/i.test(scene.title.trim()))
        ? `Cena ${i + 1}`
        : scene.title;
    scene.title = normalizedTitle;

    const updatedMetadata = preservedHdDesktopUrl
      ? { ...existingMeta, hdVideoDesktopUrl: preservedHdDesktopUrl }
      : scene.metadata;
    scene.metadata = updatedMetadata;

    await SceneRepository.updateScene(scene.id, {
      title: normalizedTitle,
      videoDesktopUrl: scene.videoDesktopUrl,
      videoMobileUrl: scene.videoMobileUrl,
      connectorVideoUrl: scene.connectorVideoUrl,
      metadata: updatedMetadata,
      status: "READY",
    });

    await events.emitProgress(payload, {
      stage: "TRANSCODING",
      stageTitle: "FFmpeg GOP 8 Transcoding & R2",
      progress: Math.round(88 + ((i + 1) / scenes.length) * 8),
      totalTokensUsed: ctx.currentTokens,
      estimatedCostUsd: ctx.currentCost,
      activeSceneIndex: i,
      totalScenes: scenes.length,
      message: `Transcoded & persisted GOP 8 master stream for Scene ${i + 1}.`,
    });
  }

  if (!isCustomImagesMode) {
    const transcodeCost = Number((Math.max(1, scenes.length - 1) * 0.04).toFixed(2));
    ctx.currentCost = Number((ctx.currentCost + transcodeCost).toFixed(2));
    ctx.billableCost = Number((ctx.billableCost + transcodeCost).toFixed(2));
  }
}

export async function executeStage6Complete(ctx: PipelineExecutionContext): Promise<void> {
  const { payload, project, scenes, events } = ctx;

  const isCustomImagesMode = resolveCreationMode(project, payload) === "custom-images";

  const requiredScenes = isCustomImagesMode
    ? scenes.slice(0, Math.max(0, scenes.length - 1))
    : scenes;

  const hasValidRequiredVideos =
    (isCustomImagesMode ? scenes.length >= 2 : scenes.length >= 1) &&
    requiredScenes.length > 0 &&
    requiredScenes.every((s) => isValidProjectClipUrl(s.videoDesktopUrl, project.id, payload.mode));

  const hasValidConnectors =
    isCustomImagesMode ||
    scenes.length <= 1 ||
    scenes.slice(0, scenes.length - 1).every((s) => isValidProjectClipUrl(s.connectorVideoUrl, project.id, payload.mode));

  if (!hasValidRequiredVideos || !hasValidConnectors) {
    throw new Error(
      "[Pipeline Integrity] One or more required project videos were not generated or are invalid."
    );
  }

  await ProjectRepository.update(
    project.id,
    {
      status: "READY",
      scenes: scenes as unknown as Parameters<typeof ProjectRepository.update>[1]["scenes"],
    },
    project.userId || undefined,
    { bypassOwnership: true }
  );

  await events.emitProgress(payload, {
    stage: "COMPLETED",
    stageTitle: "Spatial World Ready",
    progress: 100,
    totalTokensUsed: ctx.currentTokens,
    estimatedCostUsd: ctx.currentCost,
    totalScenes: scenes.length,
    message: "Spatial World Generation Completed Successfully! Ready for interactive 60 FPS scrubbing.",
    previewUrl: scenes[0]?.videoDesktopUrl || scenes[0]?.stillPosterUrl || undefined,
  });
}
