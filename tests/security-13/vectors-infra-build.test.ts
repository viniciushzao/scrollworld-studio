import * as crypto from "node:crypto";
import { Resolver } from "node:dns/promises";
import * as fs from "node:fs";
import * as path from "node:path";
import { auditClientEnvLeaks } from "@/lib/security/env";
import {
  configureSecurityTestEnv,
  recordCheck,
  SubcaseResult,
  summarizeVector,
  VectorSummary,
} from "./harness";

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function getDkimModulusBits(txtRecords: string[][]): number {
  const joined = txtRecords.map((parts) => parts.join("")).join(" ");
  const match = joined.match(/p=([A-Za-z0-9+/=]+)/);
  if (!match) return 0;
  try {
    const keyObj = crypto.createPublicKey({
      key: Buffer.from(match[1], "base64"),
      format: "der",
      type: "spki",
    });
    return keyObj.asymmetricKeyDetails?.modulusLength || 0;
  } catch {
    return 0;
  }
}

async function testVector10DnsEmailSpoofing(): Promise<VectorSummary> {
  const subcases: SubcaseResult[] = [];
  const resolver = new Resolver();
  resolver.setServers(["1.1.1.1", "8.8.8.8"]);

  // 10.1 SPF strict -all check
  let spfRecord = "";
  let spfStrict = false;
  try {
    const txts = await resolver.resolveTxt("orbitflow.space");
    const candidates = txts.map((parts) => parts.join("")).filter((v) => v.toLowerCase().startsWith("v=spf1"));
    spfRecord = candidates[0] || "MISSING";
    spfStrict = candidates.length === 1 && /\s-all$/i.test(spfRecord.trim());
  } catch (err: unknown) {
    spfRecord = `DNS_ERR:${err instanceof Error ? err.message : String(err)}`;
  }
  subcases.push(
    recordCheck(10, "1", "SPF policy enforces strict fail (-all) on orbitflow.space", spfStrict, "Single v=spf1 ending with -all", spfRecord)
  );

  // 10.2 DKIM Brevo selectors >= 2048-bit RSA
  const selectors = ["brevo1._domainkey.orbitflow.space", "brevo2._domainkey.orbitflow.space"];
  const keyBits: Record<string, number> = {};
  for (const host of selectors) {
    try {
      const txts = await resolver.resolveTxt(host);
      keyBits[host] = getDkimModulusBits(txts);
    } catch {
      keyBits[host] = 0;
    }
  }
  const dkimStrong = Object.values(keyBits).every((bits) => bits >= 2048);
  subcases.push(
    recordCheck(
      10,
      "2",
      "DKIM RSA keys >= 2048 bits for brevo1 & brevo2 selectors",
      dkimStrong,
      "Both selectors >= 2048 bits",
      `brevo1=${keyBits[selectors[0]]}bit, brevo2=${keyBits[selectors[1]]}bit`
    )
  );

  // 10.3 DMARC quarantine/reject check
  let dmarcRecord = "";
  let dmarcEnforced = false;
  try {
    const dmarcTxts = await resolver.resolveTxt("_dmarc.orbitflow.space");
    dmarcRecord = dmarcTxts.map((p) => p.join("")).find((v) => v.toUpperCase().startsWith("V=DMARC1")) || "MISSING";
    dmarcEnforced = /;\s*p=(quarantine|reject)\b/i.test(dmarcRecord);
  } catch (err: unknown) {
    dmarcRecord = `DNS_ERR:${err instanceof Error ? err.message : String(err)}`;
  }
  subcases.push(
    recordCheck(10, "3", "DMARC enforces quarantine or reject policy", dmarcEnforced, "v=DMARC1 with p=quarantine or p=reject", dmarcRecord)
  );

  return summarizeVector(10, "DNS Email Spoofing Defense", subcases);
}

