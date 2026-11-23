/**
 * Nano Banana 2 Lite & Imagen Batch Stills Synthesizer
 * High-resolution 2K stills generation for ScrollWorld Studio
 */

import * as fs from "fs";
import * as path from "path";
import { ArtStylePreset } from "../types/studio";

export const DEFAULT_IMAGE_MODEL = process.env.IMAGE_MODEL || "imagen-3.0-generate-002";

// Valid binary 1x1 dark navy PNG (#1e1e38) for local dev fallback when GEMINI_API_KEY is unset
const FALLBACK_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNceOLkfwAHdQMN58tH7wAAAABJRU5ErkJggg==";

export interface StillGenerationRequest {
  id: string;
  index: number;
  prompt: string;
  stylePreset: ArtStylePreset;
}

export interface StillGenerationResult {
  id: string;
  index: number;
  still: {
    url: string;
    filePath?: string;
    width: number;
    height: number;
    mimeType: string;
    base64?: string;
  };
}

export interface BatchStillsOptions {
  aspectRatio?: "16:9" | "9:16" | "3:2";
  backgroundColor?: string;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number, latest: StillGenerationResult) => void | Promise<void>;
}

function createTimeoutSignal(timeoutMs: number, userSignal?: AbortSignal): AbortSignal {
  if (!userSignal) {
    return AbortSignal.timeout(timeoutMs);
  }
  if (typeof (AbortSignal as any).any === "function") {
    return (AbortSignal as any).any([userSignal, AbortSignal.timeout(timeoutMs)]);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("Timeout")), timeoutMs);
  userSignal.addEventListener(
    "abort",
    () => {
      clearTimeout(timer);
      controller.abort(userSignal.reason);
    },
    { once: true }
  );
  return controller.signal;
}

export async function generateBatchStillsWithImagen(
  apiKey: string,
  modelId: string,
  requests: StillGenerationRequest[],
  options?: BatchStillsOptions
): Promise<StillGenerationResult[]> {
  const total = requests.length;
  const results: StillGenerationResult[] = [];

  const stillsDir = path.join(process.cwd(), "public", "generated", "stills");
  if (!fs.existsSync(stillsDir)) {
    fs.mkdirSync(stillsDir, { recursive: true });
  }

  for (let i = 0; i < requests.length; i++) {
    if (options?.signal?.aborted) {
      throw new Error("Batch still generation was cancelled");
    }

    const req = requests[i];
    const width = options?.aspectRatio === "9:16" ? 1080 : 1920;
    const height = options?.aspectRatio === "9:16" ? 1920 : 1080;

    const fullPrompt = `${req.prompt}. Isometric architectural diorama, ultra clean solid backdrop, 2K resolution, sharp focal depth, raytraced miniature lighting, no text, no watermarks, masterwork.`;

    let imageBase64: string | null = null;
    let lastApiError = "";

    if (!apiKey) {
      if (process.env.NODE_ENV === "production") {
        throw new Error("GEMINI_API_KEY is not configured in production environment.");
      }
      imageBase64 = FALLBACK_PNG_BASE64;
    } else {
      try {
        const isImagenModel = modelId.startsWith("imagen-");
        const endpoint = isImagenModel
          ? `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:predict`
          : `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`;
        const fetchSignal = createTimeoutSignal(30_000, options?.signal);
        const requestBody = isImagenModel
          ? {
              instances: [{ prompt: fullPrompt }],
              parameters: {
                sampleCount: 1,
                aspectRatio: options?.aspectRatio === "9:16" ? "9:16" : "16:9",
              },
            }
          : {
              contents: [{ parts: [{ text: fullPrompt }] }],
            };

        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify(requestBody),
          signal: fetchSignal,
        });

        if (response.ok) {
          const json = await response.json();
          const predictedB64 = json.predictions?.[0]?.bytesBase64Encoded;
          if (predictedB64) {
            imageBase64 = predictedB64;
          } else {
            const parts = json.candidates?.[0]?.content?.parts || [];
            for (const part of parts) {
              if (part.inlineData?.data) {
                imageBase64 = part.inlineData.data;
                break;
              }
              if (part.inline_data?.data) {
                imageBase64 = part.inline_data.data;
                break;
              }
            }
          }
          if (!imageBase64) {
            lastApiError = `Response returned no image payload: ${JSON.stringify(json.predictions?.[0] || json.candidates?.[0])}`;
          }
        } else {
          lastApiError = await response.text();
        }
      } catch (err: any) {
        if (err.name === "AbortError" || options?.signal?.aborted) {
          throw new Error("Batch still generation was cancelled");
        }
        lastApiError = err?.message || String(err);
      }
    }

    if (!imageBase64) {
      throw new Error(
        `[Nano Banana 2 Lite] Failed to generate 2K still for Scene ${i + 1}: ${lastApiError || "Empty image payload returned."}`
      );
    }

    const safeId = String(req.id || Date.now()).replace(/[^a-zA-Z0-9_-]/g, "");
    const fileName = `still_${safeId}_${i}.png`;
    const filePath = path.join(stillsDir, fileName);
    const buffer = Buffer.from(imageBase64, "base64");
    fs.writeFileSync(filePath, buffer);

    const publicUrl = `/generated/stills/${fileName}`;

    const resItem: StillGenerationResult = {
      id: req.id || `still-${req.index ?? i}`,
      index: req.index !== undefined ? req.index : i,
      still: {
        url: publicUrl,
        filePath,
        width,
        height,
        mimeType: "image/png",
        base64: imageBase64,
      },
    };

    results.push(resItem);
    if (options?.onProgress) {
      await options.onProgress(i + 1, total, resItem);
    }
  }

  return results;
}
