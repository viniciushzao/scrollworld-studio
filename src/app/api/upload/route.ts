import { handleDirectUploadPut } from "@/lib/storage/upload-put-handler";
import { r2Client, sanitizeStorageKey } from "@/lib/storage/r2";
import { ProjectRepository } from "@/lib/db/repository";
import { NextRequest, NextResponse } from "next/server";
import * as path from "path";
import * as crypto from "crypto";
import {
  validateImageMagicBytes,
  scanForMaliciousPolyglots,
  extractDimensionsFromBuffer,
  validateImageGeometry,
  reencodeAndStripExif,
  GUARDRAIL_LIMITS,
} from "@/lib/security/image-guardrails";
import {
  AuthUser,
  authenticateUserFromRequest,
  extractTokenFromRequest,
  getAuthenticatedUser,
  hasPermission,
  verifyAuthToken,
} from "@/lib/security/auth";
import { checkRateLimit, getClientIdentifier, createRateLimitHeaders } from "@/lib/security/rate-limit";

async function resolveUploadAuthUser(request: NextRequest): Promise<AuthUser | null> {
  const verified = await authenticateUserFromRequest(request.headers, request.cookies);
  if (verified) return verified;
  const token = extractTokenFromRequest(request.headers, request.cookies);
  if (token) {
    const rawVerified = await verifyAuthToken(token);
    if (rawVerified?.status === "BLOQUEADO") {
      return rawVerified;
    }
  }
  const fromHeaders = getAuthenticatedUser(request.headers);
  return fromHeaders?.role === "GUEST" ? fromHeaders : null;
}

function sanitizeInternalErrorMessage(err: unknown, fallback: string): string {
  if (process.env.NODE_ENV === "production") {
    return fallback;
  }
  return err instanceof Error && err.message ? err.message : fallback;
}

function jsonError(
  error: string,
  status: number,
  extra?: Record<string, unknown>,
  headers?: HeadersInit
): NextResponse {
  return NextResponse.json(
    { success: false, error, ...extra },
    { status, ...(headers ? { headers } : {}) }
  );
}

const PRIVATE_NO_STORE_HEADERS: Record<string, string> = {
  "Cache-Control": "private, no-store, max-age=0",
  Vary: "Cookie, Authorization",
};

const PUBLIC_ACL_CACHE_CONTROL = "public, max-age=60, s-maxage=300, must-revalidate";

