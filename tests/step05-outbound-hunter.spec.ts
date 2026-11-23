/**
 * Automated Test Suite: Step 05 - Outbound Hunter Agent
 * Validates ICP qualification, public evidence tracking, and strict PENDING approval enforcement.
 */

import assert from "node:assert/strict";
import { LocalAgentOrchestrator } from "../local-agent-server/src/orchestrator";
import { GeminiClient, AGENT_THINKING_LEVELS } from "../local-agent-server/src/gemini-client";

async function runStep05Tests() {
  console.log("==================================================");
  console.log("🏹 STEP 05 TEST SUITE: OUTBOUND HUNTER AGENT");
  console.log("==================================================");

  // [1] Verify Thinking Level configuration
  console.log("\n[1] Testing Thinking Level Configuration...");
  assert.equal(
    AGENT_THINKING_LEVELS["outbound-hunter"],
    "medium",
    "outbound-hunter must be configured with thinking_level: 'medium'"
  );
  console.log("  ✅ PASS: outbound-hunter thinking_level is strictly 'medium'");

  // [2] Test Gemini client mock generation for outbound-hunter
  console.log("\n[2] Testing Outbound Hunter Qualification Generation...");
  const client = new GeminiClient({ mockMode: true });
  const result = await client.generate({
    agentName: "outbound-hunter",
    prompt: "Evaluate Shopify merchant complaint about 3D loading speeds",
    context: {
      prospectName: "Luxury Watch Founder",
      userEmail: "founder@luxuryhorology.com",
      companyDomain: "luxuryhorology.com",
      evidenceUrl: "https://community.shopify.com/c/technical-q-a/slow-3d-model/td-p/12345",
    },
  });

  assert.equal(result.agentName, "outbound-hunter");
  assert.equal(result.thinkingLevel, "medium");
  assert.equal(result.status, "AWAITING_APPROVAL", "Status must be AWAITING_APPROVAL");
  assert.equal(result.outputPayloadJson.actionType, "OUTBOUND_PROPOSAL");
  assert.equal(result.outputPayloadJson.status, "PENDING", "Proposal must be PENDING");
  assert.ok(result.outputPayloadJson.qualificationScore >= 65, "Qualification score must meet minimum threshold");
  assert.ok(result.outputPayloadJson.evidenceUrl.includes("shopify.com"), "Must retain evidence URL");
  console.log(`  ✅ PASS: Generated qualified lead with score ${result.outputPayloadJson.qualificationScore} pts and status PENDING`);

  // [3] Test Orchestrator evaluateOutboundLead method
  console.log("\n[3] Testing Orchestrator Outbound Evaluation Workflow...");
  const orchestrator = new LocalAgentOrchestrator({ mockMode: true });
  const evaluation = await orchestrator.evaluateOutboundLead({
    prospectName: "Head of E-commerce",
    userEmail: "ecommerce@audiophile-sound.com",
    companyDomain: "audiophile-sound.com",
    evidenceUrl: "https://www.reddit.com/r/shopify/comments/slow_product_page_threejs",
    painDescription: "Three.js headphone 3D model takes 12 seconds to load on mobile Safari.",
    detectedStack: "Shopify Plus",
  });

  assert.ok(evaluation.approval);
  assert.equal(evaluation.approval.agentName, "outbound-hunter");
  assert.equal(evaluation.approval.actionType, "OUTBOUND_PROPOSAL");
  assert.equal(evaluation.approval.payloadJson.status, "PENDING", "Must hold PENDING status");
  assert.equal(evaluation.approval.payloadJson.to, "ecommerce@audiophile-sound.com");
  assert.equal(
    evaluation.approval.payloadJson.evidenceUrl,
    "https://www.reddit.com/r/shopify/comments/slow_product_page_threejs"
  );
  assert.ok(evaluation.approval.title.includes("Outbound Opportunity"));
  console.log("  ✅ PASS: Orchestrator created PENDING approval proposal with exact evidence URL");

  console.log("\n==================================================");
  console.log("🎯 ALL OUTBOUND HUNTER TESTS PASSED: 3/3 PASSED");
  console.log("==================================================");
}

runStep05Tests().catch((err) => {
  console.error("❌ Test suite failed:", err);
  process.exit(1);
});
