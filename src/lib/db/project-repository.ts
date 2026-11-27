/**
 * Project Repository with Strict Multi-Tenant Isolation (ADR-002) & Differential Upsert
 * Enforces IDOR protection, bounds memory caches, and prevents unauthenticated data leakage.
 */

import * as crypto from "node:crypto";
import { prisma, isDatabaseConfigured } from "./prisma";
import { CreateProjectInput, UpdateProjectInput } from "@/lib/types/api";
import {
  DBBrand,
  DBVideoClip,
  DBScene,
  DBProject,
  ProjectRecord,
  SceneRecord,
  VideoClipRecord,
  BrandRecord,
  memoryProjects,
  memoryClips,
  getMemoryClips,
  generateProjectSlug,
  buildInitialScenes,
  reconcileUpdatedScenes,
  executeProjectDbUpdate,
} from "./project-types-and-mappers";

export type {
  DBBrand,
  DBVideoClip,
  DBScene,
  DBProject,
  ProjectRecord,
  SceneRecord,
  VideoClipRecord,
  BrandRecord,
};
export { getMemoryClips };

export class ProjectRepository {
  /**
   * Lists projects with strict tenant scoping. If userId is omitted and includeAllForAdmin is false, returns [] (IDOR defense).
   */
  static async list(
    params?:
      | { status?: string; limit?: number; userId?: string; includeAllForAdmin?: boolean }
      | string
  ): Promise<DBProject[]> {
    const opts = typeof params === "string" ? { userId: params } : params;
    const userId = opts?.userId;
    const includeAllForAdmin = opts?.includeAllForAdmin === true;

    if (!userId && !includeAllForAdmin) {
      return [];
    }

    if (isDatabaseConfigured()) {
      try {
        const whereClause: any = {};
        if (userId) whereClause.userId = userId;
        if (opts?.status) whereClause.status = opts.status;

        const dbProjects = await prisma.project.findMany({
          where: whereClause,
          include: {
            brand: true,
            scenes: { orderBy: { order: "asc" }, include: { videoClips: true } },
            generationJobs: { take: 1, orderBy: { createdAt: "desc" } },
          },
          orderBy: { createdAt: "desc" },
          take: opts?.limit || 50,
        });
        if (dbProjects.length > 0) return dbProjects as unknown as DBProject[];
      } catch {}
    }

    const list: DBProject[] = [];
    const seenIds = new Set<string>();
    for (const project of memoryProjects.values()) {
      const matchesTenant = includeAllForAdmin || project.userId === userId;
      if (!seenIds.has(project.id) && matchesTenant) {
        seenIds.add(project.id);
        if (!opts?.status || project.status === opts.status) list.push(project);
      }
    }
    return list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  static async findByIdOrSlug(idOrSlug: string, userId?: string): Promise<DBProject | null> {
    if (isDatabaseConfigured()) {
      try {
        const dbProject = await prisma.project.findFirst({
          where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
          include: {
            brand: true,
            scenes: { orderBy: { order: "asc" }, include: { videoClips: true } },
            generationJobs: {
              take: 5,
              orderBy: { createdAt: "desc" },
              include: { logs: { orderBy: { timestamp: "desc" }, take: 20 } },
            },
          },
        });
        if (dbProject) {
          const project = dbProject as unknown as DBProject;
          if (userId && project.userId && project.userId !== userId) return null;
          return project;
        }
      } catch (err) {
        if (process.env.NODE_ENV === "production") throw err;
      }
    }

    const project = memoryProjects.get(idOrSlug) || null;
    if (project && userId && project.userId && project.userId !== userId) return null;
    return project;
  }

  static async create(input: CreateProjectInput, userId?: string): Promise<DBProject> {
    const slug = generateProjectSlug(input.title);
    const projectId = `proj_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;

    let brandRecord: DBBrand | null = null;
    if (input.brand) {
      brandRecord = {
        id: `brand_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
        name: input.brand.name,
        url: input.brand.url,
        logoUrl: input.brand.logoUrl,
        primaryColor: input.brand.primaryColor || "#6366f1",
        secondaryColor: input.brand.secondaryColor || "#a855f7",
        accentColor: input.brand.accentColor || "#ec4899",
        typography: input.brand.typography || "Inter, sans-serif",
        toneOfVoice: input.brand.toneOfVoice,
        keywords: input.brand.keywords || [],
        industry: input.brand.industry,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    }

    const scenes = buildInitialScenes(projectId, input);

    const project: DBProject = {
      id: projectId,
      userId: userId || null,
      title: input.title,
      slug,
      description: input.description,
      status: "DRAFT",
      isPublic: false,
      creationMode: input.creationMode || "prompt",
      artStyle: input.artStyle || "hyper-realistic",
      cameraMotion: input.cameraMotion || "forward-dive",
      aspectRatio: input.aspectRatio || "16:9",
      dampingFactor: input.dampingFactor ?? 0.18,
      lingerFactor: input.lingerFactor ?? 0.3,
      scrollSensitivity: input.scrollSensitivity ?? 1.0,
      enableAudio: input.enableAudio ?? false,
      audioUrl: input.audioUrl,
      brandId: brandRecord?.id,
      brand: brandRecord,
      scenes,
      generationJobs: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (isDatabaseConfigured()) {
      try {
        const created = await prisma.project.create({
          data: {
            id: project.id,
            userId: project.userId,
            title: project.title,
            slug: project.slug,
            description: project.description,
            status: project.status as any,
            isPublic: project.isPublic,
            creationMode: project.creationMode,
            artStyle: project.artStyle,
            cameraMotion: project.cameraMotion,
            aspectRatio: project.aspectRatio,
            dampingFactor: project.dampingFactor,
            lingerFactor: project.lingerFactor,
            scrollSensitivity: project.scrollSensitivity,
            enableAudio: project.enableAudio,
            audioUrl: project.audioUrl,
            brand: brandRecord ? { create: brandRecord } : undefined,
            scenes: {
              create: scenes.map(({ videoClips, createdAt, updatedAt, projectId: _pid, ...s }) => s as any),
            },
          },
          include: { brand: true, scenes: { include: { videoClips: true } } },
        });
        if (process.env.NODE_ENV !== "production") {
          memoryProjects.set(created.id, created as unknown as DBProject);
          memoryProjects.set(created.slug, created as unknown as DBProject);
        }
        return created as unknown as DBProject;
      } catch (dbErr) {
        console.error(`[ProjectRepository.create] PostgreSQL write failed, falling back to memory:`, dbErr);
      }
    }

    memoryProjects.set(project.id, project);
    memoryProjects.set(project.slug, project);
    return project;
  }

  static async update(
    id: string,
    input: UpdateProjectInput,
    userId?: string,
    options?: { bypassOwnership?: boolean }
  ): Promise<DBProject | null> {
    const existing = await this.findByIdOrSlug(id);
    if (!existing) return null;

    const isInternal = options?.bypassOwnership || userId === "system";
    if (!isInternal && existing.userId && (!userId || existing.userId !== userId)) {
      throw new Error(`Unauthorized: Project does not belong to user ${userId || "anonymous"}`);
    }

    const updated: DBProject = {
      ...existing,
      title: input.title ?? existing.title,
      description: input.description !== undefined ? input.description : existing.description,
      artStyle: input.artStyle ?? existing.artStyle,
      cameraMotion: input.cameraMotion ?? existing.cameraMotion,
      aspectRatio: input.aspectRatio ?? existing.aspectRatio,
      dampingFactor: input.dampingFactor ?? existing.dampingFactor,
      lingerFactor: input.lingerFactor ?? existing.lingerFactor,
      scrollSensitivity: input.scrollSensitivity ?? existing.scrollSensitivity,
      enableAudio: input.enableAudio ?? existing.enableAudio,
      audioUrl: input.audioUrl !== undefined ? input.audioUrl : existing.audioUrl,
      status: (input.status as any) ?? existing.status,
      isPublic: (input as any).isPublic !== undefined ? (input as any).isPublic : existing.isPublic,
      creationMode: input.creationMode ?? existing.creationMode ?? "prompt",
      settings: (input as any).settings !== undefined ? (input as any).settings : existing.settings,
      updatedAt: new Date(),
    };

    if (input.brand && updated.brand) {
      updated.brand = { ...updated.brand, ...input.brand, updatedAt: new Date() };
    }

    const { reconciledScenes, matchedExistingIds } = reconcileUpdatedScenes(
      existing,
      updated.cameraMotion,
      input
    );
    updated.scenes = reconciledScenes;

    if (isDatabaseConfigured()) {
      try {
        const result = await executeProjectDbUpdate(
          existing,
          updated,
          input,
          reconciledScenes,
          matchedExistingIds
        );
        if (process.env.NODE_ENV !== "production") {
          memoryProjects.set(result.id, result);
          memoryProjects.set(result.slug, result);
        }
        return result;
      } catch (err) {
        if (process.env.NODE_ENV === "production") throw err;
        console.warn("[ProjectRepository.update] DB update failed, falling back to memory:", err);
      }
    }

    if (input.scenes && input.scenes.length > 0) {
      for (const scene of existing.scenes) {
        if (!matchedExistingIds.has(scene.id)) memoryClips.delete(scene.id);
      }
    }
    memoryProjects.set(existing.id, updated);
    memoryProjects.set(existing.slug, updated);
    return updated;
  }

  private static readonly STALE_LOCK_MS = 35 * 60 * 1000;

  static async acquireRenderLock(
    idOrSlug: string
  ): Promise<{ acquired: boolean; previousStatus: DBProject["status"]; project: DBProject | null }> {
    const existing = await this.findByIdOrSlug(idOrSlug);
    if (!existing) {
      return { acquired: false, previousStatus: "DRAFT", project: null };
    }
    const staleCutoff = new Date(Date.now() - this.STALE_LOCK_MS);
    const updatedMs = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
    const isStale = existing.status === "GENERATING" && updatedMs > 0 && updatedMs < staleCutoff.getTime();
    if (existing.status === "GENERATING" && !isStale) {
      return { acquired: false, previousStatus: "GENERATING", project: existing };
    }
    const previousStatus: DBProject["status"] =
      existing.status === "GENERATING" ? "DRAFT" : existing.status || "DRAFT";

    if (isDatabaseConfigured()) {
      const res = await prisma.project.updateMany({
        where: {
          id: existing.id,
          OR: [{ status: { not: "GENERATING" } }, { updatedAt: { lt: staleCutoff } }],
        },
        data: { status: "GENERATING", updatedAt: new Date() },
      });
      if (res.count === 0) {
        const latest = await prisma.project.findUnique({ where: { id: existing.id } });
        if (!latest) return { acquired: false, previousStatus: "DRAFT", project: null };
        return { acquired: false, previousStatus: "GENERATING", project: existing };
      }
      const locked: DBProject = { ...existing, status: "GENERATING", updatedAt: new Date() };
      if (process.env.NODE_ENV !== "production") {
        memoryProjects.set(locked.id, locked);
        memoryProjects.set(locked.slug, locked);
      }
      return { acquired: true, previousStatus, project: locked };
    }

    const currentMem = memoryProjects.get(existing.id) || existing;
    const memUpdatedMs = currentMem.updatedAt ? new Date(currentMem.updatedAt).getTime() : 0;
    const memStale = currentMem.status === "GENERATING" && memUpdatedMs > 0 && memUpdatedMs < staleCutoff.getTime();
    if (currentMem.status === "GENERATING" && !memStale) {
      return { acquired: false, previousStatus: "GENERATING", project: currentMem };
    }
    const memPrevStatus: DBProject["status"] =
      currentMem.status === "GENERATING" ? "DRAFT" : currentMem.status || "DRAFT";
    const lockedMem: DBProject = { ...currentMem, status: "GENERATING", updatedAt: new Date() };
    memoryProjects.set(lockedMem.id, lockedMem);
    memoryProjects.set(lockedMem.slug, lockedMem);
    return { acquired: true, previousStatus: memPrevStatus, project: lockedMem };
  }

  static async releaseRenderLock(
    projectId: string,
    targetStatus: DBProject["status"]
  ): Promise<void> {
    const safeTarget: DBProject["status"] = targetStatus === "GENERATING" ? "DRAFT" : targetStatus;
    if (isDatabaseConfigured()) {
      await prisma.project.updateMany({
        where: { id: projectId, status: "GENERATING" },
        data: { status: safeTarget, updatedAt: new Date() },
      });
    }
    const mem = memoryProjects.get(projectId);
    if (mem && mem.status === "GENERATING") {
      const updated = { ...mem, status: safeTarget, updatedAt: new Date() };
      memoryProjects.set(updated.id, updated);
      memoryProjects.set(updated.slug, updated);
    }
  }

  static async delete(
    id: string,
    userId?: string,
    adminOverrideOrOpts: boolean | { bypassOwnership?: boolean } = false
  ): Promise<boolean> {
    const existing = await this.findByIdOrSlug(id);
    if (!existing) return false;

    const adminOverride =
      typeof adminOverrideOrOpts === "boolean"
        ? adminOverrideOrOpts
        : Boolean(adminOverrideOrOpts?.bypassOwnership);

    if (existing.userId && !adminOverride && (!userId || existing.userId !== userId)) {
      throw new Error(`Unauthorized: Project does not belong to user ${userId || "anonymous"}`);
    }

    if (isDatabaseConfigured()) {
      try {
        await prisma.project.delete({ where: { id: existing.id } });
      } catch {}
    }

    // Clean up Cloudflare R2 media assets for the project
    try {
      const { r2Client } = await import("@/lib/storage/r2");
      await r2Client.deletePrefix(`projects/${existing.id}`);
    } catch {}

    for (const scene of existing.scenes) memoryClips.delete(scene.id);
    memoryProjects.delete(existing.id);
    memoryProjects.delete(existing.slug);
    return true;
  }

  static findSceneInMemory(sceneId: string): DBScene | null {
    for (const project of memoryProjects.values()) {
      const scene = project.scenes?.find((s) => s.id === sceneId);
      if (scene) return scene;
    }
    return null;
  }

  static updateSceneInMemory(sceneId: string, data: Partial<DBScene>): DBScene | null {
    let updatedScene: DBScene | null = null;
    for (const project of memoryProjects.values()) {
      const idx = project.scenes?.findIndex((s) => s.id === sceneId) ?? -1;
      if (idx >= 0) {
        const existingScene = project.scenes[idx];
        const merged: DBScene = {
          ...existingScene,
          ...data,
          id: existingScene.id,
          projectId: existingScene.projectId,
          updatedAt: new Date(),
        };
        project.scenes[idx] = merged;
        project.updatedAt = new Date();
        updatedScene = merged;
      }
    }
    return updatedScene;
  }

  /**
   * Lightweight 4-column lookup for media ACL checks (avoids 4-table joins during HTTP 206 video scrubbing).
   */
  static async findMediaAccessMeta(
    idOrSlug: string
  ): Promise<{ id: string; slug: string; isPublic: boolean; userId: string | null } | null> {
    if (!idOrSlug) return null;

    if (isDatabaseConfigured()) {
      try {
        const row = await prisma.project.findFirst({
          where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
          select: { id: true, slug: true, isPublic: true, userId: true },
        });
        if (row) {
          return {
            id: row.id,
            slug: row.slug,
            isPublic: row.isPublic === true,
            userId: row.userId || null,
          };
        }
        if (process.env.NODE_ENV === "production") {
          return null;
        }
      } catch (err: unknown) {
        if (process.env.NODE_ENV === "production") {
          console.error("[ProjectRepository.findMediaAccessMeta] Production DB failure:", err);
          return null;
        }
      }
    }

    const cached = memoryProjects.get(idOrSlug);
    if (cached) {
      return {
        id: cached.id,
        slug: cached.slug,
        isPublic: cached.isPublic === true,
        userId: cached.userId || null,
      };
    }
    return null;
  }

  /**
   * Checks whether a user-uploaded poster asset is referenced by a published public project
   * owned by the same tenant (prevents cross-tenant poster spoofing).
   */
  static async isAssetReferencedByPublicProject(cleanKey: string): Promise<boolean> {
    if (!cleanKey) return false;
    const ownerMatch = cleanKey.match(/^user_([a-zA-Z0-9_-]+)\//);
    const ownerId = ownerMatch ? ownerMatch[1] : null;
    const encodedKey = encodeURIComponent(cleanKey);
    const candidates = [
      cleanKey,
      `/api/upload?key=${cleanKey}`,
      `/api/upload?key=${encodedKey}`,
    ];
    const rawCdn = (process.env.R2_PUBLIC_DOMAIN || process.env.R2_PUBLIC_URL || "").trim().replace(/\/+$/, "");
    if (rawCdn) {
      const cdnBase = /^https?:\/\//i.test(rawCdn) ? rawCdn : `https://${rawCdn}`;
      candidates.push(`${cdnBase}/${cleanKey}`);
    }

    if (isDatabaseConfigured()) {
      try {
        const match = await prisma.scene.findFirst({
          where: {
            project: ownerId ? { isPublic: true, userId: ownerId } : { isPublic: true },
            OR: [
              { stillPosterUrl: { in: candidates } },
              { firstFramePosterUrl: { in: candidates } },
              { lastFramePosterUrl: { in: candidates } },
              { knockoutUrl: { in: candidates } },
            ],
          },
          select: { id: true },
        });
        if (match) return true;
        if (process.env.NODE_ENV === "production") {
          return false;
        }
      } catch (err: unknown) {
        if (process.env.NODE_ENV === "production") {
          console.error("[ProjectRepository.isAssetReferencedByPublicProject] Production DB failure:", err);
          return false;
        }
      }
    }

    const candidateSet = new Set(candidates);
    for (const proj of memoryProjects.values()) {
      if (proj.isPublic !== true) continue;
      if (ownerId && proj.userId !== ownerId) continue;
      if (
        proj.scenes.some(
          (s) =>
            (s.stillPosterUrl && candidateSet.has(s.stillPosterUrl)) ||
            (s.firstFramePosterUrl && candidateSet.has(s.firstFramePosterUrl)) ||
            (s.lastFramePosterUrl && candidateSet.has(s.lastFramePosterUrl)) ||
            (s.knockoutUrl && candidateSet.has(s.knockoutUrl))
        )
      ) {
        return true;
      }
    }

    return false;
  }

  static clearInMemory(): void {
    memoryProjects.clear();
    memoryClips.clear();
  }
}

export default ProjectRepository;