export async function GET(request: NextRequest) {
  try {
    const rawKey = request.nextUrl.searchParams.get("key");
    if (!rawKey) return jsonError("Missing key parameter", 400);

    let cleanKey: string;
    try {
      cleanKey = sanitizeStorageKey(rawKey);
    } catch {
      return jsonError("Invalid key parameter", 400);
    }

    const authUser = await resolveUploadAuthUser(request);

    if (!authUser || authUser.role === "GUEST") {
      const clientId = getClientIdentifier(request);
      const anonLimit = await checkRateLimit(clientId, {
        maxRequests: 120,
        windowSeconds: 60,
        prefix: "rl:upload-get-anon",
      });
      if (!anonLimit.success) {
        return jsonError(
          "Too many requests",
          429,
          { code: "RATE_LIMITED" },
          { ...PRIVATE_NO_STORE_HEADERS, ...createRateLimitHeaders(anonLimit) }
        );
      }
    }

    // Public showcase & static asset prefixes
    const isAlwaysPublicMedia =
      cleanKey.startsWith("demos/") ||
      cleanKey.startsWith("generated/") ||
      cleanKey.startsWith("public/");
    let isPublicAsset = isAlwaysPublicMedia;

    if (!isAlwaysPublicMedia) {
      if (cleanKey.startsWith("projects/")) {
        const projectId = cleanKey.split("/")[1] || "";
        const projectMeta = projectId
          ? await ProjectRepository.findMediaAccessMeta(projectId)
          : null;
        const isPublicProject =
          projectId === "samsung-s26-ultra" ||
          projectMeta?.slug === "samsung-s26-ultra" ||
          projectMeta?.isPublic === true;

        if (isPublicProject) {
          isPublicAsset = true;
        } else {
          if (!authUser || authUser.role === "GUEST") {
            return jsonError("Unauthorized", 401, { code: "AUTH_REQUIRED" }, PRIVATE_NO_STORE_HEADERS);
          }
          if (authUser.status === "BLOQUEADO" || authUser.status === "PENDENTE") {
            return jsonError(
              "Forbidden",
              403,
              { code: authUser.status === "BLOQUEADO" ? "ACCOUNT_BLOCKED" : "EMAIL_NOT_VERIFIED" },
              PRIVATE_NO_STORE_HEADERS
            );
          }
          const isOwnerOrAdmin =
            authUser.role === "ADMIN" ||
            (Boolean(projectMeta?.userId) && projectMeta!.userId === authUser.id);
          if (!isOwnerOrAdmin) {
            return jsonError(
              "Forbidden",
              403,
              { code: "TENANT_ISOLATION_VIOLATION", message: "Access denied for private project asset." },
              PRIVATE_NO_STORE_HEADERS
            );
          }
        }
      } else {
        const isHashedUserUpload =
          /^(?:user_[a-zA-Z0-9_-]+\/)?(?:[a-zA-Z0-9_-]+\/)?upload_\d+_[a-f0-9]{6,}\.(jpg|jpeg|png|webp)$/i.test(cleanKey);
        const isPublicPoster =
          isHashedUserUpload &&
          (await ProjectRepository.isAssetReferencedByPublicProject(cleanKey));

        if (isPublicPoster) {
          isPublicAsset = true;
        } else {
          if (!authUser || authUser.role === "GUEST") {
            return jsonError("Unauthorized", 401, { code: "AUTH_REQUIRED" }, PRIVATE_NO_STORE_HEADERS);
          }

          if (authUser.status === "BLOQUEADO" || authUser.status === "PENDENTE") {
            return jsonError(
              "Forbidden",
              403,
              { code: authUser.status === "BLOQUEADO" ? "ACCOUNT_BLOCKED" : "EMAIL_NOT_VERIFIED" },
              PRIVATE_NO_STORE_HEADERS
            );
          }

          const isTenantAllowed =
            authUser.role === "ADMIN" ||
            cleanKey.startsWith(`user_${authUser.id}/`);
          if (!isTenantAllowed) {
            return jsonError(
              "Forbidden",
              403,
              {
                code: "TENANT_ISOLATION_VIOLATION",
                message: `Access denied for key outside user_${authUser.id}/`,
              },
              PRIVATE_NO_STORE_HEADERS
            );
          }
        }
      }
    }

    const mediaResponse = await r2Client.serveMediaRangeResponse(
      cleanKey,
      request.headers.get("range")
    );
    if (!isPublicAsset) {
      const privateHeaders = new Headers(mediaResponse.headers);
      privateHeaders.set("Cache-Control", "private, no-store, max-age=0");
      privateHeaders.set("Vary", "Cookie, Authorization");
      return new Response(mediaResponse.body, {
        status: mediaResponse.status,
        statusText: mediaResponse.statusText,
        headers: privateHeaders,
      });
    }
    if (!isAlwaysPublicMedia) {
      const revocableHeaders = new Headers(mediaResponse.headers);
      revocableHeaders.set("Cache-Control", PUBLIC_ACL_CACHE_CONTROL);
      return new Response(mediaResponse.body, {
        status: mediaResponse.status,
        statusText: mediaResponse.statusText,
        headers: revocableHeaders,
      });
    }
    return mediaResponse;
  } catch (err: unknown) {
    console.error("[API GET /api/upload] Error:", err);
    return jsonError("Falha ao carregar mídia", 500, {
      message: sanitizeInternalErrorMessage(err, "Ocorreu um erro interno ao servir o arquivo."),
    });
  }
}

