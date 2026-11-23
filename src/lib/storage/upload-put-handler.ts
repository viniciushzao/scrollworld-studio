/**
 * Direct Binary PUT Upload Handler for R2 Storage
 * Validates tenant isolation, magic bytes, dimensions, and strips EXIF metadata.
 */

import { NextRequest, NextResponse } from "next/server";
import * as path from "path";
import { r2Client, sanitizeStorageKey } from "@/lib/storage/r2";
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
  extractTokenFromRequest,
  getAuthenticatedUser,
  hasPermission,
  verifyAuthToken,
} from "@/lib/security/auth";
import {
  checkRateLimit,
  getClientIdentifier,
  createRateLimitHeaders,
} from "@/lib/security/rate-limit";

const MAX_PUT_BODY_BYTES = 100 * 1024 * 1024; // 100 MB

const ALLOWED_EXTS: Record<string, string[]> = {
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/webp": [".webp"],
  "video/mp4": [".mp4"],
  "video/webm": [".webm"],
};

const ALLOWED_MP4_BRANDS = new Set([
  "isom", "iso2", "iso3", "iso4", "iso5", "iso6",
  "mp41", "mp42", "avc1", "hev1", "hvc1", "av01",
  "vp09", "mp4v", "m4v ", "m4a ", "m4b ", "m4p ",
  "qt  ", "dash", "msnv", "f4v ", "3gp4", "3gp5",
  "3gp6", "3g2a", "mp71", "mmp4", "ndxc",
]);

function isValidMp4FtypBox(buffer: Buffer): boolean {
  if (buffer.length < 16) return false;
  const boxSize = buffer.readUInt32BE(0);
  if (boxSize < 16 || boxSize > buffer.length || boxSize > 4096 || boxSize % 4 !== 0) {
    return false;
  }
  if (buffer.toString("ascii", 4, 8) !== "ftyp") {
    return false;
  }
  const majorBrand = buffer.subarray(8, 12).toString("ascii").toLowerCase();
  return ALLOWED_MP4_BRANDS.has(majorBrand);
}

async function readBodyWithByteLimit(
  request: NextRequest,
  maxBytes: number
): Promise<{ buffer: Buffer } | { tooLarge: true }> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return { tooLarge: true };
    }
  }

  if (!request.body) {
    const ab = await request.arrayBuffer();
    if (ab.byteLength > maxBytes) return { tooLarge: true };
    return { buffer: Buffer.from(ab) };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return { tooLarge: true };
      }
      chunks.push(value);
    }
    return { buffer: Buffer.concat(chunks, totalBytes) };
  } finally {
    reader.releaseLock();
  }
}

