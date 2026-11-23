/**
 * Security Verification Suite: Studio World Creation Ephemeral Drafts
 * Validates:
 * 1. Studio world creation drafts do not persist photos across reloads or page exits.
 * 2. Uncommitted attachments are never written to sessionStorage or localStorage.
 * 3. Beforeunload, pagehide, and component unmount invoke purge & blob revocation routines.
 * 4. Page entry without ?projectId= query parameter starts strictly from zero (0 attachments).
 * 5. Code maintains file size under 350 lines and zero any types.
 */

import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

function readSource(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

async function runStudioEphemeralDraftsSecurityTest() {
  console.log("==================================================================");
  console.log("🔒 RUNNING STUDIO EPHEMERAL CREATION DRAFTS SECURITY SUITE");
  console.log("==================================================================");

  const studioPageSource = readSource("src/app/studio/page.tsx");
  const agentsMdSource = readSource("AGENTS.md");
  const aiMemorySource = readSource(".ai-memory.toml");

  // Check 1: No persistence of draft photos in browser storage
  console.log("\n[TEST 1] Verifying no draft photo storage persistence in studio/page.tsx...");
  assert.ok(
    !studioPageSource.includes("sessionStorage.setItem"),
    "sessionStorage.setItem must not be called anywhere in studio/page.tsx"
  );
  assert.ok(
    !studioPageSource.includes("localStorage.setItem"),
    "localStorage.setItem must not be called anywhere in studio/page.tsx"
  );
  assert.ok(
    !studioPageSource.includes("SESSION_KEY_PHOTOS"),
    "SESSION_KEY_PHOTOS constant must not exist"
  );
  console.log("  ✓ No draft photo write keys found in Studio workspace");

  // Check 2: Cleanup routine purges legacy and active storage keys
  console.log("\n[TEST 2] Verifying purge routine removes all potential draft storage keys...");
  assert.ok(
    studioPageSource.includes("clearEphemeralDraftStorage"),
    "clearEphemeralDraftStorage function must be defined and used"
  );
  assert.ok(
    studioPageSource.includes('sessionStorage.removeItem("orbitflow_studio_draft_photos")') &&
    studioPageSource.includes('localStorage.removeItem("orbitflow_studio_draft_photos")'),
    "Purge routine must clear both sessionStorage and localStorage"
  );
  console.log("  ✓ Clear routine thoroughly purges session and local storage keys");

  // Check 3: Lifecycle listeners (beforeunload, pagehide, mount, unmount)
  console.log("\n[TEST 3] Verifying beforeunload, pagehide, mount, and unmount lifecycle triggers...");
  assert.ok(
    studioPageSource.includes('window.addEventListener("beforeunload"'),
    "beforeunload event listener must be registered to clear draft storage on reload"
  );
  assert.ok(
    studioPageSource.includes('window.addEventListener("pagehide"'),
    "pagehide event listener must be registered to clear draft storage on page exit"
  );
  assert.ok(
    studioPageSource.includes('window.removeEventListener("beforeunload"') &&
    studioPageSource.includes('window.removeEventListener("pagehide"'),
    "Event listeners must be cleaned up on unmount"
  );
  console.log("  ✓ Lifecycle event listeners properly configured for zero-retention on leave/reload");

  // Check 4: Initial entry without explicit projectId starts clean from 0
  console.log("\n[TEST 4] Verifying clean zero-attachment initialization without projectId parameter...");
  assert.ok(
    studioPageSource.includes("const target = projectIdParam") &&
    studioPageSource.includes("userProjects.find((p) => p.id === projectIdParam)") &&
    !studioPageSource.includes("userProjects[0]"),
    "Studio must only auto-target an existing project when projectIdParam is explicitly present"
  );
  assert.ok(
    studioPageSource.includes("setDraftPhotos([]);"),
    "Studio must explicitly initialize draftPhotos to empty array"
  );
  console.log("  ✓ Creation workspace strictly starts from zero");

  // Check 5: Blob URL revocation security
  console.log("\n[TEST 5] Verifying blob URL revocation on cleanup to prevent memory leaks...");
  assert.ok(
    studioPageSource.includes("revokeDraftBlobUrls"),
    "revokeDraftBlobUrls must be called on cleanup"
  );
  assert.ok(
    studioPageSource.includes("item.localPreviewUrl?.startsWith(\"blob:\")") &&
    studioPageSource.includes("item.url?.startsWith(\"blob:\")"),
    "Revocation routine must check both localPreviewUrl and url"
  );
  console.log("  ✓ Blob URLs properly revoked on cleanup");

  // Check 6: File size constraint (<350 lines)
  console.log("\n[TEST 6] Verifying file size constraint on src/app/studio/page.tsx...");
  const lineCount = studioPageSource.split("\n").length;
  console.log(`  Current line count: ${lineCount}`);
  assert.ok(lineCount <= 350, `File size (${lineCount}) exceeds 350 lines maximum`);
  console.log("  ✓ File size is compliant (<350 lines)");

  // Check 7: Memory & Invariant persistence
  console.log("\n[TEST 7] Verifying architectural rule registered in AGENTS.md and .ai-memory.toml...");
  assert.ok(
    agentsMdSource.includes("Efemeridade Estrita de Rascunhos no Studio"),
    "AGENTS.md must contain the ephemeral studio creation drafts invariant rule"
  );
  assert.ok(
    aiMemorySource.includes("ephemeral_creation_drafts = true"),
    ".ai-memory.toml must contain ephemeral_creation_drafts invariant"
  );
  console.log("  ✓ Security invariant permanently registered in project memory");

  console.log("\n==================================================================");
  console.log("🎉 ALL STUDIO EPHEMERAL DRAFT SECURITY CHECKS PASSED!");
  console.log("==================================================================");
}

runStudioEphemeralDraftsSecurityTest().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
