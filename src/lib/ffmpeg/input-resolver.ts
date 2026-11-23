/**
 * Shared FFmpeg Media Input Resolver with Path Traversal & SSRF Protection
 */

import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import * as crypto from "crypto";
import { safeFetch, isSafePublicUrl } from "../security/sanitize";
import { r2Client, sanitizeStorageKey, toBuffer } from "../storage/r2";

function isAllowedLocalMediaPath(resolvedPath: string, tempDir: string, userId?: string): boolean {
  let normalizedTarget: string;
  try {
    // Resolve canonical symlink to prevent symlink traversal
    normalizedTarget = fs.existsSync(resolvedPath)
      ? fs.realpathSync(resolvedPath)
      : path.resolve(resolvedPath);
  } catch {
    normalizedTarget = path.resolve(resolvedPath);
  }

  const appTempDir = path.resolve(os.tmpdir(), "scrollworld");
  const allowedRoots = [
    path.resolve(tempDir),
    appTempDir,
    path.resolve(process.cwd(), "public", "uploads"),
    path.resolve(process.cwd(), "public", "generated"),
    path.resolve(process.cwd(), "public", "demos"),
    path.resolve(process.cwd(), ".scrollworld-storage"),
  ];

  let isUnderRoot = false;
  for (const root of allowedRoots) {
    if (normalizedTarget === root || normalizedTarget.startsWith(root + path.sep)) {
      isUnderRoot = true;
      break;
    }
  }

  if (!isUnderRoot) {
    return false;
  }

  // Tenant scoping: block cross-tenant access to user directories
  const uploadsDir = path.resolve(process.cwd(), "public", "uploads");
  const storageDir = path.resolve(process.cwd(), ".scrollworld-storage");
  if (
    userId &&
    (normalizedTarget.startsWith(uploadsDir + path.sep) ||
      normalizedTarget.startsWith(storageDir + path.sep))
  ) {
    const relPath = normalizedTarget.startsWith(uploadsDir + path.sep)
      ? path.relative(uploadsDir, normalizedTarget)
      : path.relative(storageDir, normalizedTarget);
    const firstSegment = relPath.split(path.sep)[0];
    if (firstSegment.startsWith("user_") && firstSegment !== `user_${userId}`) {
      return false;
    }
  }

  return true;
}

export function assertSafeOutputPath(targetPath: string, tempDir: string): string {
  const normalized = path.resolve(targetPath);
  const appTempDir = path.resolve(os.tmpdir(), "scrollworld");
  const allowedRoots = [
    path.resolve(tempDir),
    appTempDir,
    path.resolve(process.cwd(), "public", "uploads"),
    path.resolve(process.cwd(), "public", "generated"),
    path.resolve(process.cwd(), ".scrollworld-storage"),
  ];

  const isAllowed = allowedRoots.some(
    (root) => normalized === root || normalized.startsWith(root + path.sep)
  );

  if (!isAllowed) {
    throw new Error(`Forbidden output path: "${targetPath}" is outside allowed media directories.`);
  }

  return normalized;
}

