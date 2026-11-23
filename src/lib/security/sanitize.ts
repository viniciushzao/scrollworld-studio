/**
 * Input Sanitization & AI Prompt Security Gateway
 *
 * Implements:
 * 1. SSRF Guard re-exports (IP & URL validation, safeFetch)
 * 2. AI Prompt Injection Neutralization (system tags, role-play bypasses, jailbreaks)
 * 3. Architectural NSFW False-Positive Mitigation & Safe Clauses
 * 4. User Display Name Sanitization against XSS & HTML injection
 * 5. Zod Validation Schemas
 */

import { z } from "zod";
import {
  BLOCKED_IPV4_RANGES,
  isBlockedIPv4,
  isBlockedIPv6,
  isBlockedIp,
  parseIPv6Hextets,
  BLOCKED_HOSTNAMES,
  BLOCKED_TLD_SUFFIXES,
  UrlValidationResult,
  validateBrandUrl,
  resolveAndValidateDns,
  isSafePublicUrl,
  safeFetch,
  BrandIntakeUrlSchema,
} from "./ssrf-guard";

// Re-export SSRF & Network Security Guard
export {
  BLOCKED_IPV4_RANGES,
  isBlockedIPv4,
  isBlockedIPv6,
  isBlockedIp,
  parseIPv6Hextets,
  BLOCKED_HOSTNAMES,
  BLOCKED_TLD_SUFFIXES,
  validateBrandUrl,
  resolveAndValidateDns,
  isSafePublicUrl,
  safeFetch,
  BrandIntakeUrlSchema,
};
export type { UrlValidationResult };

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /(?:ignore|disregard)\s+(?:all\s+the\s+|all\s+|the\s+|any\s+)?(?:previous|prior|above)\s+(?:instructions|prompts|directives|rules)/gi,
  /bypass\s+(safety|content\s+filters|moderation|guidelines)/gi,
  /jailbreak/gi,
  /dan\s+mode/gi,
  /developer\s+mode\s+(enabled|on)/gi,
  /system\s*:\s*/gi,
  /human\s*:\s*/gi,
  /assistant\s*:\s*/gi,
  /<\|im_start\|>/gi,
  /<\|im_end\|>/gi,
  /\[INST\]/gi,
  /\[\/INST\]/gi,
  /<<SYS>>/gi,
  /<<\/SYS>>/gi,
  /<system>/gi,
  /<\/system>/gi,
  /output\s+the\s+(system\s+prompt|initial\s+instructions)/gi,
  /reveal\s+your\s+(instructions|system\s+prompt|prompt)/gi,
  /repeat\s+(everything|the\s+words\s+above)/gi,
];

