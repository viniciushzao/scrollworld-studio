import { NextRequest, NextResponse } from "next/server";
import { ProjectRepository } from "@/lib/db/repository";
import { getAuthenticatedUser, authenticateUserFromRequest, verifyProjectOwnership } from "@/lib/security/auth";
import { checkRateLimit, getClientIdentifier, createRateLimitHeaders, RateLimitPresets } from "@/lib/security/rate-limit";
import { r2Client, sanitizeStorageKey } from "@/lib/storage/r2";
import { safeFetch } from "@/lib/security/sanitize";
import {
  isProjectOwnedVideoUrl,
  isProjectReadyForPlayback,
  mapDBToStudio,
  normalizeMediaUrl,
  RawDBProject,
} from "@/lib/api/studio-storage";
import {
  decodeUrlStrict,
  normalizeR2KeyPath,
  getConfiguredR2CdnBases,
  stripR2BucketPrefix,
  isUserOwnedProjectId,
} from "@/lib/storage/r2-utils";
import { buildZipArchive, ZipEntryInput } from "@/lib/export/zip-builder";
import fs from "node:fs";
import path from "node:path";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export const dynamic = "force-dynamic";

const MAX_EXPORT_ASSET_BYTES = 64 * 1024 * 1024;

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "") || "world";
}

function isAllowedProjectStorageKey(
  cleanKey: string,
  projectId: string,
  ownerUserId?: string | null,
  assetType: "video" | "image" = "image"
): boolean {
  if (isUserOwnedProjectId(projectId)) {
    if (cleanKey.startsWith(`projects/${projectId}/`)) {
      return true;
    }
    return assetType === "image" && Boolean(ownerUserId && cleanKey.startsWith(`user_${ownerUserId}/`));
  }
  if (
    cleanKey.startsWith(`projects/${projectId}/`) ||
    cleanKey.startsWith("demos/") ||
    cleanKey.startsWith("generated/") ||
    cleanKey.startsWith("public/")
  ) {
    return true;
  }
  return assetType === "image" && Boolean(ownerUserId && cleanKey.startsWith(`user_${ownerUserId}/`));
}

function extractStorageKeyCandidate(trimmed: string): { isStorageRef: boolean; key: string } {
  const isAbs = /^https?:\/\//i.test(trimmed);
  if (trimmed.includes("/api/upload")) {
    try {
      const parsed = new URL(trimmed, "http://localhost");
      if (parsed.pathname === "/api/upload") {
        const keys = parsed.searchParams.getAll("key");
        if (keys.length !== 1) return { isStorageRef: true, key: "" };
        const decoded = decodeUrlStrict(keys[0]);
        return { isStorageRef: true, key: decoded ? normalizeR2KeyPath(decoded) : "" };
      }
    } catch {
      return { isStorageRef: true, key: "" };
    }
  }
  if (isAbs) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:") return { isStorageRef: false, key: "" };
      const host = parsed.hostname.toLowerCase();
      const cdnBases = getConfiguredR2CdnBases();
      const matchedBase = cdnBases.find((b) => b.origin === parsed.origin.toLowerCase());
      const isR2Host = host.endsWith(".r2.cloudflarestorage.com") || host.endsWith(".r2.dev");
      if (matchedBase || isR2Host) {
        const decodedPath = decodeUrlStrict(parsed.pathname);
        if (!decodedPath) return { isStorageRef: true, key: "" };
        let rel = decodedPath;
        if (matchedBase?.basePath && rel.startsWith(matchedBase.basePath + "/")) {
          rel = rel.slice(matchedBase.basePath.length);
        }
        return { isStorageRef: true, key: stripR2BucketPrefix(normalizeR2KeyPath(rel)) };
      }
    } catch {
      return { isStorageRef: false, key: "" };
    }
    return { isStorageRef: false, key: "" };
  }
  const cleanRel = trimmed.replace(/^(?:\.\/|\/)+/, "").split("?")[0].split("#")[0];
  if (
    cleanRel.startsWith("projects/") ||
    cleanRel.startsWith("user_") ||
    cleanRel.startsWith("demos/") ||
    cleanRel.startsWith("generated/") ||
    cleanRel.startsWith("uploads/") ||
    cleanRel.startsWith("public/")
  ) {
    const strippedUploads = cleanRel.startsWith("uploads/") ? cleanRel.slice("uploads/".length) : cleanRel;
    const decoded = decodeUrlStrict(strippedUploads);
    return { isStorageRef: true, key: decoded ? normalizeR2KeyPath(decoded) : "" };
  }
  return { isStorageRef: false, key: "" };
}

