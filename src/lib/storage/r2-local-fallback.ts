/**
 * Local Filesystem Fallback Operations for Cloudflare R2 Storage Client
 */

import * as fs from "fs";
import * as path from "path";
import { StorageUploadOptions, StorageUploadResult } from "../types/pipeline";
import {
  inferContentType,
  resolveSafeLocalPath,
  toBuffer,
} from "./r2-utils";

function buildLocalAssetUrl(cleanKey: string): string {
  return `/api/upload?key=${encodeURIComponent(cleanKey)}`;
}

function getCanonicalRoot(dirPath: string): string {
  const resolved = path.resolve(dirPath);
  return fs.existsSync(resolved) ? fs.realpathSync(resolved) : resolved;
}

function isWithinCanonicalRoots(candidateRealPath: string, canonicalRoots: string[]): boolean {
  return canonicalRoots.some(
    (root) => candidateRealPath === root || candidateRealPath.startsWith(root + path.sep)
  );
}

function assertWriteContainment(baseDir: string, targetPath: string): void {
  const resolvedBase = path.resolve(baseDir);
  if (!fs.existsSync(resolvedBase)) {
    fs.mkdirSync(resolvedBase, { recursive: true });
  }
  const canonicalBase = fs.realpathSync(resolvedBase);
  const rel = path.relative(resolvedBase, targetPath);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Access Denied: path escapes storage root ("${targetPath}")`);
  }

  let current = resolvedBase;
  for (const segment of rel.split(path.sep)) {
    current = path.join(current, segment);
    try {
      const lstat = fs.lstatSync(current);
      if (lstat.isSymbolicLink()) {
        const real = fs.realpathSync(current);
        if (!isWithinCanonicalRoots(real, [canonicalBase])) {
          throw new Error(`Access Denied: symlink escapes storage boundary`);
        }
        if (current === targetPath) {
          throw new Error(`Access Denied: cannot write to symbolic link`);
        }
      }
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === "ENOENT") break;
      throw err;
    }
  }
}

function assertParentAndRealpathAfterMkdir(baseDir: string, targetPath: string): void {
  const canonicalBase = fs.realpathSync(path.resolve(baseDir));
  const canonicalParent = fs.realpathSync(path.dirname(targetPath));
  if (!isWithinCanonicalRoots(canonicalParent, [canonicalBase])) {
    throw new Error(`Access Denied: parent directory symlink escapes storage boundary`);
  }
}

function getAllowedMediaRoots(localDevUploadDir: string): {
  localCanonical: string;
  publicMediaRoots: Array<{ raw: string; canonical: string }>;
  allCanonical: string[];
} {
  const localCanonical = getCanonicalRoot(localDevUploadDir);
  const publicBase = path.resolve(process.cwd(), "public");
  const mediaDirs = ["uploads", "generated", "demos"].map((dir) => {
    const raw = path.join(publicBase, dir);
    return { raw, canonical: getCanonicalRoot(raw) };
  });
  return {
    localCanonical,
    publicMediaRoots: mediaDirs,
    allCanonical: [localCanonical, ...mediaDirs.map((m) => m.canonical)],
  };
}

function resolveExistingConfinedMediaPath(
  localDevUploadDir: string,
  cleanKey: string
): string | null {
  const { publicMediaRoots, allCanonical } = getAllowedMediaRoots(localDevUploadDir);
  const localPath = resolveSafeLocalPath(localDevUploadDir, cleanKey);
  let candidate: string | null = null;

  if (fs.existsSync(localPath)) {
    candidate = localPath;
  } else {
    const altPath = resolveSafeLocalPath(path.join(process.cwd(), "public"), cleanKey);
    const isAllowedPublicMedia = publicMediaRoots.some((dir) =>
      altPath.startsWith(dir.raw + path.sep)
    );
    if (isAllowedPublicMedia && fs.existsSync(altPath)) {
      candidate = altPath;
    }
  }

  if (!candidate) return null;
  const canonicalPath = fs.realpathSync(candidate);
  if (!isWithinCanonicalRoots(canonicalPath, allCanonical)) {
    throw new Error(`Access Denied: symlink escapes allowed storage root ("${cleanKey}")`);
  }
  return canonicalPath;
}

export async function saveLocalFallbackUpload(
  localDevUploadDir: string,
  cleanKey: string,
  contentType: string,
  options: StorageUploadOptions
): Promise<StorageUploadResult> {
  const targetPath = resolveSafeLocalPath(localDevUploadDir, cleanKey);
  assertWriteContainment(localDevUploadDir, targetPath);

  const parentDir = path.dirname(targetPath);
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }
  assertParentAndRealpathAfterMkdir(localDevUploadDir, targetPath);

  const localUrl = buildLocalAssetUrl(cleanKey);

  if (
    options.stream &&
    !Buffer.isBuffer(options.stream) &&
    !(options.stream instanceof Uint8Array)
  ) {
    const { pipeline } = await import("stream/promises");
    const writeStream = fs.createWriteStream(targetPath);
    await pipeline(options.stream as NodeJS.ReadableStream, writeStream);
    const stat = await fs.promises.stat(targetPath);
    return {
      key: cleanKey,
      url: localUrl,
      publicCdnUrl: localUrl,
      sizeBytes: stat.size,
      etag: `mock_etag_${Date.now()}`,
      contentType,
    };
  }

  const rawBuffer = await toBuffer(options.buffer ?? options.stream);
  fs.writeFileSync(targetPath, rawBuffer);
  return {
    key: cleanKey,
    url: localUrl,
    publicCdnUrl: localUrl,
    sizeBytes: rawBuffer.length,
    etag: `mock_etag_${Date.now()}`,
    contentType,
  };
}

export function saveLocalFallbackBuffer(
  localDevUploadDir: string,
  cleanKey: string,
  rawBuffer: Buffer,
  contentType: string
): StorageUploadResult {
  const targetPath = resolveSafeLocalPath(localDevUploadDir, cleanKey);
  assertWriteContainment(localDevUploadDir, targetPath);

  const parentDir = path.dirname(targetPath);
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }
  assertParentAndRealpathAfterMkdir(localDevUploadDir, targetPath);

  fs.writeFileSync(targetPath, rawBuffer);
  const localUrl = buildLocalAssetUrl(cleanKey);
  return {
    key: cleanKey,
    url: localUrl,
    publicCdnUrl: localUrl,
    sizeBytes: rawBuffer.length,
    contentType,
  };
}

export function checkLocalFallbackExists(
  localDevUploadDir: string,
  cleanKey: string
): boolean {
  return resolveExistingConfinedMediaPath(localDevUploadDir, cleanKey) !== null;
}

export function deleteLocalFallbackPrefix(
  localDevUploadDir: string,
  cleanPrefix: string
): number {
  const localPath = resolveSafeLocalPath(localDevUploadDir, cleanPrefix);
  if (!fs.existsSync(localPath)) return 0;
  try {
    const canonicalBase = getCanonicalRoot(localDevUploadDir);
    const canonicalTarget = fs.realpathSync(localPath);
    if (
      canonicalTarget === canonicalBase ||
      !canonicalTarget.startsWith(canonicalBase + path.sep)
    ) {
      throw new Error(`Access Denied: symlink escapes storage boundary ("${cleanPrefix}")`);
    }
    const stat = fs.lstatSync(localPath);
    if (stat.isSymbolicLink()) {
      fs.unlinkSync(localPath);
      return 1;
    }
    if (stat.isDirectory()) {
      fs.rmSync(canonicalTarget, { recursive: true, force: true });
      return 1;
    }
    fs.unlinkSync(canonicalTarget);
    return 1;
  } catch (err: unknown) {
    if (err instanceof Error && err.message.startsWith("Access Denied")) {
      throw err;
    }
    return 0;
  }
}

export function deleteLocalFallbackAsset(
  localDevUploadDir: string,
  cleanKey: string
): boolean {
  const canonicalPath = resolveExistingConfinedMediaPath(localDevUploadDir, cleanKey);
  if (!canonicalPath) return false;
  fs.unlinkSync(canonicalPath);
  return true;
}

export function getLocalFallbackMetadata(
  localDevUploadDir: string,
  cleanKey: string
): { size: number; contentType: string; etag?: string; lastModified?: Date } | null {
  const canonicalPath = resolveExistingConfinedMediaPath(localDevUploadDir, cleanKey);
  if (!canonicalPath) return null;
  const stats = fs.statSync(canonicalPath);
  return {
    size: stats.size,
    contentType: inferContentType(cleanKey),
    etag: `local_${stats.mtimeMs}`,
    lastModified: stats.mtime,
  };
}
