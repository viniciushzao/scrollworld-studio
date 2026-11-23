/**
 * ScrollWorld Studio Image Guardrails & Pre-flight Validator
 * Ensures images uploaded for First-and-Last-Frame video generation meet
 * strict generator prerequisites without being aggressively restrictive.
 */

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface ImageGuardrailResult {
  valid: boolean;
  code?:
    | "VALID"
    | "INVALID_FORMAT"
    | "FILE_TOO_LARGE"
    | "RESOLUTION_TOO_LOW"
    | "RESOLUTION_TOO_HIGH"
    | "ASPECT_RATIO_MISMATCH"
    | "IMAGE_CORRUPTED"
    | "BLANK_OR_LOW_CONTRAST"
    | "SUSPICIOUS_PAYLOAD";
  message: string;
  dimensions?: ImageDimensions;
  aspectRatio?: number;
  needsCrop?: boolean;
  suggestedAspectRatio?: "16:9" | "9:16";
}

export const GUARDRAIL_LIMITS = {
  MIN_IMAGE_COUNT: 2,
  MAX_IMAGE_COUNT: 6,
  MAX_FILE_SIZE_BYTES: 15 * 1024 * 1024, // 15 MB
  SUPPORTED_MIME_TYPES: ["image/png", "image/jpeg", "image/webp"],
  SUPPORTED_EXTENSIONS: [".png", ".jpg", ".jpeg", ".webp"],
  MIN_WIDTH: 720,
  MIN_HEIGHT: 720,
  MAX_DIMENSION: 4096,
};

/**
 * Validates file magic bytes (file signature) to prevent extension spoofing / polyglots
 */
export function validateImageMagicBytes(buffer: Buffer | Uint8Array): {
  valid: boolean;
  mimeType?: string;
} {
  if (!buffer || buffer.length < 12) {
    return { valid: false };
  }

  // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { valid: true, mimeType: "image/png" };
  }

  // JPEG magic bytes: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { valid: true, mimeType: "image/jpeg" };
  }

  // WebP magic bytes: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { valid: true, mimeType: "image/webp" };
  }

  return { valid: false };
}

/**
 * Re-encodes image buffer via Sharp to erase all EXIF, GPS coordinates, and camera PII
 */
export async function reencodeAndStripExif(buffer: Buffer): Promise<Buffer> {
  try {
    const sharpModule = await import("sharp");
    const sharpFn = sharpModule.default ?? sharpModule;
    const res = await sharpFn(buffer).rotate().toBuffer();
    return Buffer.from(res);
  } catch (err: unknown) {
    const reason = err instanceof Error ? err.message : "Unknown Sharp error";
    throw new Error(`Failed to re-encode and strip image metadata: ${reason}`);
  }
}

const EVENT_HANDLER_REGEX =
  /\bon(?:abort|blur|change|click|dblclick|drag|drop|error|focus|focusin|focusout|input|keydown|keypress|keyup|load|mousedown|mouseenter|mouseleave|mousemove|mouseout|mouseover|mouseup|paste|reset|resize|scroll|select|submit|toggle|unload|wheel|animationstart|animationend|transitionend|pointerdown|pointerup|touchstart|touchend)\s*=/i;

export function scanForMaliciousPolyglots(buffer: Buffer | Uint8Array): boolean {
  // Scan full buffer (up to 10 MB) to eliminate blindspots
  const scanLimit = Math.min(buffer.length, 10 * 1024 * 1024);
  const text = Buffer.from(buffer.subarray(0, scanLimit)).toString("latin1").toLowerCase();

  if (
    text.includes("<script") ||
    text.includes("<html") ||
    text.includes("<!doctype html") ||
    text.includes("<iframe") ||
    text.includes("<svg") ||
    text.includes("<?php") ||
    text.includes("javascript:") ||
    text.includes("vbscript:") ||
    EVENT_HANDLER_REGEX.test(text)
  ) {
    return true; // Suspicious script injection detected
  }

  // Allow benign Adobe XMP XML packets while blocking generic uncontextualized XML declarations
  const hasXmlDecl = text.includes("<?xml");
  const hasAdobeXmp = text.includes("<?xpacket") || text.includes("<x:xmpmeta");
  if (hasXmlDecl && !hasAdobeXmp) {
    return true;
  }

  return false;
}

/**
 * Evaluates image dimensions and aspect ratio compatibility
 */