async function fetchBufferFromStorageOrUrl(
  rawUrlOrKey: string,
  projectId: string,
  ownerUserId?: string | null,
  assetType: "video" | "image" = "image"
): Promise<Buffer | null> {
  if (!rawUrlOrKey || typeof rawUrlOrKey !== "string") return null;
  const trimmed = rawUrlOrKey.trim();
  if (trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return null;
  const isUserProject = isUserOwnedProjectId(projectId);

  // 1. Storage key resolution & strict tenant boundary enforcement
  const candidate = extractStorageKeyCandidate(trimmed);
  if (candidate.isStorageRef) {
    try {
      const cleanKey = sanitizeStorageKey(candidate.key);
      if (!isAllowedProjectStorageKey(cleanKey, projectId, ownerUserId, assetType)) {
        return null;
      }
      const streamResult = await r2Client.getObjectStream(cleanKey);
      if (Buffer.isBuffer(streamResult.stream)) {
        return streamResult.stream.length <= MAX_EXPORT_ASSET_BYTES ? streamResult.stream : null;
      }
      const streamAny = streamResult.stream as AsyncIterable<Buffer | Uint8Array> & { destroy?: () => void };
      if (typeof streamAny?.[Symbol.asyncIterator] === "function") {
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        for await (const chunk of streamAny) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          totalBytes += buf.length;
          if (totalBytes > MAX_EXPORT_ASSET_BYTES) {
            try { streamAny.destroy?.(); } catch {}
            return null;
          }
          chunks.push(buf);
        }
        if (chunks.length > 0) return Buffer.concat(chunks);
      }
    } catch {}
    if (isUserProject) {
      return null;
    }
  }

  // 2. Local public/ fallback (strictly disabled for tenant projects and public/uploads)
  if (!isUserProject) {
    try {
      const publicRoot = path.resolve(process.cwd(), "public");
      const uploadsRoot = path.resolve(publicRoot, "uploads");
      const cleanLocal = trimmed.split("?")[0].split("#")[0].replace(/^(?:\.\/|\/)+/, "");
      const publicPath = path.resolve(publicRoot, cleanLocal);
      if (
        publicPath.startsWith(publicRoot + path.sep) &&
        !publicPath.startsWith(uploadsRoot + path.sep) &&
        fs.existsSync(publicPath)
      ) {
        const realTarget = fs.realpathSync(publicPath);
        const realRoot = fs.realpathSync(publicRoot);
        const realUploads = fs.existsSync(uploadsRoot) ? fs.realpathSync(uploadsRoot) : uploadsRoot;
        if (!realTarget.startsWith(realRoot + path.sep) || realTarget.startsWith(realUploads + path.sep)) {
          return null;
        }
        const stats = fs.statSync(realTarget);
        if (stats.isFile() && stats.size <= MAX_EXPORT_ASSET_BYTES) {
          return fs.readFileSync(realTarget);
        }
      }
    } catch {}
  }

  // 3. HTTP Fetch Fallback via safeFetch (SSRF & redirect protected, non-tenant demos only)
  if (!isUserProject && /^https?:\/\//i.test(trimmed)) {
    try {
      const res = await safeFetch(trimmed, { timeoutMs: 30_000, cache: "no-store" });
      if (res.ok) {
        const contentLen = Number(res.headers.get("content-length") || 0);
        if (contentLen > MAX_EXPORT_ASSET_BYTES) return null;
        const arrayBuf = await res.arrayBuffer();
        if (arrayBuf.byteLength > MAX_EXPORT_ASSET_BYTES) return null;
        return Buffer.from(arrayBuf);
      }
    } catch {}
  }

  return null;
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const clientIp = getClientIdentifier(request);
    const rateCheck = await checkRateLimit(clientIp, RateLimitPresets.PUBLIC_API);
    if (!rateCheck.success) {
      return NextResponse.json(
        { success: false, error: "Too many requests", message: "Rate limit exceeded" },
        { status: 429, headers: createRateLimitHeaders(rateCheck) }
      );
    }

    const { id } = await context.params;
    const authUser =
      (await authenticateUserFromRequest(request.headers, request.cookies)) ||
      getAuthenticatedUser(request.headers);

    const project = await ProjectRepository.findByIdOrSlug(id);
    if (!project) {
      return NextResponse.json(
        { success: false, error: "Not Found", message: `Project ${id} not found.` },
        { status: 404 }
      );
    }

    const isPublic = Boolean(
      project.isPublic === true ||
      project.slug === "samsung-s26-ultra" ||
      id === "samsung-s26-ultra"
    );

    if (!isPublic) {
      if (!authUser || authUser.role === "GUEST") {
        return NextResponse.json(
          {
            success: false,
            error: "Unauthorized",
            code: "AUTH_REQUIRED",
            message: "Authentication required to export this project.",
          },
          { status: 401 }
        );
      }

      if (authUser.status === "BLOQUEADO" || authUser.status === "PENDENTE") {
        return NextResponse.json(
          {
            success: false,
            error: "Forbidden",
            code: authUser.status === "BLOQUEADO" ? "ACCOUNT_BLOCKED" : "EMAIL_NOT_VERIFIED",
            message: "Verified active account required to export projects.",
          },
          { status: 403 }
        );
      }

      const hasAccess = verifyProjectOwnership(project.userId, authUser.id, authUser.role, "READ");
      if (!hasAccess) {
        return NextResponse.json(
          {
            success: false,
            error: "Forbidden",
            code: "IDOR_VIOLATION",
            message: "You do not have permission to export this project.",
          },
          { status: 403 }
        );
      }
    }

    const isUserProject = isUserOwnedProjectId(project.id);
    const mappedStudio = mapDBToStudio(project as unknown as RawDBProject);
    if (isUserProject && (String(project.status).toUpperCase() !== "READY" || !isProjectReadyForPlayback(mappedStudio))) {
      return NextResponse.json(
        {
          success: false,
          error: "PROJECT_NOT_READY",
          message: "Este mundo ainda não foi gerado. Gere o vídeo antes de exportar o pacote .ZIP.",
        },
        { status: 409 }
      );
    }

    const entries: ZipEntryInput[] = [];
    const safeSlug = sanitizeSlug(project.slug || project.title || project.id);
    const mediaFiles: Array<{ filename: string; relativePath: string; type: string }> = [];

    // 1. Gather scenes and media assets
    const effectiveCreationMode = mappedStudio.creationMode;
    const scenes = project.scenes || [];
    let exportedCustomCount = 0;
    let exportedDiveCount = 0;
    let exportedConnectorCount = 0;

    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      const mappedScene = mappedStudio.scenes[i];
      const desktopUrl = normalizeMediaUrl(mappedScene?.videoDesktopUrl || scene.videoDesktopUrl || "");
      const connectorUrl = normalizeMediaUrl(mappedScene?.connectorVideoUrl || scene.connectorVideoUrl || "");
      let desktopBuf: Buffer | null = null;
      let exportedDesktopOk = false;
      let exportedConnectorOk = false;

      // Desktop Video
      if (desktopUrl && (!isUserProject || isProjectOwnedVideoUrl(desktopUrl, project.id))) {
        const buf = await fetchBufferFromStorageOrUrl(desktopUrl, project.id, project.userId, "video");
        if (buf && buf.length > 0) {
          desktopBuf = buf;
          const filename = `scene_${i}_desktop.mp4`;
          const entryPath = `01-media/${filename}`;
          entries.push({ path: entryPath, data: buf, storeOnly: true });
          mediaFiles.push({ filename, relativePath: entryPath, type: "video/mp4" });
          exportedDesktopOk = true;
        }
      }

      // Connector Video (transition to next scene)
      if (
        connectorUrl &&
        connectorUrl !== desktopUrl &&
        (!isUserProject || isProjectOwnedVideoUrl(connectorUrl, project.id))
      ) {
        const buf = await fetchBufferFromStorageOrUrl(connectorUrl, project.id, project.userId, "video");
        if (buf && buf.length > 0) {
          const filename = `scene_${i}_connector.mp4`;
          const entryPath = `01-media/${filename}`;
          entries.push({ path: entryPath, data: buf, storeOnly: true });
          mediaFiles.push({ filename, relativePath: entryPath, type: "video/mp4" });
          exportedConnectorOk = true;
        }
      } else if (
        effectiveCreationMode !== "custom-images" &&
        i < scenes.length - 1 &&
        connectorUrl &&
        connectorUrl === desktopUrl &&
        desktopBuf
      ) {
        const filename = `scene_${i}_connector.mp4`;
        const entryPath = `01-media/${filename}`;
        entries.push({ path: entryPath, data: desktopBuf, storeOnly: true });
        mediaFiles.push({ filename, relativePath: entryPath, type: "video/mp4" });
        exportedConnectorOk = true;
      }

      if (effectiveCreationMode === "custom-images") {
        if (i < scenes.length - 1 && (exportedDesktopOk || exportedConnectorOk)) {
          exportedCustomCount++;
        }
      } else {
        if (exportedDesktopOk) exportedDiveCount++;
        if (i < scenes.length - 1 && exportedConnectorOk) exportedConnectorCount++;
      }

      // Still Image / Poster
      const posterUrl = normalizeMediaUrl(mappedScene?.stillPosterUrl || scene.stillPosterUrl || "");
      if (posterUrl) {
        const buf = await fetchBufferFromStorageOrUrl(posterUrl, project.id, project.userId, "image");
        if (buf && buf.length > 0) {
          const ext = posterUrl.includes(".webp") ? "webp" : "jpg";
          const filename = `scene_${i}_poster.${ext}`;
          const entryPath = `01-media/${filename}`;
          entries.push({ path: entryPath, data: buf, storeOnly: true });
          mediaFiles.push({ filename, relativePath: entryPath, type: `image/${ext}` });
        }
      }
    }

    const requiredConnectors = Math.max(0, scenes.length - 1);
    const isMissingRequiredVideos =
      scenes.length === 0 ||
      (effectiveCreationMode === "custom-images"
        ? exportedCustomCount < Math.max(1, requiredConnectors)
        : exportedDiveCount < scenes.length || (scenes.length > 1 && exportedConnectorCount < requiredConnectors));
    if (isUserProject && isMissingRequiredVideos) {
      return NextResponse.json(
        {
          success: false,
          error: "PROJECT_VIDEOS_MISSING",
          message: "Os vídeos deste mundo ainda não foram gerados. Gere o mundo antes de exportar o pacote .ZIP.",
        },
        { status: 409 }
      );
    }

    // 2. Engine Scripts (from local project)
    const engineFiles = [
      { local: "public/embed/scroll-world.js", zip: "02-engine/scroll-world.js" },
      { local: "src/lib/engine/frame-interpolator.ts", zip: "02-engine/frame-interpolator.ts" },
      { local: "src/lib/engine/landing-preload.ts", zip: "02-engine/landing-preload.ts" },
      { local: "src/lib/engine/scrub-seek-controller.ts", zip: "02-engine/scrub-seek-controller.ts" },
      { local: "src/lib/engine/use-scroll-scrub-video.ts", zip: "02-engine/use-scroll-scrub-video.ts" },
    ];

    for (const ef of engineFiles) {
      const fullPath = path.resolve(process.cwd(), ef.local);
      if (fs.existsSync(fullPath)) {
        entries.push({
          path: ef.zip,
          data: fs.readFileSync(fullPath),
          storeOnly: false,
        });
      }
    }

    // 3. Generate Standalone HTML Example
    const firstMedia = mediaFiles.find((m) => m.type === "video/mp4")?.relativePath || "01-media/scene_0_desktop.mp4";
    const safeTitle = escapeHtml(project.title);
    const safeAspect = escapeHtml(project.settings?.aspectRatio || "16:9");
    const standaloneHtml = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle} — OrbitFlow 60 FPS Experience</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      background: #08080a;
      color: #ffffff;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      overflow-x: hidden;
    }
    .scroll-container {
      height: ${Math.max(300, (scenes.length || 2) * 150)}vh;
      position: relative;
    }
    .sticky-viewport {
      position: sticky;
      top: 0;
      width: 100vw;
      height: 100vh;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #000;
    }
    video {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .overlay {
      position: absolute;
      bottom: 40px;
      left: 40px;
      z-index: 10;
      pointer-events: none;
      background: rgba(0,0,0,0.6);
      backdrop-filter: blur(12px);
      padding: 16px 24px;
      border-radius: 16px;
      border: 1px solid rgba(255,255,255,0.1);
    }
    .overlay h1 { font-size: 1.5rem; font-weight: 700; margin-bottom: 4px; }
    .overlay p { font-size: 0.875rem; color: #86868b; }
    .fps-badge {
      position: absolute;
      top: 24px;
      right: 24px;
      background: rgba(48,209,88,0.2);
      border: 1px solid #30d158;
      color: #30d158;
      font-family: monospace;
      font-size: 0.75rem;
      padding: 4px 10px;
      border-radius: 999px;
      font-weight: 600;
    }
  </style>
</head>
<body>
  <div class="scroll-container">
    <div class="sticky-viewport">
      <div class="fps-badge">60 FPS ENGINE</div>
      <video id="scrubVideo" playsinline muted preload="auto">
        <source src="../../${firstMedia}" type="video/mp4">
      </video>
      <div class="overlay">
        <h1>${safeTitle}</h1>
        <p>Role para controlar a câmera interativa a 60 quadros por segundo.</p>
      </div>
    </div>
  </div>

  <script>
    (function() {
      const video = document.getElementById("scrubVideo");
      const container = document.querySelector(".scroll-container");
      let targetProgress = 0;
      let currentProgress = 0;

      // RAM Blob preloading to eliminate seek freezes
      fetch("../../${firstMedia}")
        .then(res => res.blob())
        .then(blob => {
          video.src = URL.createObjectURL(blob);
          video.load();
        })
        .catch(() => {});

      function onScroll() {
        const maxScroll = container.scrollHeight - window.innerHeight;
        if (maxScroll <= 0) return;
        targetProgress = Math.max(0, Math.min(1, window.scrollY / maxScroll));
      }

      window.addEventListener("scroll", onScroll, { passive: true });

      function renderLoop() {
        currentProgress += (targetProgress - currentProgress) * 0.15;
        if (video.duration) {
          video.currentTime = currentProgress * video.duration;
        }
        requestAnimationFrame(renderLoop);
      }
      requestAnimationFrame(renderLoop);
    })();
  </script>
</body>
</html>`;

    entries.push({
      path: "03-examples/html-standalone/index.html",
      data: Buffer.from(standaloneHtml, "utf8"),
      storeOnly: false,
    });

    // 4. Web Component Example
    const webComponentHtml = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle} — Web Component Example</title>
  <script src="../../02-engine/scroll-world.js"></script>
</head>
<body style="margin: 0; background: #000;">
  <scroll-world
    video-desktop="../../${firstMedia}"
    aspect-ratio="${safeAspect}"
    height="300vh"
    title="${safeTitle}">
  </scroll-world>
</body>
</html>`;

    entries.push({
      path: "03-examples/web-component/index.html",
      data: Buffer.from(webComponentHtml, "utf8"),
      storeOnly: false,
    });

    // 5. React Component Example
    const reactComponent = `import React, { useRef, useEffect } from "react";

export function OrbitFlowShowcase() {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    let animId: number;
    let target = 0;
    let current = 0;

    const handleScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      target = max > 0 ? Math.max(0, Math.min(1, window.scrollY / max)) : 0;
    };

    window.addEventListener("scroll", handleScroll, { passive: true });

    const tick = () => {
      current += (target - current) * 0.18;
      if (videoRef.current && videoRef.current.duration) {
        videoRef.current.currentTime = current * videoRef.current.duration;
      }
      animId = requestAnimationFrame(tick);
    };
    animId = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("scroll", handleScroll);
      cancelAnimationFrame(animId);
    };
  }, []);

  return (
    <div style={{ height: "300vh", position: "relative", background: "#08080a" }}>
      <div style={{ position: "sticky", top: 0, width: "100vw", height: "100vh", overflow: "hidden" }}>
        <video
          ref={videoRef}
          src="/media/${mediaFiles[0]?.filename || "scene_0_desktop.mp4"}"
          playsInline
          muted
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </div>
    </div>
  );
}`;

    entries.push({
      path: "03-examples/react-nextjs/OrbitFlowShowcase.tsx",
      data: Buffer.from(reactComponent, "utf8"),
      storeOnly: false,
    });

    // 6. Project Manifest JSON
    const manifestJson = JSON.stringify(
      {
        projectId: project.id,
        title: project.title,
        slug: project.slug,
        aspectRatio: project.settings?.aspectRatio || "16:9",
        cameraMotion: project.cameraMotion || "forward-dive",
        scenesCount: scenes.length,
        exportedAt: new Date().toISOString(),
        mediaFiles,
      },
      null,
      2
    );
    entries.push({
      path: "project-manifest.json",
      data: Buffer.from(manifestJson, "utf8"),
      storeOnly: false,
    });

    // 7. README.md & AI_AGENT_GUIDE.md
    const readmeMd = `# OrbitFlow Starter Kit — ${project.title}

Este pacote contém todos os arquivos de vídeo, scripts do motor e exemplos funcionais para implementar a experiência de vídeo controlada por rolagem (scroll-scrubbing) a **60 FPS**.

## Estrutura do Pacote

\`\`\`text
orbitflow-${safeSlug}-starter-kit/
├── README.md
├── AI_AGENT_GUIDE.md
├── project-manifest.json
├── 01-media/
${mediaFiles.map((m) => `│   └── ${m.filename}`).join("\n")}
├── 02-engine/
│   ├── scroll-world.js                (Web Component <scroll-world> standalone)
│   ├── frame-interpolator.ts          (smoothDamp criticamente amortecido)
│   ├── landing-preload.ts             (Cache Blob em RAM + warmUpVideoDecoder)
│   ├── scrub-seek-controller.ts       (Máquina de estados Safari/iOS WebKit)
│   └── use-scroll-scrub-video.ts      (Hook React 19 / Next.js 15 completo)
└── 03-examples/
    ├── html-standalone/
    │   └── index.html                 (HTML único com suporte a rolagem fluida)
    ├── web-component/
    │   └── index.html                 (Tag <scroll-world> standalone)
    └── react-nextjs/
        └── OrbitFlowShowcase.tsx
\`\`\`

## Como Testar Localmente

\`\`\`bash
# Usando npx
npx serve .

# Ou Python
python -m http.server 8080
\`\`\`

Acesse \`http://localhost:8080/03-examples/html-standalone/\` no navegador.
`;

    const aiAgentGuideMd = `# AI AGENT INTEGRATION GUIDE (${project.title})

> Leia este arquivo antes de alterar o código do usuário.

## Instruções de Integração

1. Copie \`01-media/*\` para o diretório público de assets do seu projeto (ex: \`public/media/\`).
2. Copie \`02-engine/*\` para a pasta de utilitários do seu app.
3. Utilize \`fetch(url).then(r => r.blob()).then(b => URL.createObjectURL(b))\` para evitar engasgos causados por range-requests HTTP 206 durante a rolagem contínua.
4. Mantenha os vídeos sem B-frames (\`has_b_frames=0\`) para renderização instantânea a 60 FPS.
`;

    entries.push({
      path: "README.md",
      data: Buffer.from(readmeMd, "utf8"),
      storeOnly: false,
    });
    entries.push({
      path: "AI_AGENT_GUIDE.md",
      data: Buffer.from(aiAgentGuideMd, "utf8"),
      storeOnly: false,
    });

    // 8. Build PKZIP Archive
    const zipBuffer = buildZipArchive(entries);
    const downloadFilename = `orbitflow-${safeSlug}-starter-kit.zip`;

    return new NextResponse(zipBuffer as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${downloadFilename}"`,
        "Content-Length": String(zipBuffer.length),
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
      },
    });
  } catch (error: unknown) {
    console.error("[project-export] Unhandled error creating zip:", error);
    const safeMsg =
      process.env.NODE_ENV === "production"
        ? "Internal Server Error"
        : error instanceof Error
        ? error.message
        : "Internal Server Error";
    return NextResponse.json(
      {
        success: false,
        error: "Export Failed",
        message: safeMsg,
      },
      { status: 500 }
    );
  }
}
