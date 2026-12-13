/**
 * Automated Verification Suite: Sellbird Outbound Skills + OrbitFlow Writing Gate
 */

import * as fs from "fs";
import * as path from "path";
import { loadAgentPrompt } from "../local-agent-server/src/gemini-client";
import {
  ALLOWED_OUTREACH_URL,
  composeOrbitFlowOutreach,
  validateColdEmailStyle,
} from "../local-agent-server/src/email-style-validator";
import { LocalAgentOrchestrator } from "../local-agent-server/src/orchestrator";

async function runTests() {
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, name: string, detail?: unknown) {
    if (condition) {
      console.log(`  PASS: ${name}`);
      passed++;
    } else {
      console.error(`  FAIL: ${name}`, detail ?? "");
      failed++;
    }
  }

  console.log("Running Outbound Sellbird Skills & Writing Gate tests...");

  // 1. Skills directory and dynamic injection into outbound-hunter
  const skillsDir = path.resolve(process.cwd(), "local-agent-server", "skills");
  for (const file of [
    "product_knowledge.md",
    "signal_playbook.md",
    "email_frameworks.md",
    "sales_methodology.md",
  ]) {
    assert(fs.existsSync(path.join(skillsDir, file)), `Skill file exists: ${file}`);
  }

  const prompt = loadAgentPrompt("outbound-hunter");
  assert(prompt.includes("EDITABLE OUTBOUND SKILLS"), "loadAgentPrompt injects skills for outbound-hunter");
  assert(prompt.includes(ALLOWED_OUTREACH_URL), "Injected prompt includes https://orbitflow.space");
  assert(prompt.includes("FACTS"), "Injected prompt includes FACTS anti-fabrication rule");

  // 2. Deterministic validator rejection tests
  const dashCheck = validateColdEmailStyle({
    subject: "vitrine da loja",
    body: "Maria, sua loja usa fotos paradas — veja https://orbitflow.space no celular. Faz sentido?",
    requireOrbitFlowLink: true,
  });
  assert(!dashCheck.valid && dashCheck.problems.some((p) => p.includes("dash")), "Rejects em-dash between words");

  const hypeCheck = validateColdEmailStyle({
    subject: "Vitrine Revolucionária",
    body: "Maria, sua loja é admirável! Veja https://evil-domain.com e pegue um protótipo gratuito. Faz sentido?",
    requireOrbitFlowLink: true,
  });
  assert(!hypeCheck.valid && hypeCheck.problems.length >= 3, "Rejects uppercase subject, exclamation, external domain, and banned prototype phrase");

  const selfOpenerCheck = validateColdEmailStyle({
    subject: "vitrine da loja",
    body: "Maria, Eu trabalho com tecnologia visual em https://orbitflow.space para marcas. Faz sentido?",
    requireOrbitFlowLink: true,
  });
  assert(!selfOpenerCheck.valid && selfOpenerCheck.problems.some((p) => p.includes("self-reference")), "Rejects self-referencing opening");

  // 3. Composer verification for BR and Global markets
  const brComposed = composeOrbitFlowOutreach({
    brandName: "Trousseau",
    decisionMaker: "Adriana & Romeu",
    country: "BR",
    detectedStack: "VTEX",
    hasVideo: true,
  });
  const brCheck = validateColdEmailStyle({
    subject: brComposed.subject,
    body: brComposed.body,
    prospectNames: ["Trousseau", "Adriana", "Romeu"],
    requireOrbitFlowLink: true,
  });
  assert(brCheck.valid, "Composed BR email passes validateColdEmailStyle", brCheck.problems);
  assert(brComposed.body.includes(ALLOWED_OUTREACH_URL), "Composed BR email includes https://orbitflow.space");

  const usComposed = composeOrbitFlowOutreach({
    brandName: "Monta Watches",
    decisionMaker: "Michael DiMartini",
    country: "US",
    detectedStack: "Shopify",
    has3d: true,
  });
  const usCheck = validateColdEmailStyle({
    subject: usComposed.subject,
    body: usComposed.body,
    prospectNames: ["Monta Watches", "Michael"],
    requireOrbitFlowLink: true,
  });
  assert(usCheck.valid, "Composed US email passes validateColdEmailStyle", usCheck.problems);
  assert(usComposed.body.includes(ALLOWED_OUTREACH_URL), "Composed US email includes https://orbitflow.space");

  // 4. Orchestrator end-to-end outbound lead evaluation (mock mode, PENDING approval)
  const orchestrator = new LocalAgentOrchestrator({ mockMode: true });
  const evalOut = await orchestrator.evaluateOutboundLead({
    prospectName: "Priscila Malagoni",
    brandName: "Soleah",
    country: "BR",
    userEmail: "contato@soleah.com.br",
    companyDomain: "soleah.com.br",
    evidenceUrl: "https://soleah.com.br",
    painDescription: "Loja Shopify exibe bolsas de couro apenas em fotos estáticas sem vídeo.",
    detectedStack: "Shopify",
    verifyHttp: false,
  });

  const payloadCheck = validateColdEmailStyle({
    subject: evalOut.approval.payloadJson.subject,
    body: evalOut.approval.payloadJson.body,
    prospectNames: ["Soleah", "Priscila"],
    requireOrbitFlowLink: true,
  });
  assert(evalOut.approval.payloadJson.status === "PENDING", "Orchestrator keeps status strictly PENDING");
  assert(payloadCheck.valid, "Orchestrator outbound proposal passes Sellbird writing gate", payloadCheck.problems);

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
