/**
 * Automated Verification Suite: Pilar 1 (SEO/GEO) & Pilar 2 (Growth Engine)
 * Validates Cycle 1 (Anti-Ban & Approval), Cycle 2 (SEO/Rich Results), and Cycle 3 (Monid Budget).
 */

import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SITE_URL, SITE_SAME_AS_URLS } from "../src/constants/seo";
import {
  generateOrganizationJsonLd,
  generateFaqPageJsonLd,
} from "../src/services/seo/structured-data";
import { buildProgrammaticMetadata } from "../src/services/seo";
import robots from "../src/app/robots";
import sitemap from "../src/app/sitemap";
import {
  getAllProgrammaticPages,
  getProgrammaticPage,
} from "../src/lib/seo/programmatic-pages";
import { buildIndexNowUrlList } from "../scripts/seo-indexnow-ping";
import {
  detectThreadLanguage,
  filterQualifiedOpportunities,
  scoreGrowthSignal,
} from "../local-agent-server/src/growth/opportunity-scorer";
import {
  buildTrackedUtmUrl,
  validateAntiBanCompliance,
} from "../local-agent-server/src/growth/anti-ban-guard";
import { MonidGrowthClient } from "../local-agent-server/src/growth/monid-growth-client";
import { dispatchApprovedGrowthAction } from "../local-agent-server/src/growth/channel-dispatchers";
import { publishToDevTo } from "../local-agent-server/src/growth/publishers/devto-publisher";
import { publishToGitHubGist } from "../local-agent-server/src/growth/publishers/github-publisher";
import { publishToHuggingFaceDataset } from "../local-agent-server/src/growth/publishers/huggingface-publisher";
import { prepareKaggleDatasetBundle } from "../local-agent-server/src/growth/publishers/kaggle-publisher";
import {
  dispatchApprovedQueue,
  loadGrowthQueue,
  saveGrowthQueue,
  updateQueueItemStatus,
} from "../local-agent-server/src/growth/growth-publisher";
import { deduplicateDraftedOpportunities } from "../local-agent-server/src/growth/growth-daemon";

