/**
 * Monid Video URL Extraction and Validation Utilities
 */

export function isValidVideoUrl(str: string): boolean {
  if (typeof str !== "string") return false;
  const s = str.trim();
  if (!s.startsWith("http://") && !s.startsWith("https://") && !s.startsWith("/")) return false;
  const lower = s.toLowerCase();
  return (
    lower.includes(".mp4") ||
    lower.includes(".mov") ||
    lower.includes(".webm") ||
    lower.includes(".m3u8") ||
    lower.includes("seedance") ||
    lower.includes("dreamina") ||
    lower.includes("volces.com") ||
    lower.includes("tos-") ||
    lower.includes("video") ||
    lower.includes("monid") ||
    lower.includes("generated/videos")
  );
}

export function extractMonidVideoUrl(data: any): string | null {
  if (!data) return null;

  const directCandidates = [
    data.output?.content?.video_url,
    data.output?.video_url,
    data.output?.content?.[0]?.video_url,
    data.output?.content?.[0]?.url,
    data.output?.content?.[0]?.image_url?.url,
    data.result?.content?.video_url,
    data.result?.content?.[0]?.video_url,
    data.result?.video_url,
    data.result?.url,
    data.content?.video_url,
    data.content?.[0]?.video_url,
    data.video_url,
    data.videoUrl,
    data.output_url,
    data.outputUrl,
    data.rawOutputUrl,
    data.url,
    data.download_url,
    data.downloadUrl,
    data.media_url,
    data.mediaUrl,
    data.file_url,
    data.fileUrl,
  ];

  for (const candidate of directCandidates) {
    if (typeof candidate === "string" && isValidVideoUrl(candidate)) {
      return candidate.trim();
    }
  }

  const visited = new Set<any>();

  function deepFind(node: any, depth = 0): string | null {
    if (!node || typeof node !== "object" || depth > 12 || visited.has(node)) {
      return null;
    }
    visited.add(node);

    if (Array.isArray(node)) {
      for (const item of node) {
        if (typeof item === "string" && isValidVideoUrl(item)) {
          return item.trim();
        }
        const found = deepFind(item, depth + 1);
        if (found) return found;
      }
      return null;
    }

    const priorityKeys = [
      "video_url",
      "videoUrl",
      "output_url",
      "outputUrl",
      "download_url",
      "downloadUrl",
      "rawOutputUrl",
      "media_url",
      "mediaUrl",
      "file_url",
      "fileUrl",
      "url",
      "src",
      "video",
    ];

    for (const key of priorityKeys) {
      if (typeof node[key] === "string" && isValidVideoUrl(node[key])) {
        return node[key].trim();
      }
    }

    for (const [, val] of Object.entries(node)) {
      if (typeof val === "string" && isValidVideoUrl(val)) {
        return val.trim();
      }
    }

    for (const [, val] of Object.entries(node)) {
      if (typeof val === "object" && val !== null) {
        const found = deepFind(val, depth + 1);
        if (found) return found;
      }
    }

    return null;
  }

  return deepFind(data);
}
