/**
 * ScrollWorld Pipeline DAG Stage 3: FFmpeg Boundary Frame Extraction & R2 Upload
 */

import * as path from "path";
import * as fs from "fs";
import { SceneRepository } from "@/lib/db/repository";
import { BoundaryFrameExtractor, BoundaryFrameExtractionResult } from "@/lib/ffmpeg/extractor";
import { r2Client } from "@/lib/storage/r2";
import type { PipelineExecutionContext } from "./pipeline-stages-generation";

export interface ExtractedBoundaryAsset {
  boundary: BoundaryFrameExtractionResult;
  firstFrameUrl?: string;
  lastFrameUrl?: string;
}

export async function executeStage3Boundaries(
  ctx: PipelineExecutionContext,
  extractor: BoundaryFrameExtractor,
  diveVideos: string[],
  boundaryAssets: ExtractedBoundaryAsset[]
): Promise<void> {
  const { payload, project, scenes, sceneCount, events } = ctx;

  await events.emitProgress(payload, {
    stage: "BOUNDARIES_EXTRACTING",
    stageTitle: "FFmpeg Boundary Frame Extraction",
    progress: 62,
    totalTokensUsed: ctx.currentTokens,
    estimatedCostUsd: ctx.currentCost,
    totalScenes: sceneCount,
    message: "Extracting start and terminal boundary frames with FFmpeg...",
  });

  if (diveVideos.length === 0) {
    for (let i = 0; i < scenes.length; i++) {
      const stillUrl = scenes[i].stillPosterUrl || "";
      scenes[i].firstFramePosterUrl = stillUrl;
      scenes[i].lastFramePosterUrl = stillUrl;
      await SceneRepository.updateScene(scenes[i].id, {
        firstFramePosterUrl: stillUrl,
        lastFramePosterUrl: stillUrl,
      });
      boundaryAssets.push({
        boundary: {
          sceneIndex: i,
          firstFramePath: stillUrl,
          lastFramePath: stillUrl,
          firstFrameBuffer: Buffer.alloc(0),
          lastFrameBuffer: Buffer.alloc(0),
          durationSeconds: scenes[i].duration || 4.0,
          fps: 60,
          width: 1920,
          height: 1080,
        },
        firstFrameUrl: stillUrl,
        lastFrameUrl: stillUrl,
      });
    }
    return;
  }

  for (let i = 0; i < diveVideos.length; i++) {
    const cleanRel = diveVideos[i].replace(/^\/+/, "");
    const videoLocalOrUrl = path.join(process.cwd(), "public", cleanRel);
    const boundary = await extractor.extractBoundaryFrames(
      fs.existsSync(videoLocalOrUrl) ? videoLocalOrUrl : diveVideos[i],
      i,
      { signal: ctx.signal }
    );

    let firstFrameUrl = "";
    let lastFrameUrl = "";

    if (boundary.firstFrameBuffer && boundary.firstFrameBuffer.length > 0) {
      const r2Start = await r2Client.uploadSceneAsset(
        project.id,
        i,
        "boundary_start",
        boundary.firstFrameBuffer,
        "image/png"
      );
      firstFrameUrl = r2Start.publicCdnUrl || r2Start.url;
    }

    if (boundary.lastFrameBuffer && boundary.lastFrameBuffer.length > 0) {
      const r2End = await r2Client.uploadSceneAsset(
        project.id,
        i,
        "boundary_end",
        boundary.lastFrameBuffer,
        "image/png"
      );
      lastFrameUrl = r2End.publicCdnUrl || r2End.url;
    }

    if (scenes[i]) {
      scenes[i].firstFramePosterUrl = firstFrameUrl || scenes[i].stillPosterUrl || "";
      scenes[i].lastFramePosterUrl = lastFrameUrl || scenes[i].stillPosterUrl || "";
      await SceneRepository.updateScene(scenes[i].id, {
        firstFramePosterUrl: scenes[i].firstFramePosterUrl,
        lastFramePosterUrl: scenes[i].lastFramePosterUrl,
      });
    }

    boundaryAssets.push({ boundary, firstFrameUrl, lastFrameUrl });

    await events.emitProgress(payload, {
      stage: "BOUNDARIES_EXTRACTING",
      stageTitle: "FFmpeg Boundary Frame Extraction",
      progress: Math.round(62 + ((i + 1) / diveVideos.length) * 10),
      totalTokensUsed: ctx.currentTokens,
      estimatedCostUsd: ctx.currentCost,
      activeSceneIndex: i,
      totalScenes: sceneCount,
      message: `Extracted & uploaded boundary frames for Scene ${i + 1}.`,
    });
  }
}