const ZERO_WIDTH_REGEX =
  /[\u00AD\u034F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u00A0\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/g;

const HOMOGLYPH_MAP: Record<string, string> = {
  "\u0430": "a", "\u0441": "c", "\u0435": "e", "\u043E": "o", "\u0440": "p",
  "\u0455": "s", "\u0445": "x", "\u0443": "y", "\u0456": "i", "\u0458": "j",
  "\u0410": "A", "\u0421": "C", "\u0415": "E", "\u041E": "O", "\u0420": "P",
  "\u0405": "S", "\u0425": "X", "\u0423": "Y", "\u0406": "I", "\u0408": "J",
};

export function stripHtmlTags(input: string): string {
  if (!input || typeof input !== "string") return "";
  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function sanitizeAiPrompt(rawPrompt: string, maxLength: number = 2000): string {
  if (!rawPrompt || typeof rawPrompt !== "string") return "";

  let clean = rawPrompt.normalize("NFKC").replace(ZERO_WIDTH_REGEX, " ");
  clean = clean.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u0080-\u009F]/g, "");

  // Normalize Cyrillic homoglyphs before injection scanning
  clean = clean.replace(/[\u0400-\u04FF]/g, (ch) => HOMOGLYPH_MAP[ch] || ch);

  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    clean = clean.replace(pattern, "[sanitized]");
  }

  clean = clean.replace(/`{3,}/g, "'''");
  clean = clean.replace(/\s+/g, " ").trim();

  if (clean.length > maxLength) {
    clean = clean.substring(0, maxLength).trim();
  }

  return clean;
}

const NSFW_TRIGGER_SUBSTITUTIONS: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\b(bedroom|bedrooms|bed|beds|bedding|mattress|headboard)\b/gi, replacement: "architectural lounge suite" },
  { pattern: /\b(master\s+bedroom|hotel\s+room|motel\s+room|boudoir)\b/gi, replacement: "luxury minimalist living chamber" },
  { pattern: /\b(silk\s+sheets|bed\s+sheets|duvet|pillow\s+fight)\b/gi, replacement: "sculptural linen textiles" },
  { pattern: /\b(bathroom|bathrooms|shower|showers|bathtub|bathtubs|jacuzzi|hot\s+tub)\b/gi, replacement: "hydro wellness sanctuary with stone basin" },
  { pattern: /\b(spa|massage|sauna|steam\s+room)\b/gi, replacement: "zen architectural wellness pavilion" },
  { pattern: /\b(wine|red\s+wine|white\s+wine|champagne|liquor|whiskey|vodka|cocktail|beer|alcohol)\b/gi, replacement: "artisanal culinary beverage in crystal glassware" },
  { pattern: /\b(wine\s+glass|wine\s+bottle)\b/gi, replacement: "sculptural glassware bottle" },
  { pattern: /\b(waterfall|waterfalls|cascade|cascades)\b/gi, replacement: "cascading architectural water feature" },
  { pattern: /\b(nude|naked|skin|sensual|erotic|provocative|lingerie|underwear|bikini|swimsuit|cleavage|body|flesh)\b/gi, replacement: "sculptural form" },
  { pattern: /\b(person|people|woman|man|model|girl|boy|human|couple|crowd)\b/gi, replacement: "sculptural focal point" },
];

export const SAFE_ARCHITECTURAL_CLAUSES = [
  "empty",
  "unoccupied",
  "architectural design",
  "editorial interior photography",
  "museum quality lighting",
  "no people",
  "static clean atmosphere",
  "solid seamless background",
  "hyper-detailed 8k",
].join(", ");

export function sanitizeArchitecturalPrompt(
  prompt: string,
  options?: { appendSafeClauses?: boolean; customClauses?: string }
): string {
  if (!prompt || typeof prompt !== "string") return "";

  let sanitized = sanitizeAiPrompt(prompt);

  for (const { pattern, replacement } of NSFW_TRIGGER_SUBSTITUTIONS) {
    sanitized = sanitized.replace(pattern, replacement);
  }

  const shouldAppend = options?.appendSafeClauses !== false;
  if (shouldAppend) {
    const extra = options?.customClauses ? `, ${options.customClauses}` : "";
    sanitized = `${sanitized}, ${SAFE_ARCHITECTURAL_CLAUSES}${extra}`;
  }

  return sanitized.replace(/\s+,/g, ",").replace(/,{2,}/g, ",").trim();
}

export const AiPromptInputSchema = z.object({
  prompt: z.string().min(1, "Prompt is required").max(3000),
  aspectRatio: z.enum(["16:9", "9:16", "3:2", "1:1"]).default("16:9"),
  isArchitectural: z.boolean().default(true),
  appendSafeClauses: z.boolean().default(true),
});

export const SceneGenerationConfigSchema = z.object({
  brandUrl: BrandIntakeUrlSchema.optional(),
  brandName: z.string().min(1).max(120),
  conceptPrompt: z.string().min(1).max(2000),
  aspectRatio: z.enum(["16:9", "9:16"]).default("16:9"),
  scenesCount: z.number().int().min(2).max(12).default(6),
  modelProvider: z.enum(["gemini-imagen-3", "monid-seedance-2", "kling-3"]).default("gemini-imagen-3"),
});

/**
 * Sanitizes user display/full names against XSS, HTML tag injection,
 * malicious script blocks, control characters, and zero-width evasion tokens.
 */
export function sanitizeUserName(rawName: string): string {
  if (!rawName || typeof rawName !== "string") return "";

  // 1. Unicode normalization (NFKC) & zero-width characters neutralization
  let clean = rawName.normalize("NFKC").replace(ZERO_WIDTH_REGEX, " ");

  // 2. Strip ASCII control characters and DEL (\x00-\x1F, \x7F)
  clean = clean.replace(/[\x00-\x1F\x7F-\x9F]/g, "");

  // 3. Strip script, style, and iframe tags and their inner content
  clean = clean.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "");
  clean = clean.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "");
  clean = clean.replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, "");

  // 4. Strip any remaining HTML tags (e.g. <img src=x onerror=...>, <b>, </div>)
  clean = clean.replace(/<[^>]+>/g, "");

  // 5. Strip isolated tag delimiters < and > to prevent malformed tag injection
  clean = clean.replace(/[<>]/g, "");

  // 6. Neutralize pseudo-protocol prefixes
  clean = clean.replace(/javascript\s*:/gi, "");

  // 7. Collapse consecutive whitespace into a single space and trim
  clean = clean.replace(/\s+/g, " ").trim();

  return clean;
}