export async function handleDirectUploadPut(
  request: NextRequest
): Promise<NextResponse> {
  try {
    const clientIp = getClientIdentifier(request);
    const rateCheck = await checkRateLimit(clientIp, {
      maxRequests: 30,
      windowSeconds: 60,
      prefix: "rl:upload:put",
    });
    if (!rateCheck.success) {
      return NextResponse.json(
        { success: false, error: "Rate limit exceeded" },
        { status: 429, headers: createRateLimitHeaders(rateCheck) }
      );
    }

    const fromHeaders = getAuthenticatedUser(request.headers);
    const token = extractTokenFromRequest(request.headers, request.cookies);
    const authUser: AuthUser | null =
      fromHeaders && fromHeaders.role !== "GUEST"
        ? fromHeaders
        : token
        ? await verifyAuthToken(token)
        : fromHeaders;
    if (!authUser || authUser.role === "GUEST") {
      return NextResponse.json(
        { success: false, error: "Unauthorized", code: "AUTH_REQUIRED" },
        { status: 401 }
      );
    }

    if (authUser.status === "BLOQUEADO" || authUser.status === "PENDENTE") {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden",
          code: authUser.status === "BLOQUEADO" ? "ACCOUNT_BLOCKED" : "EMAIL_NOT_VERIFIED",
          message: "Verified active account required to upload assets.",
        },
        { status: 403 }
      );
    }

    if (!hasPermission(authUser.role, "project:create") && !hasPermission(authUser.role, "project:update_own")) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden",
          code: "INSUFFICIENT_PERMISSIONS",
          message: "Your role does not have permission to upload assets.",
        },
        { status: 403 }
      );
    }

    const rawKey = request.nextUrl.searchParams.get("key");
    if (!rawKey) {
      return NextResponse.json(
        { success: false, error: "Missing key parameter" },
        { status: 400 }
      );
    }

    let cleanKey: string;
    try {
      cleanKey = sanitizeStorageKey(rawKey);
    } catch {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid key parameter: path traversal prohibited",
        },
        { status: 400 }
      );
    }

    if (
      authUser.role !== "ADMIN" &&
      !cleanKey.startsWith(`user_${authUser.id}/`)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden",
          code: "TENANT_ISOLATION_VIOLATION",
          message: `Storage key must be scoped under user_${authUser.id}/`,
        },
        { status: 403 }
      );
    }

    const bodyResult = await readBodyWithByteLimit(request, MAX_PUT_BODY_BYTES);
    if ("tooLarge" in bodyResult) {
      return NextResponse.json(
        { success: false, error: "Payload too large (max 100MB)" },
        { status: 413 }
      );
    }
    const buffer = bodyResult.buffer;

    const magicCheck = validateImageMagicBytes(buffer);
    const isMp4 = isValidMp4FtypBox(buffer);
    const isWebm =
      buffer.length >= 4 &&
      buffer[0] === 0x1a &&
      buffer[1] === 0x45 &&
      buffer[2] === 0xdf &&
      buffer[3] === 0xa3;

    if (!magicCheck.valid && !isMp4 && !isWebm) {
      return NextResponse.json(
        {
          success: false,
          error: "Unsupported media format",
          message:
            "Only verified PNG, JPEG, WebP, MP4, or WebM media buffers are permitted.",
        },
        { status: 415 }
      );
    }

    if (scanForMaliciousPolyglots(buffer)) {
      return NextResponse.json(
        { success: false, error: "Malicious polyglot payload detected" },
        { status: 400 }
      );
    }

    let uploadBuffer: Buffer = buffer;
    if (magicCheck.valid) {
      const preDims = extractDimensionsFromBuffer(buffer);
      if (!preDims || !preDims.width || !preDims.height) {
        return NextResponse.json(
          {
            success: false,
            error: "Formato de dimensões inválido",
            message:
              "Não foi possível extrair com segurança as dimensões da imagem.",
          },
          { status: 400, headers: { "X-Content-Type-Options": "nosniff" } }
        );
      }
      if (preDims.width > GUARDRAIL_LIMITS.MAX_DIMENSION || preDims.height > GUARDRAIL_LIMITS.MAX_DIMENSION) {
        return NextResponse.json(
          {
            success: false,
            error: "Dimensões de imagem inválidas",
            code: "INVALID_IMAGE_DIMENSIONS",
            details: "RESOLUTION_TOO_HIGH",
            message: `Dimensões da imagem (${preDims.width}x${preDims.height}) excedem o teto permitido de ${GUARDRAIL_LIMITS.MAX_DIMENSION}px.`,
          },
          { status: 400, headers: { "X-Content-Type-Options": "nosniff" } }
        );
      }

      try {
        uploadBuffer = await reencodeAndStripExif(buffer);
      } catch {
        return NextResponse.json(
          {
            success: false,
            error: "Imagem inválida ou corrompida",
            code: "IMAGE_PROCESSING_FAILED",
          },
          { status: 400, headers: { "X-Content-Type-Options": "nosniff" } }
        );
      }

      const dims = extractDimensionsFromBuffer(uploadBuffer);
      if (!dims || !dims.width || !dims.height) {
        return NextResponse.json(
          {
            success: false,
            error: "Formato de dimensões inválido",
            message:
              "Não foi possível extrair com segurança as dimensões da imagem.",
          },
          { status: 400, headers: { "X-Content-Type-Options": "nosniff" } }
        );
      }

      const targetAspectRatio =
        request.nextUrl.searchParams.get("aspectRatio") === "9:16" ? "9:16" : "16:9";
      const geometryResult = validateImageGeometry(dims.width, dims.height, targetAspectRatio);
      if (!geometryResult.valid) {
        return NextResponse.json(
          {
            success: false,
            error: "Dimensões de imagem inválidas",
            code: "INVALID_IMAGE_DIMENSIONS",
            details: geometryResult.code,
            message: geometryResult.message,
          },
          { status: 400, headers: { "X-Content-Type-Options": "nosniff" } }
        );
      }
    }

    const contentType = magicCheck.valid
      ? magicCheck.mimeType!
      : isMp4
      ? "video/mp4"
      : "video/webm";

    const ext = path.extname(cleanKey).toLowerCase();
    const validExtensions = ALLOWED_EXTS[contentType] || [];
    if (!validExtensions.includes(ext)) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid file extension",
          message: `Storage key extension "${ext}" does not match inspected media type "${contentType}".`,
        },
        { status: 400 }
      );
    }

    const uploadResult = await r2Client.uploadAsset({
      key: cleanKey,
      buffer: uploadBuffer,
      contentType,
    });

    return NextResponse.json({
      success: true,
      url: uploadResult.publicCdnUrl || uploadResult.url,
      key: uploadResult.key,
    });
  } catch (err: unknown) {
    const safeError =
      process.env.NODE_ENV === "production"
        ? "Upload failed"
        : err instanceof Error && err.message
        ? err.message
        : "Upload failed";
    return NextResponse.json(
      { success: false, error: safeError },
      { status: 500 }
    );
  }
}