export async function resolveMediaInputToFile(
  input: string | Buffer | Uint8Array,
  tempDir: string,
  prefix = "video",
  mockPayload = "mock_video_bytes",
  userId?: string,
  options?: { disallowMockFallback?: boolean }
): Promise<{ filePath: string; isTemp: boolean }> {
  const timestamp = Date.now();
  const randomSuffix = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const disallowMock = options?.disallowMockFallback === true || process.env.NODE_ENV === "production";

  if (typeof input === "string") {
    if (input.startsWith("/api/upload?key=") || input.startsWith("projects/") || input.startsWith("user_")) {
      const rawKey = input.startsWith("/api/upload?key=")
        ? decodeURIComponent((input.match(/[?&]key=([^&]+)/)?.[1] || "").trim())
        : input;
      if (rawKey) {
        const cleanKey = sanitizeStorageKey(rawKey);
        if (userId && cleanKey.startsWith("user_") && !cleanKey.startsWith(`user_${userId}/`)) {
          throw new Error(`Access Denied: storage key "${cleanKey}" does not belong to user "${userId}"`);
        }
        try {
          const rangeRes = await r2Client.getObjectStream(cleanKey);
          const buf = await toBuffer(rangeRes.stream);
          if (buf.length > 0) {
            const ext = path.extname(cleanKey) || ".mp4";
            const tempPath = path.join(tempDir, `${prefix}_r2_${timestamp}_${randomSuffix}${ext}`);
            await fs.promises.writeFile(tempPath, buf);
            return { filePath: tempPath, isTemp: true };
          }
        } catch (r2Err: unknown) {
          if (disallowMock) {
            const msg = r2Err instanceof Error ? r2Err.message : String(r2Err);
            throw new Error(`[FFmpeg InputResolver] Failed to fetch R2 asset "${cleanKey}": ${msg}`);
          }
        }
      }
    }

    if (!input.startsWith("http://") && !input.startsWith("https://") && !input.startsWith("data:")) {
      const cleanRelative = input.replace(/^\/+/, "");
      const candidatePaths = [
        path.resolve(input),
        path.resolve(process.cwd(), "public", cleanRelative),
        path.resolve(process.cwd(), ".scrollworld-storage", cleanRelative),
      ];

      for (const candidate of candidatePaths) {
        if (isAllowedLocalMediaPath(candidate, tempDir, userId) && fs.existsSync(candidate)) {
          const stat = fs.statSync(candidate);
          if (stat.isFile()) {
            return { filePath: candidate, isTemp: false };
          }
        }
      }
    }

    if (input.startsWith("http://") || input.startsWith("https://")) {
      const dnsCheck = await isSafePublicUrl(input);
      if (!dnsCheck.safe) {
        throw new Error(`SSRF Blocked: ${dnsCheck.reason || "URL is not a safe public URL"}`);
      }

      const tempPath = path.join(tempDir, `${prefix}_remote_${timestamp}_${randomSuffix}.mp4`);
      let fetchFailureReason = "HTTP response not OK";
      try {
        const response = await safeFetch(input, { timeoutMs: 30000 });
        if (response.ok) {
          const contentLength = Number(response.headers.get("content-length"));
          if (contentLength && contentLength > 100 * 1024 * 1024) {
            throw new Error(`Remote media exceeds 100MB limit (${contentLength} bytes)`);
          }
          const arrayBuf = await response.arrayBuffer();
          if (arrayBuf.byteLength > 100 * 1024 * 1024) {
            throw new Error(`Remote media exceeds 100MB limit (${arrayBuf.byteLength} bytes)`);
          }
          const buffer = Buffer.from(arrayBuf);
          const isMp4 = buffer.length >= 12 && buffer.toString("ascii", 4, 8) === "ftyp";
          const isWebm = buffer.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
          const isPng = buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
          const isJpg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
          const isWebp = buffer.length >= 12 && buffer.toString("ascii", 8, 12) === "WEBP";

          if (!isMp4 && !isWebm && !isPng && !isJpg && !isWebp) {
            throw new Error("Downloaded remote file does not contain valid media magic bytes");
          }

          await fs.promises.writeFile(tempPath, buffer);
          return { filePath: tempPath, isTemp: true };
        }
        fetchFailureReason = `HTTP ${response.status} ${response.statusText}`;
      } catch (fetchErr: any) {
        fetchFailureReason = fetchErr?.message || String(fetchErr);
        console.warn(`[FFmpeg InputResolver] Remote video download failed for ${input}:`, fetchErr);
      }

      if (disallowMock) {
        throw new Error(
          `[FFmpeg InputResolver] Failed to download remote video input from "${input}": ${fetchFailureReason}`
        );
      }

      await fs.promises.writeFile(tempPath, Buffer.from(mockPayload));
      return { filePath: tempPath, isTemp: true };
    }

    if (input.startsWith("data:") || input.length > 500) {
      const base64Data = input.includes(",") ? input.split(",")[1] : input;
      const tempPath = path.join(tempDir, `${prefix}_b64_${timestamp}_${randomSuffix}.mp4`);
      await fs.promises.writeFile(tempPath, Buffer.from(base64Data, "base64"));
      return { filePath: tempPath, isTemp: true };
    }

    if (!disallowMock && (input.endsWith(".mp4") || input.includes("video"))) {
      const tempPath = path.join(tempDir, `${prefix}_mock_${timestamp}_${randomSuffix}.mp4`);
      await fs.promises.writeFile(tempPath, Buffer.from(mockPayload));
      return { filePath: tempPath, isTemp: true };
    }

    throw new Error(`[FFmpeg InputResolver] Real media input could not be resolved: "${input}"`);
  }

  const tempPath = path.join(tempDir, `${prefix}_buf_${timestamp}_${randomSuffix}.mp4`);
  await fs.promises.writeFile(tempPath, Buffer.from(input));
  return { filePath: tempPath, isTemp: true };
}
