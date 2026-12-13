/**
 * Automated Verification Suite for Cycles 1 to 4 Remediations
 * Validates:
 * - Cycle 1: Stripe branding_settings, statement_descriptor_suffix, API version, SEO/Brevo branding
 * - Cycle 2: Light/Dark theme alignment across Studio, UI primitives, and pages
 * - Cycle 3: Studio image preview GET handler, R2 domain resolution, JPEG XMP/padding, and fallback UI
 * - Cycle 4: Full i18n coverage across en, pt-BR, and zh-CN dictionaries and components
 */

import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { en } from "@/lib/i18n/locales/en";
import { ptBR } from "@/lib/i18n/locales/pt-BR";
import { zhCN } from "@/lib/i18n/locales/zh-CN";
import { SITE_URL } from "@/constants/seo";
import { SUBSCRIPTION_PLANS } from "@/lib/stripe/plans";
import { scanForMaliciousPolyglots, extractDimensionsFromBuffer } from "@/lib/security/image-guardrails";
import { GET as uploadGetHandler } from "@/app/api/upload/route";

function readSource(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

function collectLeafKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (Array.isArray(v)) {
      v.forEach((item, idx) => {
        if (typeof item === "object" && item !== null) {
          keys.push(...collectLeafKeys(item as Record<string, unknown>, `${next}[${idx}]`));
        } else {
          keys.push(`${next}[${idx}]`);
        }
      });
    } else if (typeof v === "object" && v !== null) {
      keys.push(...collectLeafKeys(v as Record<string, unknown>, next));
    } else {
      keys.push(next);
    }
  }
  return keys;
}