function readRel(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

async function runSuite(): Promise<void> {
  console.log("==================================================================");
  console.log("🚀 RUNNING ORBITFLOW SEO / GEO / GROWTH VERIFICATION SUITE");
  console.log("==================================================================");

  // 1. Cycle 2: Technical SEO, JSON-LD, XSS Escaping & Twitter/OG Metadata
  assert.strictEqual(SITE_URL, "https://orbitflow.space");
  assert.ok(SITE_SAME_AS_URLS.length >= 2);
  assert.ok(!SITE_SAME_AS_URLS.includes("https://huggingface.co"));
  assert.ok(!SITE_SAME_AS_URLS.some((u) => u.includes("producthunt.com")));

  const org = generateOrganizationJsonLd();
  assert.strictEqual(org["@type"], "Organization");
  assert.strictEqual((org.logo as { "@type": string })["@type"], "ImageObject");

  const faq = generateFaqPageJsonLd();
  assert.strictEqual(faq["@type"], "FAQPage");
  assert.strictEqual(faq["@id"], "https://orbitflow.space/#faq");
  assert.ok(faq.mainEntity.length >= 6);

  const pageSrc = readRel("src/app/page.tsx");
  assert.ok(pageSrc.includes('.replace(/</g, "\\\\u003c")'));
  const templateSrc = readRel("src/components/seo/ProgrammaticLandingTemplate.tsx");
  assert.ok(templateSrc.includes('.replace(/</g, "\\\\u003c")'));

  const threejsData = getProgrammaticPage("alternatives", "threejs");
  assert.ok(threejsData);
  const meta = buildProgrammaticMetadata(threejsData);
  assert.strictEqual(meta.twitter?.card, "summary_large_image");
  assert.strictEqual(meta.alternates?.canonical, "https://orbitflow.space/alternatives/threejs");
  assert.strictEqual(meta.alternates?.languages?.["pt-BR"], "https://orbitflow.space/pt/alternatives/threejs");
  assert.strictEqual(meta.alternates?.languages?.es, "https://orbitflow.space/es/alternatives/threejs");
  assert.strictEqual(meta.alternates?.languages?.["x-default"], "https://orbitflow.space/alternatives/threejs");
  console.log("  ✓ [1] Cycle 2: JSON-LD, XSS escaping, raster logo, Twitter/OG, canonicals & hreflang verified");

  // 2. Robots, Sitemap & Removed llms.txt (Passos 1 & 2)
  const robotsCfg = robots();
  assert.strictEqual(robotsCfg.sitemap, "https://orbitflow.space/sitemap.xml");
  const firstRule = Array.isArray(robotsCfg.rules) ? robotsCfg.rules[0] : robotsCfg.rules;
  const disallowList = Array.isArray(firstRule?.disallow) ? firstRule.disallow : [];
  assert.ok(disallowList.includes("/api/") && disallowList.includes("/*?q="));
  assert.ok(!disallowList.includes("/login"));

  const mapEntries = sitemap();
  assert.ok(!mapEntries.some((e) => e.url.endsWith("/login") || e.url.endsWith("/studio") || e.url.endsWith("/llms.txt")));
  assert.ok(mapEntries.every((e) => !("priority" in e) && !("changeFrequency" in e)));
  assert.ok(mapEntries.some((e) => e.url === "https://orbitflow.space"));
  assert.ok(mapEntries.some((e) => e.url === "https://orbitflow.space/pt"));
  assert.ok(mapEntries.some((e) => e.url === "https://orbitflow.space/es"));
  assert.ok(mapEntries.some((e) => e.url === "https://orbitflow.space/about"));
  assert.ok(mapEntries.some((e) => e.url === "https://orbitflow.space/pt/about"));
  assert.ok(mapEntries.some((e) => e.url === "https://orbitflow.space/es/about"));
  assert.ok(mapEntries.some((e) => e.url === "https://orbitflow.space/alternatives/threejs"));
  assert.ok(mapEntries.some((e) => e.url === "https://orbitflow.space/pt/alternatives/threejs"));
  assert.ok(mapEntries.some((e) => e.url === "https://orbitflow.space/es/alternatives/threejs"));
  assert.ok(!fs.existsSync(path.resolve(process.cwd(), "public/llms.txt")));
  assert.ok(!fs.existsSync(path.resolve(process.cwd(), "public/llms-full.txt")));
  assert.ok(fs.existsSync(path.resolve(process.cwd(), "src/app/not-found.tsx")));
  assert.ok(fs.existsSync(path.resolve(process.cwd(), "src/app/about/page.tsx")));
  assert.ok(readRel("next.config.ts").includes("generateEtags: true"));
  assert.ok(readRel("next.config.ts").includes("compress: true"));
  assert.ok(threejsData.pros.length >= 2 && threejsData.cons.length >= 2);
  assert.ok(threejsData.reviewedBy.includes("Vinícius Proença"));
  assert.strictEqual(getAllProgrammaticPages().length, 6);
  assert.ok(buildIndexNowUrlList().length >= 30);
  console.log("  ✓ [2] robots.ts, multilingual sitemap.ts, not-found, /about, reviews-system & IndexNow verified");

  // 3. Cycle 3: Multilingual detection, pain boundary & scoring
  assert.strictEqual(detectThreadLanguage("How to fix Three.js slow mobile scroll?"), "en");
  assert.strictEqual(detectThreadLanguage("Como fazer vídeo no scroll sem travar no site?"), "pt-BR");
  assert.strictEqual(detectThreadLanguage("¿Cómo crear una página con video al hacer scroll?"), "es");
  assert.strictEqual(detectThreadLanguage("Cómo hacer animación para sitio web"), "es");
  assert.strictEqual(detectThreadLanguage("如何实现流畅的 60 FPS 滚动视频效果？"), "zh-CN");
  assert.strictEqual(detectThreadLanguage("A single 中 character should stay en"), "en");

  const highSignal = scoreGrowthSignal({
    channel: "REDDIT",
    externalId: "t1",
    url: "https://reddit.com/r/webdev/123",
    title: "Three.js slow on mobile scroll video lag",
    snippet: "My 80MB webgl scene stutters on iPhone",
    serpGoogleRank: 2,
    publishedAtIso: new Date().toISOString(),
    isCommunityReceptive: true,
  });
  assert.ok(highSignal.intentScore >= 85);

  const qualified = filterQualifiedOpportunities([
    highSignal,
    {
      channel: "REDDIT",
      externalId: "t2",
      url: "https://reddit.com/r/other/999",
      title: "Village flag CSS question",
      snippet: "Just asking about flexbox margin",
      serpGoogleRank: -5,
      isCommunityReceptive: false,
    },
  ]);
  assert.strictEqual(qualified.length, 1);
  console.log("  ✓ [3] Cycle 3: Multilingual detection & scorer edge cases verified");

  // 4. Cycle 1 & 3: Anti-ban spoofing checks, Approval gate & Ledger persistence
  const utm = buildTrackedUtmUrl(SITE_URL, "/alternatives/threejs", "REDDIT", "threejs_mobile", "opp_1");
  assert.ok(utm.includes("utm_source=reddit"));

  const validBody =
    `Standard MP4 keyframes (GOP-250) cause decoder stalls during reverse scroll. ` +
    `Re-encode with keyint=8 and faststart moov atoms for hardware decoding. ` +
    `Map damped scroll progress via requestVideoFrameCallback to stay at 60 FPS. ` +
    `This keeps mobile payloads near 2.1MB vs 80MB WebGL. ` +
    `You can test an automated GOP-8 workflow at ${utm}.`;

  assert.strictEqual(validateAntiBanCompliance(validBody, "REDDIT", 0).allowed, true);
  assert.strictEqual(
    validateAntiBanCompliance(`${validBody} sk-secret12345678`, "REDDIT", 0).allowed,
    false,
    "Secret token prefix must be blocked"
  );
  assert.strictEqual(
    validateAntiBanCompliance(`${validBody}\n\`\`\`ts\nconsole.log(1)\n\`\`\``, "REDDIT", 0).allowed,
    false,
    "Fenced code block must be blocked"
  );
  assert.strictEqual(
    validateAntiBanCompliance(`${validBody} https://evil.example.com/spam`, "REDDIT", 0).allowed,
    false,
    "Non-orbitflow URL must be blocked"
  );
  assert.strictEqual(
    validateAntiBanCompliance(
      validBody.replace(utm, "https://evil-orbitflow.space/?utm_source=reddit"),
      "REDDIT",
      0
    ).allowed,
    false,
    "Spoofed domain must be blocked"
  );
  assert.strictEqual(validateAntiBanCompliance(validBody, "REDDIT", NaN).allowed, false);
  assert.strictEqual(validateAntiBanCompliance(validBody, "REDDIT", 2).allowed, false);

  const blockedPending = await dispatchApprovedGrowthAction(
    {
      id: "opp_1",
      opportunity: highSignal,
      bodyText: validBody,
      utmUrl: utm,
      status: "PENDING_APPROVAL",
      createdAtIso: new Date().toISOString(),
    },
    { approvedByHuman: true, sentTodayCount: 0, dryRun: true }
  );
  assert.strictEqual(blockedPending.success, false, "PENDING_APPROVAL must never dispatch");

  const blockedNoFlag = await dispatchApprovedGrowthAction(
    {
      id: "opp_2",
      opportunity: highSignal,
      bodyText: validBody,
      utmUrl: utm,
      status: "APPROVED",
      createdAtIso: new Date().toISOString(),
    },
    { approvedByHuman: false, sentTodayCount: 0, dryRun: true }
  );
  assert.strictEqual(blockedNoFlag.success, false, "approvedByHuman=false must never dispatch");

  const trackB = await dispatchApprovedGrowthAction(
    {
      id: "opp_3",
      opportunity: { ...highSignal, channel: "G2_CAPTERRA" },
      bodyText: validBody,
      utmUrl: utm,
      status: "APPROVED",
      createdAtIso: new Date().toISOString(),
    },
    { approvedByHuman: true, sentTodayCount: 0, dryRun: true }
  );
  assert.strictEqual(trackB.success, false);
  assert.strictEqual(trackB.requiresHumanHandoff, true);

  const tempLedger = path.join(os.tmpdir(), `monid-ledger-${Date.now()}.json`);
  fs.writeFileSync(
    tempLedger,
    JSON.stringify([{ provider: "serpapi", endpoint: "/google/forums", costUsd: 9.99, timestampMs: Date.now() }])
  );
  const monid = new MonidGrowthClient({ monthlyBudgetUsd: 10.0, ledgerPath: tempLedger, dryRun: true });
  assert.strictEqual(monid.getCurrentMonthlySpendUsd(), 9.99);
  assert.strictEqual(monid.canAfford("serpapi", "/google/forums"), false);
  fs.unlinkSync(tempLedger);
  console.log("  ✓ [4] Cycle 1 & 3: Domain spoofing, approval gate, Track B handoff & $10 persisted ledger verified");

  // 5. Track A Real Publishers (Mocked Network) & Queue CLI Transitions
  const originalFetch = globalThis.fetch;
  const savedEnv = {
    DEVTO_API_KEY: process.env.DEVTO_API_KEY,
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
    HUGGINGFACE_TOKEN: process.env.HUGGINGFACE_TOKEN,
    BRAND_HANDLE: process.env.BRAND_HANDLE,
  };
  try {
    delete process.env.DEVTO_API_KEY;
    const baseAction = {
      id: "opp_pub_1",
      opportunity: { ...highSignal, channel: "DEVTO" as const },
      bodyText: validBody,
      utmUrl: utm,
      status: "APPROVED" as const,
      createdAtIso: new Date().toISOString(),
    };
    const missingDevTo = await publishToDevTo(baseAction);
    assert.strictEqual(missingDevTo.success, false);
    assert.strictEqual(missingDevTo.requiresHumanHandoff, true);

    process.env.DEVTO_API_KEY = "test_devto_key";
    process.env.GITHUB_TOKEN = "test_gh_token";
    process.env.HUGGINGFACE_TOKEN = "test_hf_token";
    process.env.BRAND_HANDLE = "viniciusproencateam";

    let lastDevToCanonical = "";
    let lastGistFiles: string[] = [];
    let hfCommitCount = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "https://dev.to/api/articles") {
        const parsed = JSON.parse(String(init?.body || "{}")) as {
          article?: { canonical_url?: string };
        };
        lastDevToCanonical = parsed.article?.canonical_url || "";
        return new Response(JSON.stringify({ url: "https://dev.to/viniciusproencateam/gop8-test" }), { status: 201 });
      }
      if (url === "https://api.github.com/gists") {
        const parsed = JSON.parse(String(init?.body || "{}")) as { files?: Record<string, unknown> };
        lastGistFiles = Object.keys(parsed.files || {});
        return new Response(JSON.stringify({ html_url: "https://gist.github.com/viniciusproencateam/abc123" }), { status: 201 });
      }
      if (url === "https://huggingface.co/api/whoami-v2") {
        return new Response(
          JSON.stringify({ name: "viniciusproencateam", orgs: [] }),
          { status: 200 }
        );
      }
      if (url === "https://huggingface.co/api/repos/create") {
        return new Response(JSON.stringify({ url: "https://huggingface.co/datasets/viniciusproencateam/orbitflow-test" }), { status: 200 });
      }
      if (url.includes("huggingface.co/api/datasets/") && url.endsWith("/commit/main")) {
        hfCommitCount += 1;
        return new Response(JSON.stringify({ commitOid: "deadbeef" }), { status: 200 });
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof globalThis.fetch;

    const devtoRes = await publishToDevTo(baseAction);
    assert.strictEqual(devtoRes.success, true);
    assert.strictEqual(lastDevToCanonical, "https://orbitflow.space/alternatives/threejs");

    const ghRes = await publishToGitHubGist({ ...baseAction, opportunity: { ...highSignal, channel: "GITHUB" } });
    assert.strictEqual(ghRes.success, true);
    assert.ok(lastGistFiles.length === 1 && lastGistFiles[0].endsWith(".md"));

    const hfRes = await publishToHuggingFaceDataset({ ...baseAction, opportunity: { ...highSignal, channel: "HUGGING_FACE" } });
    assert.strictEqual(hfRes.success, true);
    assert.strictEqual(hfCommitCount, 1);
    assert.ok(hfRes.publishedUrl?.includes("viniciusproencateam/orbitflow-"));

    const kaggleTmp = fs.mkdtempSync(path.join(os.tmpdir(), "kaggle-test-"));
    try {
      const bundle = prepareKaggleDatasetBundle(
        { ...baseAction, opportunity: { ...highSignal, channel: "KAGGLE" } },
        kaggleTmp,
        "viniciusproencateam"
      );
      assert.ok(fs.existsSync(bundle.metadataPath));
      assert.ok(fs.existsSync(bundle.readmePath));
      assert.ok(fs.existsSync(bundle.csvPath));
      const metaJson = JSON.parse(fs.readFileSync(bundle.metadataPath, "utf8")) as { id: string };
      assert.ok(metaJson.id.startsWith("viniciusproencateam/orbitflow-"));
    } finally {
      fs.rmSync(kaggleTmp, { recursive: true, force: true });
    }

    const qTmp = path.join(os.tmpdir(), `growth-queue-${Date.now()}.json`);
    const cTmp = path.join(os.tmpdir(), `growth-counts-${Date.now()}.json`);
    try {
      const pendingItem = { ...baseAction, id: "opp_q1", status: "PENDING_APPROVAL" as const };
      assert.strictEqual(
        deduplicateDraftedOpportunities([pendingItem], [pendingItem]).length,
        0
      );
      saveGrowthQueue([pendingItem], qTmp);
      const approved = await updateQueueItemStatus("opp_q1", "APPROVED", qTmp);
      assert.strictEqual(approved?.status, "APPROVED");

      // Dry-run must NOT mutate APPROVED -> PUBLISHED
      const drySummary = await dispatchApprovedQueue({
        queueFilePath: qTmp,
        countsFilePath: cTmp,
        dryRun: true,
        skipJitter: true,
      });
      assert.strictEqual(drySummary.published, 1);
      assert.strictEqual(loadGrowthQueue(qTmp)[0]?.status, "APPROVED");

      // Live dispatch (mocked fetch) transitions APPROVED -> PUBLISHED per item
      const liveSummary = await dispatchApprovedQueue({
        queueFilePath: qTmp,
        countsFilePath: cTmp,
        dryRun: false,
        skipJitter: true,
      });
      assert.strictEqual(liveSummary.published, 1);
      assert.strictEqual(loadGrowthQueue(qTmp)[0]?.status, "PUBLISHED");
    } finally {
      if (fs.existsSync(qTmp)) fs.unlinkSync(qTmp);
      if (fs.existsSync(cTmp)) fs.unlinkSync(cTmp);
      if (fs.existsSync(`${qTmp}.lock`)) fs.unlinkSync(`${qTmp}.lock`);
      if (fs.existsSync(`${cTmp}.lock`)) fs.unlinkSync(`${cTmp}.lock`);
    }
    console.log("  ✓ [5] Track A publishers (Dev.to, GitHub MD Gist, HF Dataset, Kaggle bundle) & queue CLI verified");
  } finally {
    globalThis.fetch = originalFetch;
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }

  console.log("==================================================================");
  console.log("🎉 ALL SEO / GEO / GROWTH TESTS PASSED!");
  console.log("==================================================================");
}

runSuite().catch((err) => {
  console.error("❌ Suite failed:", err);
  process.exit(1);
});
