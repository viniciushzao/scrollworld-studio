/**
 * Project Domain Types, Bounded In-Memory Stores, and Slug/Scene Reconciliation Helpers
 */

import * as crypto from "node:crypto";
import { BoundedMap } from "./BoundedMap";
import { CreateProjectInput, UpdateProjectInput } from "@/lib/types/api";
import { prisma } from "./prisma";

export interface DBBrand {
  id: string;
  name: string;
  url?: string | null;
  logoUrl?: string | null;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  typography: string;
  toneOfVoice?: string | null;
  keywords: string[];
  industry?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DBVideoClip {
  id: string;
  sceneId: string;
  type: "DIVE" | "CONNECTOR" | "AMBIENT";
  resolution: string;
  aspectRatio: string;
  format: string;
  url: string;
  blobStoragePath?: string | null;
  duration: number;
  keyint: number;
  crf: number;
  sourceStartFrame?: string | null;
  sourceEndFrame?: string | null;
  ssimScore?: number | null;
  psnrScore?: number | null;
  status: "PENDING" | "PROCESSING" | "READY" | "FAILED";
  metadata?: any;
  createdAt: Date;
  updatedAt: Date;
}

export interface DBScene {
  id: string;
  projectId: string;
  order: number;
  title: string;
  subtitle?: string | null;
  description?: string | null;
  prompt: string;
  cameraMovement: string;
  focalPoint?: string | null;
  stillPosterUrl?: string | null;
  stillPrompt?: string | null;
  knockoutUrl?: string | null;
  firstFramePosterUrl?: string | null;
  lastFramePosterUrl?: string | null;
  connectorVideoUrl?: string | null;
  videoDesktopUrl?: string | null;
  videoMobileUrl?: string | null;
  diveScrollPx: number;
  lingerFactor: number;
  duration: number;
  status: "PENDING" | "GENERATING" | "READY" | "FAILED";
  ctaText?: string | null;
  ctaUrl?: string | null;
  tags: string[];
  metadata?: any;
  videoClips?: DBVideoClip[];
  createdAt: Date;
  updatedAt: Date;
}

export interface DBProject {
  id: string;
  userId?: string | null;
  title: string;
  slug: string;
  description?: string | null;
  status: "DRAFT" | "GENERATING" | "READY" | "FAILED";
  isPublic?: boolean;
  creationMode?: "prompt" | "custom-images";
  artStyle: string;
  cameraMotion: string;
  aspectRatio: string;
  dampingFactor: number;
  lingerFactor: number;
  scrollSensitivity: number;
  enableAudio: boolean;
  audioUrl?: string | null;
  settings?: any;
  metadata?: any;
  brandId?: string | null;
  brand?: DBBrand | null;
  scenes: DBScene[];
  generationJobs?: any[];
  createdAt: Date;
  updatedAt: Date;
}

export type ProjectRecord = DBProject;
export type SceneRecord = DBScene;
export type VideoClipRecord = DBVideoClip;
export type BrandRecord = DBBrand;

const gProject = globalThis as unknown as {
  __projectRepoStore?: {
    memoryProjects: BoundedMap<string, DBProject>;
    memoryClips: BoundedMap<string, DBVideoClip[]>;
  };
};

if (!gProject.__projectRepoStore) {
  gProject.__projectRepoStore = {
    memoryProjects: new BoundedMap<string, DBProject>(500),
    memoryClips: new BoundedMap<string, DBVideoClip[]>(1000),
  };
}

export const memoryProjects: BoundedMap<string, DBProject> = gProject.__projectRepoStore.memoryProjects;
export const memoryClips: BoundedMap<string, DBVideoClip[]> = gProject.__projectRepoStore.memoryClips;

export function getMemoryClips(): BoundedMap<string, DBVideoClip[]> {
  return memoryClips;
}

export function generateProjectSlug(title: string): string {
  const clean = title
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${clean}-${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`;
}

export function buildInitialScenes(projectId: string, input: CreateProjectInput): DBScene[] {
  return (input.scenes || []).map((s, idx) => ({
    id: s.id || `scene_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    projectId,
    order: s.order ?? idx,
    title: s.title,
    subtitle: s.subtitle,
    description: s.description,
    prompt: s.prompt || s.title,
    cameraMovement: s.cameraMovement || input.cameraMotion || "forward-dive",
    focalPoint: s.focalPoint,
    stillPosterUrl: s.stillPosterUrl,
    stillPrompt: s.stillPrompt,
    knockoutUrl: s.knockoutUrl,
    firstFramePosterUrl: s.firstFramePosterUrl,
    lastFramePosterUrl: s.lastFramePosterUrl,
    connectorVideoUrl: s.connectorVideoUrl,
    videoDesktopUrl: s.videoDesktopUrl,
    videoMobileUrl: s.videoMobileUrl,
    diveScrollPx: s.diveScrollPx ?? 1200,
    lingerFactor: s.lingerFactor ?? 0.3,
    duration: s.duration ?? 4.0,
    status: (s.stillPosterUrl && s.videoDesktopUrl ? "READY" : "PENDING") as any,
    ctaText: s.ctaText,
    ctaUrl: s.ctaUrl,
    tags: s.tags || [],
    videoClips: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  }));
}

