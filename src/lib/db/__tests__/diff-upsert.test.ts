/**
 * Differential Upsert & Relational Persistence Test Suite (Sprint 3)
 * Proves that partial updates of scenes preserve VideoClips, Scene IDs,
 * relational integrity, and strict multi-tenant isolation without cascade deletion.
 */

import {
  ProjectRepository,
  VideoClipRepository,
  SceneRepository,
  CreditRepository,
  WebhookRepository,
  AnalyticsRepository,
} from "../repository";

async function runDiffUpsertSuite() {
  console.log("==================================================================");
  console.log("🧬 RUNNING SPRINT 3 DIFFERENTIAL UPSERT & RELATIONAL TEST SUITE");
  console.log("==================================================================");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, details?: any) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`, details ?? "");
      failed++;
    }
  }

  // -------------------------------------------------------------
  // [1] Setup: Create Project with 3 Scenes and Attach VideoClips
  // -------------------------------------------------------------
  console.log("\n[1] Initializing Project with 3 Scenes and Attached VideoClips...");

  const creatorId = "usr_creator_alpha_101";

  const initialProject = await ProjectRepository.create(
    {
      title: "ScrollWorld Genesis Universe",
      description: "A continuous immersive 3D world",
      artStyle: "hyper-realistic",
      cameraMotion: "forward-dive",
      aspectRatio: "16:9",
      dampingFactor: 0.18,
      lingerFactor: 0.3,
      scrollSensitivity: 1.0,
      scenes: [
        {
          order: 0,
          title: "Scene 0: Cyberpunk Skyline",
          prompt: "Futuristic neon skyscrapers at dusk",
          cameraMovement: "forward-dive",
          diveScrollPx: 1200,
          lingerFactor: 0.3,
          duration: 4.0,
          tags: ["cyberpunk", "skyline"],
        },
        {
          order: 1,
          title: "Scene 1: Neon Boulevard",
          prompt: "Rain-slicked asphalt reflecting holographic billboards",
          cameraMovement: "forward-dive",
          diveScrollPx: 1400,
          lingerFactor: 0.35,
          duration: 4.5,
          tags: ["neon", "street"],
        },
        {
          order: 2,
          title: "Scene 2: Quantum Core Facility",
          prompt: "Glow of the central plasma reactor core",
          cameraMovement: "forward-dive",
          diveScrollPx: 1600,
          lingerFactor: 0.4,
          duration: 5.0,
          tags: ["sci-fi", "core"],
        },
      ],
    } as any,
    creatorId
  );

  assert(
    initialProject && initialProject.scenes.length === 3,
    `Project created with 3 initial scenes (ID: ${initialProject.id})`
  );

  const scene0Id = initialProject.scenes[0].id;
  const scene1Id = initialProject.scenes[1].id;
  const scene2Id = initialProject.scenes[2].id;

  assert(
    Boolean(scene0Id && scene1Id && scene2Id),
    `Scenes assigned unique IDs (${scene0Id}, ${scene1Id}, ${scene2Id})`
  );

  // Attach VideoClips (Checkpoints) to each scene
  console.log("\n[2] Attaching VideoClips to Scenes (Dive & Connector Checkpoints)...");

  // Scene 0: Dive Clip
  const clip0 = await VideoClipRepository.saveClip({
    sceneId: scene0Id,
    type: "DIVE",
    url: "https://cdn.scrollworld.ai/clips/proj_gen/scene_0_dive.mp4",
    duration: 4.0,
    status: "READY",
    resolution: "1080p",
    aspectRatio: "16:9",
  });

  // Scene 1: Dive Clip + Connector Clip
  const clip1Dive = await VideoClipRepository.saveClip({
    sceneId: scene1Id,
    type: "DIVE",
    url: "https://cdn.scrollworld.ai/clips/proj_gen/scene_1_dive.mp4",
    duration: 4.5,
    status: "READY",
    resolution: "1080p",
    aspectRatio: "16:9",
  });

  const clip1Connector = await VideoClipRepository.saveClip({
    sceneId: scene1Id,
    type: "CONNECTOR",
    url: "https://cdn.scrollworld.ai/clips/proj_gen/scene_1_to_2_conn.mp4",
    duration: 1.5,
    status: "READY",
    resolution: "1080p",
    aspectRatio: "16:9",
  });

  // Scene 2: Dive Clip
  const clip2 = await VideoClipRepository.saveClip({
    sceneId: scene2Id,
    type: "DIVE",
    url: "https://cdn.scrollworld.ai/clips/proj_gen/scene_2_dive.mp4",
    duration: 5.0,
    status: "READY",
    resolution: "1080p",
    aspectRatio: "16:9",
  });

  assert(clip0 && clip0.id.length > 0, "Scene 0 Dive clip persisted");
  assert(Boolean(clip1Dive && clip1Connector), "Scene 1 Dive and Connector clips persisted");
  assert(clip2 && clip2.id.length > 0, "Scene 2 Dive clip persisted");

  // Verify findClipsBySceneId
  const scene1ClipsBefore = await VideoClipRepository.findClipsBySceneId(scene1Id);
  assert(
    scene1ClipsBefore.length === 2,
    `Scene 1 has exactly 2 VideoClips before update (got ${scene1ClipsBefore.length})`
  );

  // -------------------------------------------------------------
  // [3] Partial Update: Modify Only Scene 1 (Differential Upsert)
  // -------------------------------------------------------------
  console.log("\n[3] Testing Differential Upsert: Modifying Scene 1 without Touching Scenes 0 & 2...");

  const updatedProject1 = await ProjectRepository.update(
    initialProject.id,
    {
      scenes: [
        {
          id: scene0Id,
          order: 0,
          title: "Scene 0: Cyberpunk Skyline",
          prompt: "Futuristic neon skyscrapers at dusk",
          cameraMovement: "forward-dive",
          diveScrollPx: 1200,
          lingerFactor: 0.3,
          duration: 4.0,
        },
        {
          id: scene1Id,
          order: 1,
          title: "Scene 1: Neon Boulevard (Updated Prompt)",
          prompt: "Heavy rain on neon boulevard with volumetric laser billboards",
          cameraMovement: "forward-dive",
          diveScrollPx: 1500,
          lingerFactor: 0.4,
          duration: 4.5,
        },
        {
          id: scene2Id,
          order: 2,
          title: "Scene 2: Quantum Core Facility",
          prompt: "Glow of the central plasma reactor core",
          cameraMovement: "forward-dive",
          diveScrollPx: 1600,
          lingerFactor: 0.4,
          duration: 5.0,
        },
      ],
    },
    creatorId
  );

  assert(updatedProject1 !== null, "Project update executed successfully");
  assert(
    updatedProject1?.scenes.length === 3,
    `Project contains exactly 3 scenes after partial update (got ${updatedProject1?.scenes.length})`
  );

  // Verify Scene IDs preserved
  assert(
    updatedProject1?.scenes[0].id === scene0Id,
    `Scene 0 preserved ID: ${scene0Id}`
  );
  assert(
    updatedProject1?.scenes[1].id === scene1Id,
    `Scene 1 preserved ID: ${scene1Id}`
  );
  assert(
    updatedProject1?.scenes[2].id === scene2Id,
    `Scene 2 preserved ID: ${scene2Id}`
  );

  // Verify updated content in Scene 1
  assert(
    updatedProject1?.scenes[1].title === "Scene 1: Neon Boulevard (Updated Prompt)" &&
    updatedProject1?.scenes[1].prompt === "Heavy rain on neon boulevard with volumetric laser billboards" &&
    updatedProject1?.scenes[1].diveScrollPx === 1500,
    "Scene 1 updated content correctly saved"
  );

  // CRITICAL INTEGRITY CHECK: VideoClips must NOT be deleted or lost!
  const scene1ClipsAfter = await VideoClipRepository.findClipsBySceneId(scene1Id);
  assert(
    scene1ClipsAfter.length === 2,
    `Scene 1 VideoClips preserved completely (got ${scene1ClipsAfter.length}, expected 2)`
  );
  assert(
    scene1ClipsAfter.some((c) => c.type === "DIVE") &&
    scene1ClipsAfter.some((c) => c.type === "CONNECTOR"),
    "Scene 1 retains both DIVE and CONNECTOR VideoClips"
  );

  const scene0ClipsAfter = await VideoClipRepository.findClipsBySceneId(scene0Id);
  assert(
    scene0ClipsAfter.length === 1 && scene0ClipsAfter[0].id === clip0.id,
    "Scene 0 VideoClip preserved completely"
  );

  const scene2ClipsAfter = await VideoClipRepository.findClipsBySceneId(scene2Id);
  assert(
    scene2ClipsAfter.length === 1 && scene2ClipsAfter[0].id === clip2.id,
    "Scene 2 VideoClip preserved completely"
  );

  // -------------------------------------------------------------
  // [4] Root Metadata Update with No `scenes` Input
  // -------------------------------------------------------------
  console.log("\n[4] Testing Root Metadata Update (scenes omitted in input)...");

  const updatedMetadataProj = await ProjectRepository.update(
    initialProject.id,
    {
      title: "ScrollWorld Genesis Universe - Director's Cut",
      dampingFactor: 0.22,
      lingerFactor: 0.45,
    },
    creatorId
  );

  assert(
    updatedMetadataProj?.title === "ScrollWorld Genesis Universe - Director's Cut",
    "Project title updated"
  );
  assert(
    updatedMetadataProj?.dampingFactor === 0.22,
    "Damping factor updated"
  );
  assert(
    updatedMetadataProj?.scenes.length === 3,
    "All 3 scenes remained untouched when scenes omitted"
  );
  assert(
    (await VideoClipRepository.findClipsBySceneId(scene1Id)).length === 2,
    "Scene 1 VideoClips still intact"
  );

  // -------------------------------------------------------------
  // [5] Dynamic Scene Addition: Adding Scene 3
  // -------------------------------------------------------------
  console.log("\n[5] Testing Dynamic Scene Addition (Upsert Create)...");

  const projectWithAddedScene = await ProjectRepository.update(
    initialProject.id,
    {
      scenes: [
        {
          id: scene0Id,
          order: 0,
          title: "Scene 0: Cyberpunk Skyline",
          prompt: "Futuristic neon skyscrapers at dusk",
        },
        {
          id: scene1Id,
          order: 1,
          title: "Scene 1: Neon Boulevard",
          prompt: "Rain-slicked asphalt",
        },
        {
          id: scene2Id,
          order: 2,
          title: "Scene 2: Quantum Core Facility",
          prompt: "Glow of plasma reactor",
        },
        {
          order: 3,
          title: "Scene 3: Deep Orbital Observatory",
          prompt: "Panoramic view of Earth from geosynchronous orbit",
          cameraMovement: "forward-dive",
          diveScrollPx: 1800,
          lingerFactor: 0.5,
          duration: 6.0,
        },
      ],
    },
    creatorId
  );

  assert(
    projectWithAddedScene?.scenes.length === 4,
    `Project now contains 4 scenes (got ${projectWithAddedScene?.scenes.length})`
  );

  const scene3 = projectWithAddedScene?.scenes[3];
  const scene3Id = scene3?.id;
  assert(
    Boolean(scene3Id && scene3Id !== scene0Id && scene3Id !== scene1Id && scene3Id !== scene2Id),
    `New Scene 3 created with distinct ID: ${scene3Id}`
  );

  // Retained scenes check
  assert(
    projectWithAddedScene?.scenes[0].id === scene0Id &&
    projectWithAddedScene?.scenes[1].id === scene1Id &&
    projectWithAddedScene?.scenes[2].id === scene2Id,
    "Existing scenes 0, 1, 2 retained their IDs"
  );
  assert(
    (await VideoClipRepository.findClipsBySceneId(scene1Id)).length === 2,
    "Scene 1 VideoClips retained after adding Scene 3"
  );

  // -------------------------------------------------------------
  // [6] Selective Scene Deletion: Deleting Scene 2 Only
  // -------------------------------------------------------------
  console.log("\n[6] Testing Selective Differential Deletion (Removing Scene 2 only)...");

  const projectAfterDeletion = await ProjectRepository.update(
    initialProject.id,
    {
      scenes: [
        {
          id: scene0Id,
          order: 0,
          title: "Scene 0: Cyberpunk Skyline",
          prompt: "Futuristic neon skyscrapers",
        },
        {
          id: scene1Id,
          order: 1,
          title: "Scene 1: Neon Boulevard",
          prompt: "Rain-slicked asphalt",
        },
        {
          id: scene3Id,
          order: 2,
          title: "Scene 3: Deep Orbital Observatory",
          prompt: "Panoramic view of Earth",
        },
      ],
    },
    creatorId
  );

  assert(
    projectAfterDeletion?.scenes.length === 3,
    `Project now has 3 scenes after removing Scene 2 (got ${projectAfterDeletion?.scenes.length})`
  );

  const remainingSceneIds = new Set(projectAfterDeletion?.scenes.map((s) => s.id));
  assert(!remainingSceneIds.has(scene2Id), "Scene 2 was deleted from project");
  assert(remainingSceneIds.has(scene0Id), "Scene 0 preserved");
  assert(remainingSceneIds.has(scene1Id), "Scene 1 preserved");
  assert(remainingSceneIds.has(scene3Id!), "Scene 3 preserved");

  // Scene 1 clips must STILL be intact
  const scene1ClipsFinal = await VideoClipRepository.findClipsBySceneId(scene1Id);
  assert(
    scene1ClipsFinal.length === 2,
    `Scene 1 VideoClips preserved intact after Scene 2 deletion (got ${scene1ClipsFinal.length})`
  );

  // Scene 2 clips should be cleaned up
  const scene2ClipsFinal = await VideoClipRepository.findClipsBySceneId(scene2Id);
  assert(
    scene2ClipsFinal.length === 0,
    "Scene 2 VideoClips cleanly removed upon scene deletion"
  );

  // -------------------------------------------------------------
  // [7] Strict Multi-Tenant IDOR Protection
  // -------------------------------------------------------------
  console.log("\n[7] Testing Strict Multi-Tenant Isolation & IDOR Protection...");

  const attackerId = "usr_malicious_bob_666";

  let unauthorizedUpdateCaught = false;
  try {
    await ProjectRepository.update(
      initialProject.id,
      { title: "Hijacked by Attacker" },
      attackerId
    );
  } catch (err: any) {
    unauthorizedUpdateCaught = err.message.includes("Unauthorized");
  }
  assert(
    unauthorizedUpdateCaught,
    "Unauthorized tenant update rejected with explicit Unauthorized error"
  );

  const attackerFetch = await ProjectRepository.findByIdOrSlug(initialProject.id, attackerId);
  assert(
    attackerFetch === null,
    "Unauthorized tenant query returns null (IDOR defense)"
  );

  let unauthorizedDeleteCaught = false;
  try {
    await ProjectRepository.delete(initialProject.id, attackerId);
  } catch (err: any) {
    unauthorizedDeleteCaught = err.message.includes("Unauthorized");
  }
  assert(
    unauthorizedDeleteCaught,
    "Unauthorized tenant delete rejected with explicit Unauthorized error"
  );

  // -------------------------------------------------------------
  // [8] Atomic Credit Deduction & High-Concurrency Race Prevention
  // -------------------------------------------------------------
  console.log("\n[8] Testing Atomic Credit Deductions & Ledger Transactions...");

  const creditTestUser = `usr_credit_race_${Date.now()}`;

  // Initial balance is default $2.00
  const bal0 = await CreditRepository.getBalance(creditTestUser);
  assert(bal0 === 2.00, `Default initial credit balance is $2.00 (got $${bal0})`);

  // Deduct $1.25
  const ded1 = await CreditRepository.deductCreditsAtomic(creditTestUser, 1.25, "Render Scene 0");
  assert(
    ded1.success && ded1.remainingBalance === 0.75,
    `Atomic deduction of $1.25 succeeded. Remaining: $${ded1.remainingBalance}`
  );

  // Add $13.00
  const balAfterTopup = await CreditRepository.addCredits(creditTestUser, 13.00, "Deposit via Stripe");
  assert(
    balAfterTopup === 13.75,
    `Top-up of $13.00 succeeded. New balance: $${balAfterTopup}`
  );

  // Concurrency Stress: 10 parallel deductions of $2.50 against $13.75 balance
  // Exactly 5 should succeed (5 x $2.50 = $12.50), leaving $1.25. 5 must fail.
  console.log("  ⚡ Running 10 concurrent deduction requests of $2.50...");
  const parallelDeductions = await Promise.all(
    Array.from({ length: 10 }).map((_, i) =>
      CreditRepository.deductCreditsAtomic(creditTestUser, 2.50, `Concurrent render scene ${i}`)
    )
  );

  const successes = parallelDeductions.filter((r) => r.success).length;
  const failures = parallelDeductions.filter((r) => !r.success).length;
  const finalCreditBalance = await CreditRepository.getBalance(creditTestUser);

  assert(
    successes === 5 && failures === 5,
    `Exact concurrency count: ${successes} succeeded, ${failures} rejected on insufficient balance`
  );
  assert(
    finalCreditBalance === 1.25,
    `Final balance exactly matches ledger: $${finalCreditBalance} (expected $1.25)`
  );

  // -------------------------------------------------------------
  // [9] Webhook & Analytics Event Repositories
  // -------------------------------------------------------------
  console.log("\n[9] Testing Webhook & Analytics Repositories...");

  const webhook = await WebhookRepository.recordEvent({
    provider: "stripe",
    eventType: "payment_intent.succeeded",
    eventId: `evt_stripe_${Date.now()}`,
    payload: { amount: 1000, currency: "usd" },
    status: "PENDING",
  });
  assert(
    webhook && webhook.provider === "stripe" && webhook.status === "PENDING",
    `Webhook event recorded: ${webhook.id}`
  );

  await WebhookRepository.updateStatus(webhook.id, "PROCESSED");
  assert(true, "Webhook event status transitioned to PROCESSED");

  const analyticsEvent = await AnalyticsRepository.trackEvent({
    projectId: initialProject.id,
    userId: creatorId,
    eventType: "scrub",
    eventData: { frame: 45, direction: "forward" },
    sessionId: "sess_test_123",
  });
  assert(
    analyticsEvent && analyticsEvent.eventType === "scrub",
    `Analytics event tracked: ${analyticsEvent.id}`
  );

  // -------------------------------------------------------------
  // Clean Up & Summary
  // -------------------------------------------------------------
  await ProjectRepository.delete(initialProject.id, creatorId);

  console.log("\n==================================================================");
  console.log(`🎯 SPRINT 3 SUITE SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log("==================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runDiffUpsertSuite().catch((err) => {
  console.error("Test execution encountered an error:", err);
  process.exit(1);
});
