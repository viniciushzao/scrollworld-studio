import { extractSceneHdUrls, SceneMedia } from "@/lib/engine/types";
import { ArtStylePreset, CameraMotion, ProjectSettings, StudioProject } from "@/lib/types/studio";
import {
  normalizeMediaUrl,
  decodeUrlStrict,
  normalizeR2KeyPath,
  getConfiguredR2CdnBases,
  stripR2BucketPrefix,
  isUserOwnedProjectId,
} from "@/lib/storage/r2-utils";
export { normalizeMediaUrl };

interface RawDBVideoClip {
  type?: string;
  status?: string;
  url: string;
  aspectRatio?: string;
  resolution?: string;
}

interface RawDBScene {
  id?: string;
  order?: number;
  index?: number;
  title?: string;
  subtitle?: string | null;
  description?: string | null;
  prompt?: string | null;
  cameraMovement?: string | null;
  stillPosterUrl?: string | null;
  stillUrl?: string | null;
  stillDesktop?: string | null;
  stillMobile?: string | null;
  knockoutUrl?: string | null;
  firstFramePosterUrl?: string | null;
  lastFramePosterUrl?: string | null;
  connectorVideoUrl?: string | null;
  videoDesktopUrl?: string | null;
  videoMobileUrl?: string | null;
  diveScrollPx?: number | null;
  lingerFactor?: number | null;
  duration?: number | null;
  ctaText?: string | null;
  ctaUrl?: string | null;
  cta?: { text: string; url: string };
  tags?: string[];
  metadata?: unknown;
  videoClips?: RawDBVideoClip[];
}

export interface RawDBProject {
  id: string;
  userId?: string | null;
  title?: string;
  description?: string | null;
  brand?: { url?: string | null; accentColor?: string | null; typography?: string | null } | null;
  artStyle?: string;
  cameraMotion?: string;
  creationMode?: "prompt" | "custom-images";
  status?: string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
  aspectRatio?: string;
  dampingFactor?: number;
  lingerFactor?: number;
  scrollSensitivity?: number;
  enableAudio?: boolean;
  audioUrl?: string | null;
  settings?: Partial<ProjectSettings> | null;
  uploadedImages?: unknown;
  scenes?: RawDBScene[];
}

const ART_STYLES: ReadonlyArray<ArtStylePreset> = [
  "hyper-realistic", "cinematic-scifi", "luxury-editorial", "minimalist-apple",
  "cyberpunk-neon", "organic-nature", "retro-futuristic", "isometric-3d",
];

const CAMERA_MOTIONS: ReadonlyArray<CameraMotion> = [
  "forward-dive", "orbital-pan", "macro-zoom", "infinite-plunge", "spiral-ascend", "gentle-glide",
];

function toArtStyle(raw?: string): ArtStylePreset {
  return ART_STYLES.find((item) => item === raw) ?? "hyper-realistic";
}

function toCameraMotion(raw?: string): CameraMotion {
  return CAMERA_MOTIONS.find((item) => item === raw) ?? "forward-dive";
}

function toProjectStatus(raw?: string): StudioProject["status"] {
  const lower = raw?.toLowerCase();
  if (lower === "ready" || lower === "completed") return "ready";
  if (lower === "generating" || lower === "processing" || lower === "running") return "generating";
  if (lower === "error" || lower === "failed") return "error";
  return "draft";
}

