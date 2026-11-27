import { configureSecurityTestEnv, sanitizeAllState, VectorSummary } from "./harness";
import { runAccessBillingVectors } from "./vectors-access-billing.test";
import { runAuthIdentityVectors } from "./vectors-auth-identity.test";
import { runDataAiStorageVectors } from "./vectors-data-ai-storage.test";
import { runInfraBuildVectors } from "./vectors-infra-build.test";

type SuiteMode = "strict" | "audit";

function parseArgs(): { mode: SuiteMode; suite: string | null } {
  const args = process.argv.slice(2);
  let mode: SuiteMode = "strict";
  let suite: string | null = null;
  for (const arg of args) {
    if (arg === "--mode=audit") mode = "audit";
    if (arg === "--mode=strict") mode = "strict";
    if (arg.startsWith("--suite=")) suite = arg.slice("--suite=".length).trim().toLowerCase();
  }
  return { mode, suite };
}

function pad(text: string, width: number): string {
  return text.length >= width ? text.slice(0, width) : text + " ".repeat(width - text.length);
}

async function main(): Promise<void> {
  const { mode, suite } = parseArgs();
  configureSecurityTestEnv();

  console.log("==================================================================");
  console.log(`ORBITFLOW SECURITY SUITE (13 VECTORS AAA-S) | MODE=${mode.toUpperCase()}`);
  console.log("==================================================================");

  const results: VectorSummary[] = [];

  if (!suite || suite === "auth") {
    console.log("\n--- Group 1: Auth, Identity & Session (Vectors 1, 3, 5, 6) ---");
    results.push(...(await runAuthIdentityVectors()));
  }
  if (!suite || suite === "access" || suite === "billing") {
    console.log("\n--- Group 2: Authorization, Billing & Client Integrity (Vectors 2, 4, 9) ---");
    results.push(...(await runAccessBillingVectors()));
  }
  if (!suite || suite === "data" || suite === "storage") {
    console.log("\n--- Group 3: AI Isolation, Deletion, Opacity & R2 ACL (Vectors 7, 8, 12, 13) ---");
    results.push(...(await runDataAiStorageVectors()));
  }
  if (!suite || suite === "infra" || suite === "build") {
    console.log("\n--- Group 4: DNS Anti-Spoofing & Build Hygiene (Vectors 10, 11) ---");
    results.push(...(await runInfraBuildVectors()));
  }

  sanitizeAllState();
  results.sort((a, b) => a.vectorId - b.vectorId);

  console.log("\n==================================================================");
  console.log("CONSOLIDATED 13-VECTOR REPORT");
  console.log("==================================================================");
  console.log(`${pad("#", 4)} ${pad("Vector", 36)} ${pad("Pass", 6)} ${pad("Fail", 6)} Status`);
  console.log("-".repeat(66));

  let totalSubcases = 0;
  let totalPassed = 0;
  let totalFailed = 0;
  let greenVectors = 0;
  let redVectors = 0;

  for (const v of results) {
    totalSubcases += v.subcases.length;
    totalPassed += v.passedCount;
    totalFailed += v.failedCount;
    const status = v.failedCount === 0 ? "PASS" : mode === "audit" ? "WARN (RED)" : "FAIL (RED)";
    if (v.failedCount === 0) greenVectors++;
    else redVectors++;
    console.log(
      `${pad(String(v.vectorId), 4)} ${pad(v.name, 36)} ${pad(String(v.passedCount), 6)} ${pad(String(v.failedCount), 6)} ${status}`
    );
  }

  console.log("-".repeat(66));
  console.log(
    `Vectors: ${results.length} total | ${greenVectors} GREEN | ${redVectors} RED | Subcases: ${totalPassed}/${totalSubcases} PASS (${totalFailed} FAIL)`
  );

  if (totalFailed > 0) {
    console.log("\n--- RED Findings Details ---");
    for (const v of results) {
      for (const s of v.subcases) {
        if (!s.passed) {
          console.log(`  * V${v.vectorId}.${s.subcaseId} (${s.title})`);
          console.log(`    Expected: ${s.expected}`);
          console.log(`    Observed: ${s.observed}`);
        }
      }
    }
  }
  process.exit(mode === "strict" && totalFailed > 0 ? 1 : 0);
}

main().catch((err: unknown) => {
  console.error("[run-all] Fatal execution error:", err);
  process.exit(1);
});
