/**
 * Google Gemini Integration Types
 */

import { CameraMotion } from "../types/studio";

export interface GeneratedBrandAnalysis {
  name: string;
  url?: string;
  logoUrl?: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  typography: string;
  toneOfVoice: string;
  keywords: string[];
  industry: string;
}

export interface GeneratedSceneDraft {
  order: number;
  title: string;
  subtitle: string;
  description: string;
  prompt: string;
  cameraMovement: CameraMotion;
  focalPoint: string;
  duration: number;
  diveScrollPx: number;
  lingerFactor: number;
  ctaText?: string;
  ctaUrl?: string;
  tags: string[];
  stillPosterUrl?: string;
  videoDesktopUrl?: string;
  videoMobileUrl?: string;
}

export interface IntakeGenerationResult {
  brand: GeneratedBrandAnalysis;
  scenes: GeneratedSceneDraft[];
  totalTokensUsed: number;
  estimatedCostUsd: number;
  executionMode: "live_gemini";
}