async function testVector11ExposedSourceMaps(): Promise<VectorSummary> {
  const subcases: SubcaseResult[] = [];

  // 11.1 Client env leak audit + next.config.ts source maps check
  const envAudit = auditClientEnvLeaks();
  const nextConfigRaw = fs.readFileSync(path.resolve(process.cwd(), "next.config.ts"), "utf8");
  const sourceMapsDisabled = !/productionBrowserSourceMaps\s*:\s*true/.test(nextConfigRaw);
  subcases.push(
    recordCheck(
      11,
      "1",
      "Client env exposure audit & productionBrowserSourceMaps disabled",
      envAudit.safe && sourceMapsDisabled,
      "auditClientEnvLeaks.safe=true and productionBrowserSourceMaps!=true",
      `safe=${envAudit.safe}, leaked=[${envAudit.leakedKeys.join(",")}], sourceMapsDisabled=${sourceMapsDisabled}`
    )
  );

  // 11.2 Local production build/public artifact hygiene scan (skip next dev HMR cache when .next/BUILD_ID is absent)
  const buildIdPath = path.resolve(process.cwd(), ".next", "BUILD_ID");
  const isProdBuildPresent =
    fs.existsSync(buildIdPath) &&
    fs.readFileSync(buildIdPath, "utf8").trim() !== "development";
  const staticFiles = isProdBuildPresent
    ? walkFiles(path.resolve(process.cwd(), ".next", "static"))
    : [];
  const publicFiles = walkFiles(path.resolve(process.cwd(), "public"));
  const allArtifacts = [...staticFiles, ...publicFiles];
  const mapFiles = allArtifacts.filter((f) => f.endsWith(".map"));
  const jsFiles = allArtifacts.filter((f) => f.endsWith(".js"));
  const leakedSourceMapDirectives = jsFiles.filter((f) => fs.readFileSync(f, "utf8").includes("sourceMappingURL="));
  const forbiddenSecrets = ["STRIPE_SECRET_KEY", "BREVO_API_KEY", "DATABASE_URL", "OTP_SECRET"];
  const leakedSecretsInJs = jsFiles.filter((f) => {
    const content = fs.readFileSync(f, "utf8");
    return forbiddenSecrets.some((s) => content.includes(s));
  });
  subcases.push(
    recordCheck(
      11,
      "2",
      "Local build/public assets contain 0 .map files and 0 sourceMappingURL directives",
      mapFiles.length === 0 && leakedSourceMapDirectives.length === 0 && leakedSecretsInJs.length === 0,
      "0 .map files, 0 sourceMappingURL comments, 0 server secret names",
      `scannedJs=${jsFiles.length}, mapFiles=${mapFiles.length}, sourceMapComments=${leakedSourceMapDirectives.length}, secretRefs=${leakedSecretsInJs.length}`
    )
  );

  // 11.3 Live production HTTP source-map probe
  const targetBase = (process.env.SECURITY_TARGET_URL || "https://orbitflow.space").replace(/\/+$/, "");
  let probeOk = false;
  let probeObserved = "";
  try {
    const homeRes = await fetch(`${targetBase}/`, { signal: AbortSignal.timeout(10000) });
    const html = await homeRes.text();
    const chunkMatch = html.match(/\/_next\/static\/chunks\/[^"'\\\s]+\.js/);
    if (!chunkMatch) {
      probeObserved = `No chunk script found in ${targetBase} HTML (HTTP ${homeRes.status})`;
    } else {
      const chunkUrl = `${targetBase}${chunkMatch[0]}`;
      const [jsRes, mapRes] = await Promise.all([
        fetch(chunkUrl, { signal: AbortSignal.timeout(10000) }),
        fetch(`${chunkUrl}.map`, { signal: AbortSignal.timeout(10000) }),
      ]);
      const jsText = await jsRes.text();
      const hasSourceMapComment = jsText.includes("sourceMappingURL=");
      const mapBlocked = mapRes.status === 404 || mapRes.status === 403;
      probeOk = jsRes.status === 200 && !hasSourceMapComment && mapBlocked;
      probeObserved = `chunk=${chunkMatch[0]} jsHttp=${jsRes.status}, hasComment=${hasSourceMapComment}, mapHttp=${mapRes.status}`;
    }
  } catch (err: unknown) {
    probeObserved = `Probe error: ${err instanceof Error ? err.message : String(err)}`;
  }
  subcases.push(
    recordCheck(11, "3", `Live bundle & .js.map probe on ${targetBase}`, probeOk, "Chunk HTTP 200 without sourceMappingURL and .map HTTP 404/403", probeObserved)
  );

  return summarizeVector(11, "Exposed Source Maps & Bundle Hygiene", subcases);
}

export async function runInfraBuildVectors(): Promise<VectorSummary[]> {
  configureSecurityTestEnv();
  return [
    await testVector10DnsEmailSpoofing(),
    await testVector11ExposedSourceMaps(),
  ];
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("/vectors-infra-build.test.ts")) {
  runInfraBuildVectors().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
