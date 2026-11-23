import { z } from "zod";

export const ArtStylePresetSchema = z.enum([
  "hyper-realistic",
  "cinematic-scifi",
  "luxury-editorial",
  "minimalist-apple",
  "cyberpunk-neon",
  "organic-nature",
  "retro-futuristic",
  "isometric-3d",
]);

export const CameraMotionSchema = z.enum([
  "forward-dive",
  "orbital-pan",
  "macro-zoom",
  "infinite-plunge",
  "spiral-ascend",
  "gentle-glide",
]);

export const AspectRatioSchema = z.enum(["16:9", "9:16"]);

export const CreateBrandInputSchema = z.object({
  name: z.string().min(1, "Brand name is required"),
  url: z.string().url().optional().or(z.literal("")),
  logoUrl: z.string().url().optional().or(z.literal("")),
  primaryColor: z.string().regex(/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/).default("#6366f1"),
  secondaryColor: z.string().regex(/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/).default("#a855f7"),
  accentColor: z.string().regex(/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/).default("#ec4899"),
  typography: z.string().default("Inter, sans-serif"),
  toneOfVoice: z.string().optional(),
  keywords: z.array(z.string()).default([]),
  industry: z.string().optional(),
});

export const CreateSceneInputSchema = z.object({
  id: z.string().optional(),
  order: z.number().int().nonnegative().default(0),
  title: z
    .string()
    .min(1)
    .max(200)
    .transform((val) => val.replace(/<[^>]*>?/gm, "").trim()),
  subtitle: z
    .string()
    .max(300)
    .transform((val) => val.replace(/<[^>]*>?/gm, "").trim())
    .optional(),
  description: z
    .string()
    .max(2000)
    .transform((val) => val.replace(/<[^>]*>?/gm, "").trim())
    .optional(),
  prompt: z.string().min(1),
  cameraMovement: CameraMotionSchema.default("forward-dive"),
  focalPoint: z.string().optional(),
  stillPosterUrl: z.string().optional(),
  stillPrompt: z.string().optional(),
  knockoutUrl: z.string().optional(),
  firstFramePosterUrl: z.string().optional(),
  lastFramePosterUrl: z.string().optional(),
  connectorVideoUrl: z.string().optional(),
  videoDesktopUrl: z.string().max(2048).optional(),
  videoMobileUrl: z.string().max(2048).optional(),
  diveScrollPx: z.number().min(100).max(10000).default(1200),
  lingerFactor: z.number().min(0).max(1).default(0.3),
  duration: z.number().min(0.5).max(120.0).default(4.0),
  status: z.enum(["PENDING", "GENERATING", "READY", "FAILED"]).optional(),
  ctaText: z.string().max(100).optional(),
  ctaUrl: z
    .string()
    .max(2048)
    .regex(/^(https?:\/\/|\/)/i, "CTA URL must use http, https, or relative path")
    .optional(),
  tags: z.array(z.string().max(50)).max(20).default([]),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const UpdateSceneInputSchema = CreateSceneInputSchema.partial().extend({
  id: z.string().optional(),
});

export const CreateProjectSchema = z.object({
  title: z.string().min(1, "Title is required"),
  description: z.string().optional(),
  artStyle: ArtStylePresetSchema.default("hyper-realistic"),
  cameraMotion: CameraMotionSchema.default("forward-dive"),
  aspectRatio: AspectRatioSchema.default("16:9"),
  dampingFactor: z.number().min(0.01).max(1.0).default(0.18),
  lingerFactor: z.number().min(0).max(1.0).default(0.3),
  scrollSensitivity: z.number().min(0.1).max(5.0).default(1.0),
  enableAudio: z.boolean().default(false),
  audioUrl: z.string().max(2048).optional(),
  brand: CreateBrandInputSchema.optional(),
  scenes: z.array(CreateSceneInputSchema).max(20, "O projeto permite no máximo 20 cenas").optional(),
  creationMode: z.enum(["prompt", "custom-images"]).default("prompt").optional(),
});

export const UpdateProjectSchema = z.object({
  title: z.string().min(1).max(255).optional(),
  description: z.string().max(4000).optional(),
  artStyle: ArtStylePresetSchema.optional(),
  cameraMotion: CameraMotionSchema.optional(),
  aspectRatio: AspectRatioSchema.optional(),
  dampingFactor: z.number().min(0.01).max(1.0).optional(),
  lingerFactor: z.number().min(0).max(1.0).optional(),
  scrollSensitivity: z.number().min(0.1).max(5.0).optional(),
  enableAudio: z.boolean().optional(),
  audioUrl: z.string().max(2048).optional(),
  brand: CreateBrandInputSchema.partial().optional(),
  scenes: z.array(UpdateSceneInputSchema).max(20, "O projeto permite no máximo 20 cenas").optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
  creationMode: z.enum(["prompt", "custom-images"]).optional(),
  isPublic: z.boolean().optional(),
});

export const IntakeRequestSchema = z.object({
  url: z.string().max(2048).url("Please provide a valid website URL").optional().or(z.literal("")),
  brandName: z.string().max(200).optional(),
  niche: z.string().max(200).optional(),
  prompt: z.string().max(4000).optional(),
  artStyle: ArtStylePresetSchema.default("hyper-realistic"),
  cameraMotion: CameraMotionSchema.default("forward-dive"),
  aspectRatio: AspectRatioSchema.default("16:9"),
  numScenes: z.number().int().min(2).max(10).default(6),
  targetAudience: z.string().max(500).optional(),
});

export const RenderJobRequestSchema = z.object({
  mode: z.enum(["draft", "production"]).default("production"),
  aspectRatio: AspectRatioSchema.default("16:9"),
  forceRegenerate: z.boolean().default(false),
  sceneCount: z.number().int().min(2).max(10).default(6),
  creationMode: z.enum(["prompt", "custom-images"]).default("prompt").optional(),
});

export type CreateSceneInput = z.infer<typeof CreateSceneInputSchema>;
export type UpdateSceneInput = z.infer<typeof UpdateSceneInputSchema>;
export type CreateProjectInput = z.infer<typeof CreateProjectSchema>;
export type UpdateProjectInput = z.infer<typeof UpdateProjectSchema> & {
  status?: "DRAFT" | "GENERATING" | "READY" | "FAILED";
};
export type IntakeRequestInput = z.infer<typeof IntakeRequestSchema>;
export type RenderJobRequestInput = z.infer<typeof RenderJobRequestSchema>;