export function reconcileUpdatedScenes(
  existing: DBProject,
  updatedCameraMotion: string,
  input: UpdateProjectInput
): { reconciledScenes: DBScene[]; matchedExistingIds: Set<string> } {
  const existingSceneMap = new Map<string, DBScene>(existing.scenes.map((s) => [s.id, s]));
  const matchedExistingIds = new Set<string>();

  if (!input.scenes || input.scenes.length === 0) {
    return { reconciledScenes: existing.scenes, matchedExistingIds };
  }

  const reconciledScenes: DBScene[] = input.scenes.map((s, idx) => {
    let matchedScene: DBScene | undefined = s.id ? existingSceneMap.get(s.id) : undefined;
    if (!matchedScene) {
      matchedScene = existing.scenes.find((x) => x.order === (s.order ?? idx) && !matchedExistingIds.has(x.id));
    }

    if (matchedScene) {
      matchedExistingIds.add(matchedScene.id);
      const preservedClips = matchedScene.videoClips || memoryClips.get(matchedScene.id) || [];
      return {
        id: matchedScene.id,
        projectId: existing.id,
        order: s.order ?? idx,
        title: s.title ?? matchedScene.title,
        subtitle: s.subtitle !== undefined ? s.subtitle : matchedScene.subtitle,
        description: s.description !== undefined ? s.description : matchedScene.description,
        prompt: s.prompt || s.title || matchedScene.prompt,
        cameraMovement: s.cameraMovement || updatedCameraMotion || matchedScene.cameraMovement,
        focalPoint: s.focalPoint !== undefined ? s.focalPoint : matchedScene.focalPoint,
        stillPosterUrl: s.stillPosterUrl !== undefined ? s.stillPosterUrl : matchedScene.stillPosterUrl,
        stillPrompt: s.stillPrompt !== undefined ? s.stillPrompt : matchedScene.stillPrompt,
        knockoutUrl: s.knockoutUrl !== undefined ? s.knockoutUrl : matchedScene.knockoutUrl,
        firstFramePosterUrl: s.firstFramePosterUrl !== undefined ? s.firstFramePosterUrl : matchedScene.firstFramePosterUrl,
        lastFramePosterUrl: s.lastFramePosterUrl !== undefined ? s.lastFramePosterUrl : matchedScene.lastFramePosterUrl,
        connectorVideoUrl: s.connectorVideoUrl !== undefined ? s.connectorVideoUrl : matchedScene.connectorVideoUrl,
        videoDesktopUrl: s.videoDesktopUrl !== undefined ? s.videoDesktopUrl : matchedScene.videoDesktopUrl,
        videoMobileUrl: s.videoMobileUrl !== undefined ? s.videoMobileUrl : matchedScene.videoMobileUrl,
        diveScrollPx: s.diveScrollPx ?? matchedScene.diveScrollPx,
        lingerFactor: s.lingerFactor ?? matchedScene.lingerFactor,
        duration: s.duration ?? matchedScene.duration,
        status: (s.status as any) || (s.stillPosterUrl && s.videoDesktopUrl ? "READY" : matchedScene.status),
        ctaText: s.ctaText !== undefined ? s.ctaText : matchedScene.ctaText,
        ctaUrl: s.ctaUrl !== undefined ? s.ctaUrl : matchedScene.ctaUrl,
        tags: s.tags || matchedScene.tags,
        metadata: (s as any).metadata !== undefined ? (s as any).metadata : matchedScene.metadata,
        videoClips: preservedClips,
        createdAt: matchedScene.createdAt,
        updatedAt: new Date(),
      };
    }

    return {
      id: s.id || `scene_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
      projectId: existing.id,
      order: s.order ?? idx,
      title: s.title || "Untitled Scene",
      subtitle: s.subtitle,
      description: s.description,
      prompt: s.prompt || s.title || "Scene prompt",
      cameraMovement: s.cameraMovement || updatedCameraMotion,
      focalPoint: s.focalPoint,
      stillPosterUrl: s.stillPosterUrl,
      stillPrompt: s.stillPrompt,
      knockoutUrl: s.knockoutUrl,
      firstFramePosterUrl: s.firstFramePosterUrl,
      lastFramePosterUrl: s.lastFramePosterUrl,
      connectorVideoUrl: s.connectorVideoUrl,
      videoDesktopUrl: s.videoDesktopUrl,
      videoMobileUrl: s.videoMobileUrl,
      diveScrollPx: s.diveScrollPx ?? 1200,
      lingerFactor: s.lingerFactor ?? 0.3,
      duration: s.duration ?? 4.0,
      status: (s.status as any) || (s.stillPosterUrl && s.videoDesktopUrl ? "READY" : "PENDING"),
      ctaText: s.ctaText,
      ctaUrl: s.ctaUrl,
      tags: s.tags || [],
      metadata: (s as any).metadata,
      videoClips: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  });

  return { reconciledScenes, matchedExistingIds };
}

export async function executeProjectDbUpdate(
  existing: DBProject,
  updated: DBProject,
  input: UpdateProjectInput,
  reconciledScenes: DBScene[],
  matchedExistingIds: Set<string>
): Promise<DBProject> {
  return prisma.$transaction(async (tx: any) => {
    if (input.brand && existing.brandId) {
      await tx.brand.update({ where: { id: existing.brandId }, data: input.brand });
    }
    if (input.scenes && input.scenes.length > 0) {
      const deletedIds = existing.scenes
        .filter((x) => !matchedExistingIds.has(x.id))
        .map((x) => x.id);
      if (deletedIds.length > 0) {
        await tx.scene.deleteMany({ where: { id: { in: deletedIds } } });
      }

      for (let i = 0; i < reconciledScenes.length; i++) {
        const s = reconciledScenes[i];
        if (matchedExistingIds.has(s.id)) {
          await tx.scene.update({ where: { id: s.id }, data: { order: -(i + 1000) } });
        }
      }

      for (const s of reconciledScenes) {
        const { videoClips, createdAt, updatedAt: _u, ...sceneData } = s;
        if (matchedExistingIds.has(s.id)) {
          const { id: _id, projectId: _pid, ...updateFields } = sceneData;
          await tx.scene.update({ where: { id: s.id }, data: updateFields });
        } else {
          await tx.scene.create({ data: sceneData as any });
        }
      }
    }
    return tx.project.update({
      where: { id: existing.id },
      data: {
        title: updated.title,
        description: updated.description,
        artStyle: updated.artStyle,
        cameraMotion: updated.cameraMotion,
        aspectRatio: updated.aspectRatio,
        dampingFactor: updated.dampingFactor,
        lingerFactor: updated.lingerFactor,
        scrollSensitivity: updated.scrollSensitivity,
        enableAudio: updated.enableAudio,
        audioUrl: updated.audioUrl,
        status: updated.status as any,
        isPublic: updated.isPublic,
        creationMode: updated.creationMode,
        settings: (input as any).settings !== undefined ? (input as any).settings : existing.settings,
      },
      include: {
        brand: true,
        scenes: { orderBy: { order: "asc" }, include: { videoClips: true } },
        generationJobs: { take: 1, orderBy: { createdAt: "desc" } },
      },
    });
  }) as unknown as Promise<DBProject>;
}
