import assert from "node:assert";
import { generateTrackAContentDrafts } from "../local-agent-server/src/growth/track-a-content-factory";
import { validateAntiBanCompliance } from "../local-agent-server/src/growth/anti-ban-guard";
import { validatePublishInputs } from "../local-agent-server/src/growth/publishers/publisher-utils";
import { publishGrowthDirectlyFromServer } from "../src/lib/growth/direct-publishers";

async function runSuite(): Promise<void> {
  console.log("🚀 RUNNING 30-TOPIC TRACK A FACTORY & DIRECT PUBLISHER SUITE");

  const drafts = generateTrackAContentDrafts(30, "https://orbitflow.space");
  assert.strictEqual(drafts.length, 30, `Expected 30 valid Track A drafts, got ${drafts.length}`);

  const externalIds = new Set(drafts.map((d) => d.opportunity.externalId));
  assert.strictEqual(externalIds.size, 30, "All 30 externalIds must be unique");

  const channelCounts = { DEVTO: 0, GITHUB: 0, HUGGING_FACE: 0, KAGGLE: 0 };
  for (const draft of drafts) {
    const ch = draft.opportunity.channel as keyof typeof channelCounts;
    channelCounts[ch] += 1;
    assert.strictEqual(draft.status, "PENDING_APPROVAL");
    assert.strictEqual(validateAntiBanCompliance(draft.bodyText, draft.opportunity.channel, 0).allowed, true);
    assert.strictEqual(validatePublishInputs(draft), null);
  }
  assert.strictEqual(channelCounts.DEVTO, 9);
  assert.strictEqual(channelCounts.GITHUB, 9);
  assert.strictEqual(channelCounts.HUGGING_FACE, 6);
  assert.strictEqual(channelCounts.KAGGLE, 6);
  console.log("  ✓ [1] All 30 Track A drafts (9 DEVTO, 9 GITHUB, 6 HF, 6 KAGGLE) passed anti-ban & safety checks");

  const unsafeRes = await publishGrowthDirectlyFromServer({
    id: "test_unsafe",
    channel: "DEVTO",
    title: "Leaked sk-secret1234567890",
    bodyText: drafts[0].bodyText,
    utmUrl: drafts[0].utmUrl,
  });
  assert.strictEqual(unsafeRes.success, false);

  const kaggleFallback = await publishGrowthDirectlyFromServer({
    id: "test_kaggle",
    channel: "KAGGLE",
    title: drafts[8].opportunity.title,
    bodyText: drafts[8].bodyText,
    utmUrl: drafts[8].utmUrl,
  });
  assert.strictEqual(kaggleFallback.success, false);
  assert.strictEqual(kaggleFallback.requiresLocalSync, true);
  console.log("  ✓ [2] Direct publisher blocks secret leaks and routes KAGGLE to local sync");
  console.log("🎉 TRACK A FACTORY & DIRECT PUBLISHER TESTS PASSED!");
}

runSuite().catch((err) => {
  console.error("❌ Track A suite failed:", err);
  process.exit(1);
});
