import { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { ProjectRepository, DBProject } from "@/lib/db/repository";
import { SAMPLE_WORLDS } from "@/lib/data/sample-worlds";
import { ArtStylePreset, CameraMotion, ProjectSettings, StudioProject } from "@/lib/types/studio";
import { extractSceneHdUrls, SceneMedia } from "@/lib/engine/types";
import { normalizeMediaUrl } from "@/lib/storage/r2-utils";
import { PreviewClient } from "./PreviewClient";

interface PageProps {
  params: Promise<{ id: string }>;
}

const VALID_ART_STYLES: ReadonlyArray<ArtStylePreset> = [
  "hyper-realistic",
  "cinematic-scifi",
  "luxury-editorial",
  "minimalist-apple",
  "cyberpunk-neon",
  "organic-nature",
  "retro-futuristic",
  "isometric-3d",
];

const VALID_CAMERA_MOTIONS: ReadonlyArray<CameraMotion> = [
  "forward-dive",
  "orbital-pan",
  "macro-zoom",
  "infinite-plunge",
  "spiral-ascend",
  "gentle-glide",
];

function toArtStyle(raw?: string): ArtStylePreset {
  return VALID_ART_STYLES.find((s) => s === raw) ?? "hyper-realistic";
}

function toCameraMotion(raw?: string): CameraMotion {
  return VALID_CAMERA_MOTIONS.find((m) => m === raw) ?? "forward-dive";
}

function toProjectStatus(raw?: string): StudioProject["status"] {
  const lower = raw?.toLowerCase();
  if (lower === "draft" || lower === "generating" || lower === "ready" || lower === "error") {
    return lower;
  }
  return "ready";
}

/**
 * Maps database project record into client-ready StudioProject format.
 */
function formatProject(dbProject: DBProject): StudioProject {
  const scenes: SceneMedia[] = (dbProject.scenes || []).map((s, idx) => {
    let videoDesktop = s.videoDesktopUrl || "";
    let videoMobile = s.videoMobileUrl || "";

    if (!videoDesktop && s.videoClips && s.videoClips.length > 0) {
      const diveClip =
        s.videoClips.find((c) => c.type === "DIVE" && c.status === "READY") || s.videoClips[0];
      if (diveClip) {
        videoDesktop = diveClip.url;
        if (diveClip.aspectRatio === "9:16" || diveClip.resolution?.includes("720x1280")) {
          videoMobile = diveClip.url;
        }
      }
    }

    const connectorClip = s.videoClips?.find((c) => c.type === "CONNECTOR");
    const { videoHdDesktopUrl, videoHdMobileUrl } = extractSceneHdUrls(s.metadata);
    const resolvedPoster = normalizeMediaUrl(s.stillPosterUrl || s.knockoutUrl || "");

    return {
      id: s.id || `scene-${idx}`,
      index: s.order ?? idx,
      title: s.title || `Scene ${idx + 1}`,
      subtitle: s.subtitle || "",
      description: s.description || "",
      prompt: s.prompt || "",
      stillPosterUrl: resolvedPoster,
      stillUrl: resolvedPoster,
      firstFramePosterUrl: normalizeMediaUrl(s.firstFramePosterUrl) || resolvedPoster,
      lastFramePosterUrl: normalizeMediaUrl(s.lastFramePosterUrl) || resolvedPoster,
      connectorVideoUrl: normalizeMediaUrl(s.connectorVideoUrl || connectorClip?.url) || undefined,
      videoDesktopUrl: normalizeMediaUrl(videoDesktop),
      videoMobileUrl: normalizeMediaUrl(videoMobile || videoDesktop),
      videoHdDesktopUrl: normalizeMediaUrl(videoHdDesktopUrl) || undefined,
      videoHdMobileUrl: normalizeMediaUrl(videoHdMobileUrl) || undefined,
      duration: s.duration || 4.0,
      diveScrollPx: s.diveScrollPx || 1200,
      lingerFactor: s.lingerFactor ?? 0.35,
      tags: Array.isArray(s.tags) ? s.tags : [],
      cta: s.ctaText ? { text: s.ctaText, url: s.ctaUrl || "#" } : undefined,
    };
  });

  const extraSettings =
    dbProject.settings && typeof dbProject.settings === "object"
      ? (dbProject.settings as Partial<ProjectSettings>)
      : {};

  return {
    id: dbProject.id,
    title: dbProject.title || "Untitled OrbitFlow Experience",
    description: dbProject.description || "Interactive spatial scroll experience",
    brandUrl: dbProject.brand?.url || undefined,
    artStyle: toArtStyle(dbProject.artStyle),
    cameraMotion: toCameraMotion(dbProject.cameraMotion),
    status: toProjectStatus(dbProject.status),
    createdAt:
      dbProject.createdAt instanceof Date
        ? dbProject.createdAt.toISOString()
        : String(dbProject.createdAt || new Date().toISOString()),
    updatedAt:
      dbProject.updatedAt instanceof Date
        ? dbProject.updatedAt.toISOString()
        : String(dbProject.updatedAt || new Date().toISOString()),
    settings: {
      aspectRatio: dbProject.aspectRatio === "9:16" ? "9:16" : "16:9",
      dampingFactor: dbProject.dampingFactor ?? 0.18,
      lingerFactor: dbProject.lingerFactor ?? 0.35,
      scrollSensitivity: dbProject.scrollSensitivity ?? 1.0,
      enableAudio: dbProject.enableAudio ?? false,
      audioUrl: dbProject.audioUrl || undefined,
      themeColor: dbProject.brand?.accentColor || "#06b6d4",
      fontFamily: dbProject.brand?.typography || "Plus Jakarta Sans",
      showOverlayText: true,
      showScrollIndicator: true,
      showProgressDots: true,
      ...extraSettings,
    },
    scenes,
  };
}

async function getProjectData(id: string): Promise<StudioProject | null> {
  try {
    const dbProj = await ProjectRepository.findByIdOrSlug(id);
    if (dbProj) {
      let authUserId: string | null = null;
      let authUserRole: string | null = null;
      try {
        const headerList = await headers();
        authUserId = headerList.get("x-user-id");
        authUserRole = headerList.get("x-user-role");
      } catch {}

      const isPublic = Boolean(
        dbProj.isPublic === true || (dbProj.isPublic !== false && !dbProj.userId)
      );

      const isOwnerOrAdmin = Boolean(
        (authUserId && dbProj.userId === authUserId) || authUserRole === "ADMIN"
      );

      if (!isPublic && !isOwnerOrAdmin) {
        return null;
      }

      return formatProject(dbProj);
    }
  } catch (err) {
    console.error(`[PreviewPage] Error querying repository for id "${id}":`, err);
  }

  const sample = SAMPLE_WORLDS.find(
    (p) => p.id === id || ("slug" in p && (p as { slug?: string }).slug === id)
  );
  if (sample) return sample;

  if (id === "sample" || id === "demo" || id === "default" || id === "samsung-s26-ultra") {
    return SAMPLE_WORLDS[0] || null;
  }

  return null;
}

/**
 * Dynamic OpenGraph / Twitter metadata generator (ADR-005)
 */
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const project = await getProjectData(id);

  if (!project) {
    return {
      title: "Experience Not Found — Orbit Flow Space",
      description: "The requested interactive spatial scroll project was not found.",
      robots: { index: false, follow: false },
    };
  }

  const firstScene = project.scenes[0];
  const posterImage =
    firstScene?.stillPosterUrl ||
    firstScene?.stillUrl ||
    "/generated/stills/samsung_s26_scene1_start.png";

  return {
    title: `${project.title} — Orbit Flow Space 60 FPS Preview`,
    description:
      project.description ||
      "Ultra-smooth 60 FPS hardware-accelerated video scroll world created with Orbit Flow Space.",
    robots: { index: false, follow: false },
    openGraph: {
      title: `${project.title} — Orbit Flow Space Preview`,
      description: project.description || "Continuous spatial scroll experience",
      images: [
        {
          url: posterImage,
          width: 1920,
          height: 1080,
          alt: project.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${project.title} — Orbit Flow Space Preview`,
      description: project.description || "Continuous spatial scroll experience",
      images: [posterImage],
    },
  };
}

/**
 * React Server Component (RSC) for /preview/[id]
 */
export default async function PreviewPage({ params }: PageProps) {
  const { id } = await params;
  const project = await getProjectData(id);

  if (!project) {
    notFound();
  }

  return <PreviewClient project={project} />;
}