export function isProjectOwnedVideoUrl(url: string | undefined | null, projectId?: string): boolean {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if ((trimmed.match(/[?&]key=/gi) || []).length > 1) return false;
  if (trimmed.startsWith("//")) return false;
  const isAbs = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  if (isAbs && !/^https?:\/\//i.test(trimmed)) return false;

  const decoded = decodeUrlStrict(trimmed);
  if (!decoded) return false;
  if (/mock_|seedance_mock_|test_placeholder|test_flower|hero-1080p|\/demos\//i.test(decoded)) {
    return false;
  }
  if (projectId && isUserOwnedProjectId(projectId)) {
    const safeProjectId = projectId.replace(/[^a-zA-Z0-9_-]/g, "");
    if (!safeProjectId || safeProjectId !== projectId) return false;
    try {
      const parsed = new URL(trimmed, "http://localhost");
      if (!isAbs && parsed.pathname === "/api/upload") {
        const keys = parsed.searchParams.getAll("key");
        if (keys.length !== 1) return false;
        const decodedKey = decodeUrlStrict(keys[0]);
        if (!decodedKey) return false;
        return normalizeR2KeyPath(decodedKey).startsWith(`projects/${safeProjectId}/`);
      }
      if (!isAbs) {
        const decodedPath = decodeUrlStrict(parsed.pathname);
        if (!decodedPath) return false;
        return normalizeR2KeyPath(decodedPath).startsWith(`projects/${safeProjectId}/`);
      }
      const proto = parsed.protocol.toLowerCase();
      const host = parsed.hostname.toLowerCase();
      const isLocal = host === "localhost" || host === "127.0.0.1";
      if (proto !== "https:" && !(proto === "http:" && isLocal)) return false;
      const cdnBases = getConfiguredR2CdnBases();
      const matchedBase = cdnBases.find((b) => b.origin === parsed.origin.toLowerCase());
      const isR2Domain = host.endsWith(".r2.cloudflarestorage.com") || host.endsWith(".r2.dev");
      if (typeof window === "undefined" && !matchedBase && !isR2Domain && !isLocal) {
        return false;
      }
      const decodedPath = decodeUrlStrict(parsed.pathname);
      if (!decodedPath) return false;
      let relPath = decodedPath;
      if (matchedBase?.basePath && relPath.startsWith(matchedBase.basePath + "/")) {
        relPath = relPath.slice(matchedBase.basePath.length);
      }
      const keyPath = stripR2BucketPrefix(normalizeR2KeyPath(relPath));
      return keyPath.startsWith(`projects/${safeProjectId}/`);
    } catch {
      return false;
    }
  }
  return true;
}

function sanitizeSceneImageUrl(
  raw: string | null | undefined,
  projectId: string,
  ownerUserId?: string | null
): string {
  const normalized = normalizeMediaUrl(raw);
  if (!normalized) return "";
  if ((normalized.match(/[?&]key=/gi) || []).length > 1) return "";
  const decoded = decodeUrlStrict(normalized);
  if (!decoded) return "";

  let target = normalizeR2KeyPath(decoded);
  try {
    const parsed = new URL(normalized, "http://localhost");
    if (parsed.pathname === "/api/upload") {
      const keys = parsed.searchParams.getAll("key");
      if (keys.length !== 1) return "";
      const dk = decodeUrlStrict(keys[0]);
      if (!dk) return "";
      target = normalizeR2KeyPath(dk);
    } else {
      const dp = decodeUrlStrict(parsed.pathname);
      if (!dp) return "";
      target = normalizeR2KeyPath(dp) + " " + target;
    }
  } catch {
    return "";
  }

  for (const m of target.matchAll(/(?:^|\/|\s|[?&]key=)projects\/([a-zA-Z0-9_-]+)\//g)) {
    if (m[1] !== projectId && isUserOwnedProjectId(m[1])) return "";
  }
  for (const m of target.matchAll(/(?:^|\/|\s|[?&]key=)user_([a-zA-Z0-9_-]+)\//g)) {
    if (isUserOwnedProjectId(projectId) && (!ownerUserId || m[1] !== ownerUserId)) return "";
  }
  return normalized;
}

export function getPlayableProjectScenes(project: StudioProject | null | undefined): SceneMedia[] {
  if (!project || !Array.isArray(project.scenes)) return [];
  return project.scenes.filter((s) => isProjectOwnedVideoUrl(s.videoDesktopUrl, project.id));
}

export function isProjectReadyForPlayback(project: StudioProject | null | undefined): boolean {
  if (!project || project.status !== "ready") return false;
  const scenes = project.scenes || [];
  if (scenes.length === 0) return false;
  const isCustom = project.creationMode === "custom-images";
  if (isCustom) {
    if (scenes.length < 2) return false;
    return scenes.slice(0, scenes.length - 1).every((s) => isProjectOwnedVideoUrl(s.videoDesktopUrl, project.id));
  }
  const hasDives = scenes.every((s) => isProjectOwnedVideoUrl(s.videoDesktopUrl, project.id));
  if (!hasDives) return false;
  if (isUserOwnedProjectId(project.id) && scenes.length > 1) {
    return scenes.slice(0, scenes.length - 1).every((s) => isProjectOwnedVideoUrl(s.connectorVideoUrl, project.id));
  }
  return true;
}

function sanitizePreviewUrl(url?: string): string {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith("blob:")) return "";
  if (trimmed.startsWith("data:image/") || (trimmed.startsWith("data:") && trimmed.length > 512)) return "";
  return trimmed;
}

function pickPersistableUrl(...candidates: Array<string | undefined>): string | undefined {
  for (const candidate of candidates) {
    const clean = sanitizePreviewUrl(candidate);
    if (clean) return clean;
  }
  return undefined;
}

/**
 * Strips ephemeral blob: and large Base64 data URLs while preserving upload preview keys.
 */
export function sanitizeProjectForLocalStorage(project: StudioProject): StudioProject {
  const sanitizedScenes: SceneMedia[] = (project.scenes || []).map((scene) => {
    const cleanStillPoster = sanitizePreviewUrl(scene.stillPosterUrl);
    const cleanStillUrl = sanitizePreviewUrl(scene.stillUrl) || cleanStillPoster;
    const cleanStillDesktop = sanitizePreviewUrl(scene.stillDesktop);
    const cleanStillMobile = sanitizePreviewUrl(scene.stillMobile);
    const fallbackPoster = cleanStillPoster || cleanStillUrl || cleanStillDesktop || cleanStillMobile;

    return {
      ...scene,
      stillUrl: cleanStillUrl || fallbackPoster,
      stillPosterUrl: cleanStillPoster || fallbackPoster,
      ...(cleanStillDesktop ? { stillDesktop: cleanStillDesktop } : { stillDesktop: undefined }),
      ...(cleanStillMobile ? { stillMobile: cleanStillMobile } : { stillMobile: undefined }),
      firstFramePosterUrl: sanitizePreviewUrl(scene.firstFramePosterUrl) || fallbackPoster,
      lastFramePosterUrl: sanitizePreviewUrl(scene.lastFramePosterUrl) || fallbackPoster,
    };
  });

  const sanitizedUploads = Array.isArray(project.uploadedImages)
    ? project.uploadedImages.map((u) => sanitizePreviewUrl(u)).filter(Boolean)
    : undefined;

  return {
    ...project,
    ...(sanitizedUploads ? { uploadedImages: sanitizedUploads } : {}),
    scenes: sanitizedScenes,
  };
}

export function mapDBToStudio(dbProj: RawDBProject): StudioProject {
  const uploadedImages = Array.isArray(dbProj.uploadedImages)
    ? dbProj.uploadedImages.filter((u): u is string => typeof u === "string" && Boolean(u))
    : undefined;

  const mappedProject: StudioProject = {
    id: dbProj.id,
    title: dbProj.title || "Untitled World",
    description: dbProj.description || "",
    brandUrl: dbProj.brand?.url || undefined,
    artStyle: toArtStyle(dbProj.artStyle),
    cameraMotion: toCameraMotion(dbProj.cameraMotion),
    creationMode:
      dbProj.creationMode ||
      ((dbProj.settings as { creationMode?: string } | null | undefined)?.creationMode === "custom-images"
        ? "custom-images"
        : "prompt"),
    ...(uploadedImages ? { uploadedImages } : {}),
    status: toProjectStatus(dbProj.status),
    createdAt: String(dbProj.createdAt || new Date().toISOString()),
    updatedAt: String(dbProj.updatedAt || new Date().toISOString()),
    settings: {
      aspectRatio: dbProj.aspectRatio === "9:16" ? "9:16" : "16:9",
      dampingFactor: dbProj.dampingFactor ?? 0.18,
      lingerFactor: dbProj.lingerFactor ?? 0.3,
      scrollSensitivity: dbProj.scrollSensitivity ?? 1.0,
      enableAudio: dbProj.enableAudio ?? false,
      audioUrl: dbProj.audioUrl || undefined,
      themeColor: dbProj.brand?.accentColor || "#00f3ff",
      fontFamily: dbProj.brand?.typography || "Plus Jakarta Sans",
      showOverlayText: true,
      showScrollIndicator: true,
      showProgressDots: true,
      ...(dbProj.settings || {}),
    },
    scenes: (dbProj.scenes || []).map((s, idx) => {
      const rawDesktop = normalizeMediaUrl(s.videoDesktopUrl) || "";
      const rawMobile = normalizeMediaUrl(s.videoMobileUrl) || "";
      let videoDesktop = isProjectOwnedVideoUrl(rawDesktop, dbProj.id) ? rawDesktop : "";
      let videoMobile = isProjectOwnedVideoUrl(rawMobile, dbProj.id) ? rawMobile : "";
      if (!videoDesktop && s.videoClips && s.videoClips.length > 0) {
        const validClips = s.videoClips.filter((c) => isProjectOwnedVideoUrl(normalizeMediaUrl(c.url), dbProj.id));
        const diveClip = validClips.find((c) => c.type === "DIVE" && c.status === "READY") || validClips[0];
        if (diveClip) {
          videoDesktop = normalizeMediaUrl(diveClip.url);
          if (diveClip.aspectRatio === "9:16" || diveClip.resolution?.includes("720x1280")) {
            videoMobile = normalizeMediaUrl(diveClip.url);
          }
        }
      }
      const connectorClip = s.videoClips?.find(
        (c) => c.type === "CONNECTOR" && isProjectOwnedVideoUrl(normalizeMediaUrl(c.url), dbProj.id)
      );
      const rawConnector = normalizeMediaUrl(s.connectorVideoUrl || connectorClip?.url) || undefined;
      const connectorVideoUrl = isProjectOwnedVideoUrl(rawConnector, dbProj.id) ? rawConnector : undefined;

      const { videoHdDesktopUrl, videoHdMobileUrl } = extractSceneHdUrls(s.metadata);
      const cleanHdDesktop = normalizeMediaUrl(videoHdDesktopUrl) || undefined;
      const cleanHdMobile = normalizeMediaUrl(videoHdMobileUrl) || undefined;
      const ctaText = s.ctaText ?? s.cta?.text;
      const ctaUrl = s.ctaUrl ?? s.cta?.url;
      const resolvedStill =
        sanitizeSceneImageUrl(s.stillPosterUrl, dbProj.id, dbProj.userId) ||
        sanitizeSceneImageUrl(s.stillUrl, dbProj.id, dbProj.userId) ||
        sanitizeSceneImageUrl(s.knockoutUrl, dbProj.id, dbProj.userId) ||
        sanitizeSceneImageUrl(s.stillDesktop, dbProj.id, dbProj.userId);
      const resolvedStillDesktop = sanitizeSceneImageUrl(s.stillDesktop, dbProj.id, dbProj.userId);
      const resolvedStillMobile = sanitizeSceneImageUrl(s.stillMobile, dbProj.id, dbProj.userId);

      return {
        id: s.id || `scene-${idx}`,
        index: s.order ?? s.index ?? idx,
        title: s.title || `Scene ${idx + 1}`,
        subtitle: s.subtitle || "",
        description: s.description || "",
        prompt: s.prompt || s.description || "",
        cameraMovement: s.cameraMovement || "zoom-in",
        stillUrl: resolvedStill,
        stillPosterUrl: resolvedStill,
        ...(resolvedStillDesktop ? { stillDesktop: resolvedStillDesktop } : {}),
        ...(resolvedStillMobile ? { stillMobile: resolvedStillMobile } : {}),
        firstFramePosterUrl: sanitizeSceneImageUrl(s.firstFramePosterUrl, dbProj.id, dbProj.userId) || resolvedStill,
        lastFramePosterUrl: sanitizeSceneImageUrl(s.lastFramePosterUrl, dbProj.id, dbProj.userId) || resolvedStill,
        connectorVideoUrl,
        videoDesktopUrl: videoDesktop,
        videoMobileUrl: videoMobile || videoDesktop,
        videoHdDesktopUrl: isProjectOwnedVideoUrl(cleanHdDesktop, dbProj.id) ? cleanHdDesktop : undefined,
        videoHdMobileUrl: isProjectOwnedVideoUrl(cleanHdMobile, dbProj.id) ? cleanHdMobile : undefined,
        diveScrollPx: s.diveScrollPx || 1200,
        lingerFactor: s.lingerFactor ?? 0.3,
        duration: s.duration || 4.0,
        ctaText: ctaText ?? undefined,
        ctaUrl: ctaUrl ?? undefined,
        cta: ctaText ? { text: ctaText, url: ctaUrl || "" } : undefined,
        tags: s.tags || [],
      };
    }),
  };

  if (mappedProject.status === "ready" && !isProjectReadyForPlayback(mappedProject)) {
    mappedProject.status = "draft";
  }

  return mappedProject;
}

export function mapStudioToDBPayload(project: StudioProject) {
  return {
    title: project.title,
    description: project.description,
    artStyle: project.artStyle,
    cameraMotion: project.cameraMotion,
    creationMode: project.creationMode,
    aspectRatio: project.settings?.aspectRatio || "16:9",
    dampingFactor: project.settings?.dampingFactor,
    lingerFactor: project.settings?.lingerFactor,
    scrollSensitivity: project.settings?.scrollSensitivity,
    enableAudio: project.settings?.enableAudio,
    audioUrl: project.settings?.audioUrl,
    settings: project.settings,
    scenes: (project.scenes || []).map((s, idx) => ({
      id: s.id?.startsWith("scene-") ? undefined : s.id,
      order: s.index ?? idx,
      title: s.title,
      subtitle: s.subtitle,
      description: s.description,
      prompt: s.prompt || s.description || s.title || "Scene description",
      cameraMovement: s.cameraMovement || project.cameraMotion || "forward-dive",
      stillPosterUrl: pickPersistableUrl(s.stillPosterUrl, s.stillUrl, s.stillDesktop),
      firstFramePosterUrl: pickPersistableUrl(s.firstFramePosterUrl, s.stillPosterUrl, s.stillUrl),
      lastFramePosterUrl: pickPersistableUrl(s.lastFramePosterUrl, s.stillPosterUrl, s.stillUrl),
      connectorVideoUrl: s.connectorVideoUrl,
      videoDesktopUrl: s.videoDesktopUrl,
      videoMobileUrl: s.videoMobileUrl,
      ...(s.videoHdDesktopUrl || s.videoHdMobileUrl
        ? {
            metadata: {
              ...(s.videoHdDesktopUrl ? { hdVideoDesktopUrl: s.videoHdDesktopUrl } : {}),
              ...(s.videoHdMobileUrl ? { hdVideoMobileUrl: s.videoHdMobileUrl } : {}),
            },
          }
        : {}),
      diveScrollPx: s.diveScrollPx,
      lingerFactor: s.lingerFactor ?? 0.3,
      duration: s.duration,
      ctaText: s.ctaText ?? s.cta?.text,
      ctaUrl: s.ctaUrl ?? s.cta?.url,
      tags: s.tags,
    })),
  };
}

const PROJECTS_STORAGE_KEY = "orbitflow_projects";
const LEGACY_PROJECTS_STORAGE_KEY = "scrollworld_projects";

export function getLocalProjects(): StudioProject[] {
  if (typeof window === "undefined") return [];
  try {
    const stored = localStorage.getItem(PROJECTS_STORAGE_KEY) || localStorage.getItem(LEGACY_PROJECTS_STORAGE_KEY);
    if (stored) return JSON.parse(stored) as StudioProject[];
  } catch {}
  return [];
}

export function getProjects(): StudioProject[] {
  return getLocalProjects();
}

export function getProjectById(id: string): StudioProject | undefined {
  return getLocalProjects().find((p) => p.id === id);
}

export function saveLocalProject(project: StudioProject): void {
  if (typeof window === "undefined") return;
  try {
    const sanitized = sanitizeProjectForLocalStorage(project);
    const existing = getLocalProjects();
    const idx = existing.findIndex((p) => p.id === sanitized.id);
    const updated = idx >= 0 ? existing.map((item, i) => (i === idx ? sanitized : item)) : [sanitized, ...existing];
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(updated));
  } catch (e: unknown) {
    console.warn("[studio-storage] Failed to persist project in local storage:", e);
    try {
      localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify([sanitizeProjectForLocalStorage(project)]));
    } catch {}
  }
}

export function removeLocalProject(id: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(getLocalProjects().filter((p) => p.id !== id)));
  } catch (e: unknown) {
    console.warn("[studio-storage] Failed to remove project from local storage:", e);
  }
}

export async function fetchProjects(): Promise<StudioProject[]> {
  try {
    const res = await fetch("/api/projects", { credentials: "include", cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { success?: boolean; data?: RawDBProject[] };
      if (json.success && Array.isArray(json.data)) {
        const list = json.data.map(mapDBToStudio);
        if (typeof window !== "undefined") {
          try {
            localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(list.map(sanitizeProjectForLocalStorage)));
          } catch {}
        }
        return list;
      }
    }
  } catch {}
  return getLocalProjects();
}

export async function fetchProjectById(id: string): Promise<StudioProject | null> {
  try {
    const res = await fetch(`/api/projects/${id}`, { credentials: "include", cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { success?: boolean; data?: RawDBProject };
      if (json.success && json.data) {
        const formatted = mapDBToStudio(json.data);
        saveLocalProject(formatted);
        return formatted;
      }
    }
  } catch {}
  return getProjectById(id) || null;
}

export async function deleteProject(id: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/projects/${id}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (res.ok || res.status === 404) {
      removeLocalProject(id);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
