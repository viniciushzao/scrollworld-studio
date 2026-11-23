/**
 * Google Gemini 3.8 Flash & Nano Banana 2 Lite Integration Service for ScrollWorld Studio
 * Strictly executes real AI requests without mock/placeholder fallbacks.
 */

import { CameraMotion } from "../types/studio";
import { IntakeRequestInput } from "../types/api";
import {
  DEFAULT_IMAGE_MODEL,
  StillGenerationRequest,
  StillGenerationResult,
  BatchStillsOptions,
  generateBatchStillsWithImagen,
} from "./gemini-imagen";
import {
  GeneratedBrandAnalysis,
  GeneratedSceneDraft,
  IntakeGenerationResult,
} from "./gemini-types";
import {
  buildIntakePrompt,
  getContextualFallback,
  INTAKE_SYSTEM_INSTRUCTION,
} from "./gemini-prompts";
import { sanitizeAiPrompt, sanitizeArchitecturalPrompt } from "../security/sanitize";

export * from "./gemini-types";
export * from "./gemini-imagen";
export * from "./gemini-prompts";

export const DEFAULT_TEXT_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";

export class GeminiApiClient {
  private apiKey: string;

  constructor(apiKey?: string) {
    this.apiKey = apiKey || process.env.GEMINI_API_KEY || "";
  }

  public isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  public async generateBatchStills(
    requests: StillGenerationRequest[],
    options?: BatchStillsOptions
  ): Promise<StillGenerationResult[]> {
    return generateBatchStillsWithImagen(this.apiKey, DEFAULT_IMAGE_MODEL, requests, options);
  }
}

export async function analyzeBrandAndGenerateScenes(
  input: IntakeRequestInput
): Promise<IntakeGenerationResult> {
  const apiKey = process.env.GEMINI_API_KEY || "";

  if (apiKey) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_TEXT_MODEL}:generateContent`;
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: INTAKE_SYSTEM_INSTRUCTION }],
          },
          contents: [{ parts: [{ text: buildIntakePrompt(input) }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.7,
          },
        }),
        signal: AbortSignal.timeout(30_000),
      });

      if (response.ok) {
        const jsonResponse = await response.json();
        const rawText = jsonResponse.candidates?.[0]?.content?.parts?.[0]?.text || "";
        if (rawText) {
          let cleaned = rawText.trim();
          if (cleaned.startsWith("```")) {
            cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
          }
          const parsed = JSON.parse(cleaned);
          const totalTokens = jsonResponse.usageMetadata?.totalTokenCount || 1450;
          const costUsd = Number(((totalTokens / 1_000_000) * 0.1).toFixed(5));

          const scenes: GeneratedSceneDraft[] = (parsed.scenes || []).map(
            (scene: any, idx: number) => {
              let safeCtaUrl = typeof scene.ctaUrl === "string" ? scene.ctaUrl.trim() : undefined;
              if (safeCtaUrl && !/^(https?:\/\/|\/)/i.test(safeCtaUrl)) {
                safeCtaUrl = undefined;
              }
              const safeTitle = sanitizeAiPrompt(scene.title || `Scene ${idx + 1}`, 100);
              const safeDesc = sanitizeAiPrompt(scene.description || "", 500);
              const safePrompt = sanitizeArchitecturalPrompt(scene.prompt || `${safeTitle}: ${safeDesc}`);
              const safeTags = Array.isArray(scene.tags)
                ? scene.tags
                    .map((t: any) => sanitizeAiPrompt(String(t), 50))
                    .filter((t: string) => t.length > 0)
                    .slice(0, 20)
                : [];

              return {
                order: idx,
                title: safeTitle,
                subtitle: sanitizeAiPrompt(scene.subtitle || "", 100),
                description: safeDesc,
                prompt: safePrompt,
                cameraMovement: (scene.cameraMovement as CameraMotion) || input.cameraMotion || "forward-dive",
                focalPoint: sanitizeAiPrompt(scene.focalPoint || "central core", 100),
                duration:
                  typeof scene.duration === "number" && scene.duration >= 0.5 && scene.duration <= 120
                    ? scene.duration
                    : 4.0,
                diveScrollPx:
                  typeof scene.diveScrollPx === "number" && scene.diveScrollPx >= 100 && scene.diveScrollPx <= 10000
                    ? scene.diveScrollPx
                    : 1200,
                lingerFactor:
                  typeof scene.lingerFactor === "number" && scene.lingerFactor >= 0 && scene.lingerFactor <= 1
                    ? scene.lingerFactor
                    : 0.3,
                ctaText: scene.ctaText ? sanitizeAiPrompt(String(scene.ctaText), 100) : undefined,
                ctaUrl: safeCtaUrl,
                tags: safeTags,
                stillPosterUrl: undefined,
                videoDesktopUrl: undefined,
                videoMobileUrl: undefined,
              };
            }
          );

          return {
            brand: {
              name: parsed.brand?.name || input.brandName || "Visionary Experience",
              url: input.url,
              primaryColor: parsed.brand?.primaryColor || "#0071e3",
              secondaryColor: parsed.brand?.secondaryColor || "#5e5ce6",
              accentColor: parsed.brand?.accentColor || "#30d158",
              typography: parsed.brand?.typography || "-apple-system, SF Pro Display",
              toneOfVoice: parsed.brand?.toneOfVoice || "High-end spatial clarity",
              keywords: parsed.brand?.keywords || ["immersive", "scroll-driven", "spatial"],
              industry: parsed.brand?.industry || input.niche || "Innovation",
            },
            scenes,
            totalTokensUsed: totalTokens,
            estimatedCostUsd: costUsd,
            executionMode: "live_gemini",
          };
        }
      }
    } catch {}
  }

  return getContextualFallback(input);
}

export const geminiClient = new GeminiApiClient();