export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIdentifier(request);
    const rateCheck = await checkRateLimit(clientIp, { maxRequests: 30, windowSeconds: 60, prefix: "rl:upload" });
    if (!rateCheck.success) {
      return jsonError(
        "Rate limit exceeded",
        429,
        { message: `Muitos uploads. Aguarde ${rateCheck.retryAfterSeconds || 60} segundos.` },
        createRateLimitHeaders(rateCheck)
      );
    }

    const authUser = await resolveUploadAuthUser(request);
    if (!authUser || authUser.role === "GUEST") {
      return jsonError("Unauthorized", 401, {
        code: "AUTH_REQUIRED",
        message: "Authentication is required to upload assets. Unauthenticated visitors cannot upload files.",
      });
    }

    if (authUser.status === "BLOQUEADO" || authUser.status === "PENDENTE") {
      return jsonError("Forbidden", 403, {
        code: authUser.status === "BLOQUEADO" ? "ACCOUNT_BLOCKED" : "EMAIL_NOT_VERIFIED",
        message: "Verified active account required to upload assets.",
      });
    }

    if (!hasPermission(authUser.role, "project:create") && !hasPermission(authUser.role, "project:update_own")) {
      return jsonError("Forbidden", 403, {
        code: "INSUFFICIENT_PERMISSIONS",
        message: "Your role does not have permission to upload assets.",
      });
    }

    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > GUARDRAIL_LIMITS.MAX_FILE_SIZE_BYTES * 6 + 2 * 1024 * 1024) {
      return jsonError("Payload too large", 413, { code: "PAYLOAD_TOO_LARGE" });
    }

    const formData = await request.formData();
    const rawFiles = formData.getAll("files");
    const rawSingle = formData.get("file");
    const targetAspectRatio = formData.get("aspectRatio") === "9:16" ? "9:16" : "16:9";

    const rawFolder = formData.get("folder");
    let safeFolder = "";
    if (rawFolder && typeof rawFolder === "string") {
      const sanitized = rawFolder.replace(/^[\\\/]+/, "").replace(/\\/g, "/");
      const normalized = path.posix.normalize(sanitized);
      if (normalized.startsWith("../") || normalized === ".." || normalized.includes("/../")) {
        return jsonError("Invalid folder parameter", 400, { message: "Path traversal attempt detected in folder." });
      }
      safeFolder = normalized.replace(/[^a-zA-Z0-9_\-\/]/g, "");
    }

    const uploadsBaseDir = path.resolve(process.cwd(), "public", "uploads");
    const userScope = authUser.role === "ADMIN" ? "" : `user_${authUser.id}`;
    const scopedFolder = [userScope, safeFolder].filter(Boolean).join("/");
    const resolvedTarget = path.resolve(uploadsBaseDir, scopedFolder);
    if (resolvedTarget !== uploadsBaseDir && !resolvedTarget.startsWith(uploadsBaseDir + path.sep)) {
      return jsonError("Invalid target folder", 400, { message: "Target directory is invalid." });
    }

    if ((rawSingle !== null && !(rawSingle instanceof File)) || rawFiles.some((entry) => !(entry instanceof File))) {
      return jsonError("Arquivo inválido", 400, { message: "Cada item enviado deve ser um arquivo válido." });
    }

    const filesToProcess: File[] = [];
    if (rawSingle instanceof File) filesToProcess.push(rawSingle);
    for (const entry of rawFiles) {
      if (entry instanceof File) filesToProcess.push(entry);
    }

    if (filesToProcess.length === 0) {
      return jsonError("Nenhum arquivo enviado", 400, {
        message: "Por favor, selecione ao menos uma imagem nos formatos PNG, JPG ou WebP.",
      });
    }
    if (filesToProcess.length > GUARDRAIL_LIMITS.MAX_IMAGE_COUNT) {
      return jsonError("Limite de arquivos excedido", 400, {
        code: "TOO_MANY_FILES",
        message: `Máximo de ${GUARDRAIL_LIMITS.MAX_IMAGE_COUNT} arquivos por envio.`,
      });
    }

    const results = [];
    const nosniffHeader = { "X-Content-Type-Options": "nosniff" };

    for (const file of filesToProcess) {
      if (file.size > GUARDRAIL_LIMITS.MAX_FILE_SIZE_BYTES) {
        return jsonError("Arquivo muito grande", 413, {
          message: `O arquivo "${file.name}" ultrapassa o limite máximo de 15 MB.`,
        });
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const magicCheck = validateImageMagicBytes(buffer);
      if (!magicCheck.valid || !magicCheck.mimeType) {
        return jsonError("Formato inválido", 415, {
          message: `O arquivo "${file.name}" não é uma imagem PNG, JPEG ou WebP válida.`,
        });
      }

      if (scanForMaliciousPolyglots(buffer)) {
        return jsonError("Carga não permitida", 400, {
          message: "O arquivo contém scripts ou metadados não autorizados.",
        });
      }

      const preDims = extractDimensionsFromBuffer(buffer);
      if (!preDims || !preDims.width || !preDims.height) {
        return jsonError("Formato de dimensões inválido", 400, {
          code: "UNPARSEABLE_IMAGE_DIMENSIONS",
          message: "Não foi possível extrair com segurança as dimensões da imagem.",
        }, nosniffHeader);
      }
      if (preDims.width > GUARDRAIL_LIMITS.MAX_DIMENSION || preDims.height > GUARDRAIL_LIMITS.MAX_DIMENSION) {
        return jsonError("Dimensões de imagem inválidas", 400, {
          code: "INVALID_IMAGE_DIMENSIONS",
          details: "RESOLUTION_TOO_HIGH",
          message: `Dimensões ultrapassam o limite de 4K (${GUARDRAIL_LIMITS.MAX_DIMENSION}px).`,
        }, nosniffHeader);
      }

      let cleanBuffer: Buffer;
      try {
        cleanBuffer = await reencodeAndStripExif(buffer);
      } catch {
        return jsonError("Imagem inválida ou corrompida", 400, {
          code: "IMAGE_PROCESSING_FAILED",
          message: "Não foi possível processar e higienizar a imagem enviada.",
        }, nosniffHeader);
      }

      const dims = extractDimensionsFromBuffer(cleanBuffer);
      if (!dims || !dims.width || !dims.height) {
        return jsonError("Formato de dimensões inválido", 400, {
          code: "UNPARSEABLE_IMAGE_DIMENSIONS",
          message: "Não foi possível extrair com segurança as dimensões da imagem.",
        }, nosniffHeader);
      }

      const { width, height } = dims;
      const geometryResult = validateImageGeometry(width, height, targetAspectRatio);
      if (!geometryResult.valid) {
        return jsonError("Dimensões de imagem inválidas", 400, {
          code: "INVALID_IMAGE_DIMENSIONS",
          details: geometryResult.code,
          message: geometryResult.message,
        }, nosniffHeader);
      }

      const ext =
        magicCheck.mimeType === "image/png" ? ".png" : magicCheck.mimeType === "image/webp" ? ".webp" : ".jpg";
      const uniqueName = `upload_${Date.now()}_${crypto.randomUUID().slice(0, 8)}${ext}`;
      const storageKey = [userScope, safeFolder, uniqueName].filter(Boolean).join("/");

      const uploaded = await r2Client.uploadAsset({
        key: storageKey,
        buffer: cleanBuffer,
        contentType: magicCheck.mimeType,
        isPublic: false,
        cacheControl: "private, no-store, max-age=0",
      });

      const assetUrl = `/api/upload?key=${encodeURIComponent(uploaded.key || storageKey)}`;
      results.push({
        name: file.name,
        url: assetUrl,
        width,
        height,
        mimeType: magicCheck.mimeType,
        sizeBytes: file.size,
        needsCrop: geometryResult.needsCrop,
        geometryStatus: geometryResult.code,
        message: geometryResult.message,
      });
    }

    return NextResponse.json(
      { success: true, data: results.length === 1 ? results[0] : results, count: results.length },
      { headers: nosniffHeader }
    );
  } catch (err: unknown) {
    console.error("[API POST /api/upload] Error:", err);
    return jsonError("Falha no upload", 500, {
      message: sanitizeInternalErrorMessage(err, "Ocorreu um erro interno ao processar a imagem."),
    });
  }
}

export const PUT = handleDirectUploadPut;