export function validateImageGeometry(
  width: number,
  height: number,
  targetAspectRatio: "16:9" | "9:16" = "16:9"
): ImageGuardrailResult {
  if (width < GUARDRAIL_LIMITS.MIN_WIDTH || height < GUARDRAIL_LIMITS.MIN_HEIGHT) {
    return {
      valid: false,
      code: "RESOLUTION_TOO_LOW",
      message: `Resolução mínima permitida é 720p (${GUARDRAIL_LIMITS.MIN_WIDTH}×${GUARDRAIL_LIMITS.MIN_HEIGHT}px). Imagem enviada: ${width}×${height}px.`,
      dimensions: { width, height },
    };
  }

  if (width > GUARDRAIL_LIMITS.MAX_DIMENSION || height > GUARDRAIL_LIMITS.MAX_DIMENSION) {
    return {
      valid: false,
      code: "RESOLUTION_TOO_HIGH",
      message: `Dimensões ultrapassam o limite de 4K (${GUARDRAIL_LIMITS.MAX_DIMENSION}px). Imagem enviada: ${width}×${height}px.`,
      dimensions: { width, height },
    };
  }

  const ratio = width / height;
  const isLandscape = ratio >= 1.0;
  const targetIsLandscape = targetAspectRatio === "16:9";

  // Check orientation mismatch
  if (isLandscape !== targetIsLandscape) {
    return {
      valid: true, // We allow with crop suggestion rather than hard blocking
      code: "ASPECT_RATIO_MISMATCH",
      needsCrop: true,
      suggestedAspectRatio: isLandscape ? "16:9" : "9:16",
      message: `Orientação da imagem (${isLandscape ? "Horizontal" : "Vertical"}) difere do projeto (${targetAspectRatio}). O enquadramento automático será aplicado.`,
      dimensions: { width, height },
      aspectRatio: ratio,
    };
  }

  return {
    valid: true,
    code: "VALID",
    message: "Dimensões e proporções perfeitamente compatíveis com o gerador.",
    dimensions: { width, height },
    aspectRatio: ratio,
    needsCrop: false,
  };
}

/**
 * Quick server-side image header parser for dimensions (PNG, JPEG, WebP) without native canvas
 */
export function extractDimensionsFromBuffer(buffer: Buffer): ImageDimensions | null {
  try {
    // 1. PNG: Chunk IHDR at byte 16 (width at 16-19, height at 20-23, big endian)
    if (buffer.length >= 24 && buffer[0] === 0x89 && buffer[1] === 0x50) {
      const width = buffer.readUInt32BE(16);
      const height = buffer.readUInt32BE(20);
      return { width, height };
    }

    // 2. JPEG: Search for SOF marker while skipping 0xFF padding bytes and standalone markers (0xD0..0xD9)
    if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
      let offset = 2;
      while (offset < buffer.length - 1) {
        if (buffer[offset] !== 0xff) {
          offset++;
          continue;
        }
        while (offset < buffer.length - 1 && buffer[offset + 1] === 0xff) {
          offset++;
        }
        if (offset >= buffer.length - 1) break;

        const marker = buffer[offset + 1];
        if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
          if (marker === 0xd9) break;
          offset += 2;
          continue;
        }

        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2 || marker === 0xc3) {
          if (offset + 8 >= buffer.length) break;
          const height = buffer.readUInt16BE(offset + 5);
          const width = buffer.readUInt16BE(offset + 7);
          return { width, height };
        }

        if (offset + 3 >= buffer.length) break;
        const length = buffer.readUInt16BE(offset + 2);
        if (length < 2) break;
        offset += 2 + length;
      }
    }

    // 3. WebP: VP8 / VP8L / VP8X
    if (buffer.length >= 30 && buffer.toString("ascii", 0, 4) === "RIFF") {
      const format = buffer.toString("ascii", 12, 16);
      if (format === "VP8 ") {
        const width = buffer.readUInt16LE(26) & 0x3fff;
        const height = buffer.readUInt16LE(28) & 0x3fff;
        return { width, height };
      }
      if (format === "VP8L") {
        const b1 = buffer[21];
        const b2 = buffer[22];
        const b3 = buffer[23];
        const b4 = buffer[24];
        const width = 1 + (((b2 & 0x3f) << 8) | b1);
        const height = 1 + (((b4 & 0xf) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6));
        return { width, height };
      }
      if (format === "VP8X") {
        const width = 1 + buffer.readUIntLE(24, 3);
        const height = 1 + buffer.readUIntLE(27, 3);
        return { width, height };
      }
    }
  } catch {}
  return null;
}