async function runVerification() {
  console.log("==================================================================");
  console.log("🔍 RUNNING CYCLES 1 TO 4 REMEDIATION VERIFICATION SUITE");
  console.log("==================================================================");

  // [Cycle 1] Stripe Branding & PII Hygiene
  console.log("\n[Cycle 1] Verifying Stripe Branding & Domain Hygiene...");
  assert.strictEqual(
    SITE_URL.includes("orbitflow.space") || SITE_URL.includes("orbitflow.studio"),
    true,
    "SITE_URL must reference orbitflow.space or orbitflow.studio"
  );
  const checkoutSrc = readSource("src/app/api/billing/checkout/route.ts");
  assert.ok(checkoutSrc.includes("OrbitFlow Studio"), "Checkout route must set OrbitFlow Studio branding_settings");
  assert.ok(checkoutSrc.includes("statement_descriptor_suffix"), "Checkout route must set statement_descriptor_suffix");
  const stripeClientSrc = readSource("src/lib/stripe/client.ts");
  assert.ok(stripeClientSrc.includes("2026-09-30.endive"), "Stripe client must use upgraded ApiVersion");
  assert.ok(!SUBSCRIPTION_PLANS["creator-pro"].features.some((f) => f.includes("<scroll-world>")), "Plans must not mention <scroll-world>");
  console.log("  ✅ PASS: Cycle 1 branding and Stripe config assertions verified");

  // [Cycle 2] Theme Parity Across Studio & Pages
  console.log("\n[Cycle 2] Verifying Light & Dark Theme Parity...");
  const studioPageSrc = readSource("src/app/studio/page.tsx");
  const studioHeaderSrc = readSource("src/app/studio/StudioHeaderBar.tsx");
  const demoPageSrc = readSource("src/app/demonstracao-vendas/page.tsx");
  const dropdownSrc = readSource("src/components/ui/dropdown-menu.tsx");
  assert.ok(studioPageSrc.includes("dark:bg-[#08080a]"), "StudioPage must toggle light/dark backgrounds cleanly");
  assert.ok(studioHeaderSrc.includes("bg-white/90 dark:bg-[#0c0c0e]/90"), "StudioHeaderBar must apply light surface alongside dark surface");
  assert.ok(!demoPageSrc.includes('className="flex flex-col min-h-screen bg-black text-white"'), "CommercialShowcasePage must use semantic theme background");
  assert.ok(dropdownSrc.includes("bg-white/95 dark:bg-zinc-950/90"), "DropdownMenuContent must support light and dark backgrounds");
  console.log("  ✅ PASS: Cycle 2 theme class assertions verified");

  // [Cycle 3] Image Preview Serving & JPEG Parser
  console.log("\n[Cycle 3] Verifying Studio Image Serving & Guardrails...");
  assert.strictEqual(typeof uploadGetHandler, "function", "Upload route must export GET handler");
  const r2Src = readSource("src/lib/storage/r2.ts");
  assert.ok(r2Src.includes("R2_PUBLIC_DOMAIN"), "R2 client must read R2_PUBLIC_DOMAIN");
  assert.ok(r2Src.includes("your_r2_secret_access_key"), "R2 client must check secret key placeholder");
  const uploaderSrc = readSource("src/app/studio/ImageSequenceUploader.tsx");
  assert.ok(!uploaderSrc.includes("aspect-16/9"), "ImageSequenceUploader must not use invalid aspect-16/9 Tailwind class");
  assert.ok(uploaderSrc.includes("1.91"), "ImageSequenceUploader must match $1.91 transition rate");

  // Verify legitimate Adobe XMP inside JPEG is accepted while <script> is blocked
  const xmpJpeg = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x30]),
    Buffer.from('http://ns.adobe.com/xap/1.0/\0<?xpacket begin=""?><x:xmpmeta></x:xmpmeta>'),
    Buffer.from([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x04, 0x38, 0x07, 0x80]), // 1920x1080 SOF0
    Buffer.from([0xff, 0xd9]),
  ]);
  const xmpMalicious = scanForMaliciousPolyglots(xmpJpeg);
  assert.strictEqual(xmpMalicious, false, "Valid XMP metadata inside JPEG must not trigger polyglot rejection");
  const xssJpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from("<script>alert(1)</script>")]);
  const xssMalicious = scanForMaliciousPolyglots(xssJpeg);
  assert.strictEqual(xssMalicious, true, "JPEG with <script> polyglot must be flagged as malicious");
  const paddedDims = extractDimensionsFromBuffer(
    Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xff, 0xd0, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x04, 0x38, 0x07, 0x80]),
    ])
  );
  assert.deepStrictEqual(paddedDims, { width: 1920, height: 1080 }, "JPEG 0xFF padding before SOF0 must parse accurately");
  console.log("  ✅ PASS: Cycle 3 upload GET handler, XMP/JPEG parser, and preview components verified");

  // [Cycle 4] Multi-Language i18n Schema Parity
  console.log("\n[Cycle 4] Verifying Complete i18n Parity Across All Locales...");
  const enKeys = collectLeafKeys(en as unknown as Record<string, unknown>);
  const ptKeys = collectLeafKeys(ptBR as unknown as Record<string, unknown>);
  const zhKeys = collectLeafKeys(zhCN as unknown as Record<string, unknown>);
  assert.strictEqual(enKeys.length, ptKeys.length, `en (${enKeys.length}) and pt-BR (${ptKeys.length}) must share exact key count`);
  assert.strictEqual(enKeys.length, zhKeys.length, `en (${enKeys.length}) and zh-CN (${zhKeys.length}) must share exact key count`);
  assert.ok(Boolean(zhCN.theme?.light && zhCN.wizard?.modeImages && zhCN.nav?.pricing && zhCN.nav?.language), "zh-CN must populate theme, nav, and wizard keys");
  assert.ok(
    en.auth.welcomeBonusBadge.includes("2.00") && ptBR.auth.welcomeBonusBadge.includes("2,00"),
    "Welcome bonus strings must match $2.00 / US$ 2,00"
  );
  console.log(`  ✅ PASS: Cycle 4 validated ${enKeys.length} synchronized i18n keys across en, pt-BR, and zh-CN`);

  console.log("\n==================================================================");
  console.log("🎯 CYCLES 1 TO 4 VERIFICATION: ALL ASSERTIONS PASSED");
  console.log("==================================================================");
}

runVerification().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
