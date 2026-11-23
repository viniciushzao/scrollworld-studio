/**
 * Central Resilient Database Repository Layer for ScrollWorld Studio
 * Modularized per Vibe Coding Toolkit guidelines (05-parallel-wave-dispatch.md & 09-file-size-refactor.md).
 * Re-exports all domain repositories, interfaces, and persistence models.
 */

import { prisma, isDatabaseConfigured } from "./prisma";
import {
  DBVideoClip,
  DBScene,
  VideoClipRecord,
  SceneRecord,
  ProjectRepository,
  getMemoryClips,
} from "./project-repository";

// Re-export modular domain repositories and contracts
export * from "./prisma";
export * from "./BoundedMap";
export * from "./credit-repository";
export * from "./project-repository";
export * from "./job-repository";
export * from "./analytics-repository";
export * from "./webhook-repository";
export * from "./commercial-repository";

const memoryClips = getMemoryClips();

/**
 * ============================================================================
 * Video Clip Repository (ADR-004 - Checkpoint Persistence)
 * ============================================================================
 */
export class VideoClipRepository {
  static async saveClip(data: {
    sceneId: string;
    type?: "DIVE" | "CONNECTOR" | "AMBIENT";
    resolution?: string;
    aspectRatio?: string;
    format?: string;
    url: string;
    blobStoragePath?: string | null;
    duration?: number;
    keyint?: number;
    crf?: number;
    status?: "PENDING" | "PROCESSING" | "READY" | "FAILED";
    metadata?: any;
  }): Promise<DBVideoClip> {
    const clipType = data.type || "DIVE";
    const clipStatus = data.status || "READY";
    const clipId = `clip_${Math.random().toString(36).substring(2, 11)}`;

    const clip: DBVideoClip = {
      id: clipId,
      sceneId: data.sceneId,
      type: clipType,
      resolution: data.resolution || "1080p",
      aspectRatio: data.aspectRatio || "16:9",
      format: data.format || "mp4",
      url: data.url,
      blobStoragePath: data.blobStoragePath || null,
      duration: data.duration ?? 4.0,
      keyint: data.keyint ?? 8,
      crf: data.crf ?? 20,
      status: clipStatus,
      metadata: data.metadata || null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (isDatabaseConfigured()) {
      try {
        const existing = await prisma.videoClip.findFirst({
          where: { sceneId: data.sceneId, type: clipType as any },
        });

        if (existing) {
          const updated = await prisma.videoClip.update({
            where: { id: existing.id },
            data: {
              url: data.url,
              status: clipStatus as any,
              resolution: data.resolution || existing.resolution,
              aspectRatio: data.aspectRatio || existing.aspectRatio,
              format: data.format || existing.format,
              duration: data.duration ?? existing.duration,
              blobStoragePath: data.blobStoragePath !== undefined ? data.blobStoragePath : existing.blobStoragePath,
              keyint: data.keyint ?? existing.keyint,
              crf: data.crf ?? existing.crf,
              metadata: data.metadata !== undefined ? data.metadata : (existing.metadata as any),
            },
          });
          return updated as unknown as DBVideoClip;
        } else {
          const created = await prisma.videoClip.create({
            data: {
              id: clip.id,
              sceneId: data.sceneId,
              type: clipType as any,
              resolution: clip.resolution,
              aspectRatio: clip.aspectRatio,
              format: clip.format,
              url: clip.url,
              blobStoragePath: clip.blobStoragePath,
              duration: clip.duration,
              keyint: clip.keyint,
              crf: clip.crf,
              status: clipStatus as any,
              metadata: clip.metadata,
            },
          });
          return created as unknown as DBVideoClip;
        }
      } catch (err: any) {
        if (err?.code === "P2002") {
          const retryExisting = await prisma.videoClip.findFirst({
            where: { sceneId: data.sceneId, type: clipType as any },
          });
          if (retryExisting) {
            const updated = await prisma.videoClip.update({
              where: { id: retryExisting.id },
              data: {
                url: data.url,
                status: clipStatus as any,
                resolution: data.resolution || retryExisting.resolution,
                aspectRatio: data.aspectRatio || retryExisting.aspectRatio,
                format: data.format || retryExisting.format,
                duration: data.duration ?? retryExisting.duration,
                blobStoragePath: data.blobStoragePath !== undefined ? data.blobStoragePath : retryExisting.blobStoragePath,
                keyint: data.keyint ?? retryExisting.keyint,
                crf: data.crf ?? retryExisting.crf,
                metadata: data.metadata !== undefined ? data.metadata : (retryExisting.metadata as any),
              },
            });
            return updated as unknown as DBVideoClip;
          }
        }
        if (process.env.NODE_ENV === "production") {
          console.error("[VideoClipRepository.saveClip] Production DB failure:", err);
          throw new Error(`Failed to persist VideoClip in database: ${err?.message || err}`);
        }
        console.warn("[VideoClipRepository.saveClip] Database save failed, using memory store:", err);
      }
    }

    const existingClips = memoryClips.get(data.sceneId) || [];
    const idx = existingClips.findIndex((c) => c.type === clipType);
    if (idx >= 0) {
      existingClips[idx] = {
        ...existingClips[idx],
        ...clip,
        id: existingClips[idx].id,
        updatedAt: new Date(),
      };
    } else {
      existingClips.push(clip);
    }
    memoryClips.set(data.sceneId, existingClips);

    return clip;
  }

  static async findReadyClip(
    sceneId: string,
    type: "DIVE" | "CONNECTOR" | "AMBIENT" = "DIVE"
  ): Promise<DBVideoClip | null> {
    if (isDatabaseConfigured()) {
      try {
        const clip = await prisma.videoClip.findFirst({
          where: { sceneId, type: type as any, status: "READY", url: { not: "" } },
        });
        if (clip) return clip as unknown as DBVideoClip;
      } catch {}
    }

    const directClips = memoryClips.get(sceneId);
    if (directClips) {
      const found = directClips.find((c) => c.type === type && c.status === "READY" && c.url);
      if (found) return found;
    }

    return null;
  }

  static async findClipsBySceneId(sceneId: string): Promise<DBVideoClip[]> {
    if (isDatabaseConfigured()) {
      try {
        const clips = await prisma.videoClip.findMany({
          where: { sceneId },
          orderBy: { createdAt: "asc" },
        });
        return clips as unknown as DBVideoClip[];
      } catch {}
    }

    const direct = memoryClips.get(sceneId);
    if (direct && direct.length > 0) return direct;
    return [];
  }
}

/**
 * ============================================================================
 * Scene Repository (ADR-004 - Checkpoint Management)
 * ============================================================================
 */
export class SceneRepository {
  static async findById(sceneId: string): Promise<DBScene | null> {
    if (isDatabaseConfigured()) {
      try {
        const scene = await prisma.scene.findUnique({
          where: { id: sceneId },
          include: { videoClips: true },
        });
        if (scene) return scene as unknown as DBScene;
      } catch {}
    }
    return ProjectRepository.findSceneInMemory(sceneId);
  }

  static async updateScene(
    sceneId: string,
    data: Partial<DBScene>
  ): Promise<DBScene | null> {
    if (isDatabaseConfigured()) {
      try {
        const { videoClips, createdAt, updatedAt: _u, ...updateData } = data as any;
        const updated = await prisma.scene.update({
          where: { id: sceneId },
          data: updateData,
          include: { videoClips: true },
        });
        ProjectRepository.updateSceneInMemory(sceneId, updated as unknown as DBScene);
        return updated as unknown as DBScene;
      } catch (err) {
        console.warn("[SceneRepository.updateScene] DB update failed:", err);
      }
    }
    return ProjectRepository.updateSceneInMemory(sceneId, data);
  }

  static async updateStatus(
    sceneId: string,
    status: "PENDING" | "GENERATING" | "READY" | "FAILED",
    extra?: {
      stillPosterUrl?: string;
      firstFramePosterUrl?: string;
      lastFramePosterUrl?: string;
      connectorVideoUrl?: string;
      videoDesktopUrl?: string;
      videoMobileUrl?: string;
    }
  ): Promise<DBScene | null> {
    return this.updateScene(sceneId, {
      status,
      ...extra,
    });
  }
}
