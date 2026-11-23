import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import { buildZipArchive, computeCrc32 } from "../zip-builder";
import {
  buildS26CodeSnippets,
  S26_MEDIA_ASSETS,
  STARTER_KIT_ZIP_FILENAME,
} from "../../showcase/s26-code-snippets";

const ZIP_PATH = path.resolve(
  process.cwd(),
  "public",
  "downloads",
  STARTER_KIT_ZIP_FILENAME
);

function listZipEntries(zipBuf: Buffer): Array<{
  name: string;
  method: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}> {
  // Locate End of Central Directory (EOCD)
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= Math.max(0, zipBuf.length - 65558); i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  assert.notEqual(eocdOffset, -1, "EOCD signature missing");

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = zipBuf.readUInt32LE(eocdOffset + 16);

  const items = [];
  let cursor = centralDirOffset;
  for (let i = 0; i < totalEntries; i++) {
    assert.equal(zipBuf.readUInt32LE(cursor), 0x02014b50, "Central directory signature mismatch");
    const method = zipBuf.readUInt16LE(cursor + 10);
    const crc32 = zipBuf.readUInt32LE(cursor + 16);
    const compressedSize = zipBuf.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuf.readUInt32LE(cursor + 24);
    const nameLen = zipBuf.readUInt16LE(cursor + 28);
    const extraLen = zipBuf.readUInt16LE(cursor + 30);
    const commentLen = zipBuf.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBuf.readUInt32LE(cursor + 42);
    const name = zipBuf.toString("utf8", cursor + 46, cursor + 46 + nameLen);
    items.push({ name, method, crc32, compressedSize, uncompressedSize, localHeaderOffset });
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  return items;
}

function readZipEntryPayload(
  zipBuf: Buffer,
  entry: ReturnType<typeof listZipEntries>[number]
): Buffer {
  const lh = entry.localHeaderOffset;
  assert.equal(zipBuf.readUInt32LE(lh), 0x04034b50, "Local header signature mismatch");
  const nameLen = zipBuf.readUInt16LE(lh + 26);
  const extraLen = zipBuf.readUInt16LE(lh + 28);
  const dataStart = lh + 30 + nameLen + extraLen;
  const compressed = zipBuf.subarray(dataStart, dataStart + entry.compressedSize);
  const raw = entry.method === 8 ? inflateRawSync(compressed) : Buffer.from(compressed);
  assert.equal(raw.length, entry.uncompressedSize, `Uncompressed size mismatch for ${entry.name}`);
  assert.equal(computeCrc32(raw), entry.crc32, `CRC32 mismatch for ${entry.name}`);
  return raw;
}

console.log("Running Starter Kit ZIP & Snippets Test Suite...");

// 1. Verify buildZipArchive roundtrip on synthetic text + binary data
const testText = "ScrollWorld Starter Kit Roundtrip Check ".repeat(12);
const testArchive = buildZipArchive([
  { path: "README.md", data: testText },
  { path: "01-media/blob.bin", data: Buffer.from([1, 2, 3, 4, 5]), storeOnly: true },
]);
const parsedTestEntries = listZipEntries(testArchive);
assert.equal(parsedTestEntries.length, 2);
assert.equal(readZipEntryPayload(testArchive, parsedTestEntries[0]).toString("utf8"), testText);
assert.deepEqual(
  Array.from(readZipEntryPayload(testArchive, parsedTestEntries[1])),
  [1, 2, 3, 4, 5]
);
console.log("  PASS: buildZipArchive roundtrip & CRC32 validation");

// 2. Verify generated public starter kit archive exists and contains clean paths
assert.ok(fs.existsSync(ZIP_PATH), `Starter kit ZIP missing at ${ZIP_PATH}`);
const zipBytes = fs.readFileSync(ZIP_PATH);
const kitEntries = listZipEntries(zipBytes);
const kitPaths = new Set(kitEntries.map((e) => e.name));

const expectedPaths = [
  "README.md",
  "AI_AGENT_GUIDE.md",
  "01-media/samsung_s26_desktop_gop8.mp4",
  "01-media/samsung_s26_mobile_gop4.mp4",
  "01-media/samsung_s26_scene1_start.png",
  "02-engine/scroll-world.js",
  "02-engine/frame-interpolator.ts",
  "02-engine/landing-preload.ts",
  "02-engine/scrub-seek-controller.ts",
  "02-engine/use-scroll-scrub-video.ts",
  "03-examples/html-standalone/index.html",
  "03-examples/web-component/index.html",
  "03-examples/react-nextjs/GalaxyS26ScrollShowcase.tsx",
  "03-examples/shopify-webflow/embed.html",
];

for (const expected of expectedPaths) {
  assert.ok(kitPaths.has(expected), `Missing ZIP entry: ${expected}`);
}
for (const entry of kitEntries) {
  assert.ok(!entry.name.includes(" "), `ZIP entry must not contain spaces: ${entry.name}`);
  const payload = readZipEntryPayload(zipBytes, entry);
  if (entry.name.endsWith(".png")) {
    assert.equal(payload.subarray(0, 4).toString("hex"), "89504e47", "Valid PNG signature");
  }
  if (entry.name.endsWith(".mp4")) {
    assert.equal(payload.subarray(4, 8).toString("ascii"), "ftyp", "Valid MP4 ftyp box");
  }
}
console.log(`  PASS: All ${expectedPaths.length} ZIP entries verified (CRC32, no spaces, valid media headers)`);

// 3. Verify live origin snippets contain real origin URLs and zero fake packages
const localSnippets = buildS26CodeSnippets("http://localhost:3000");
assert.ok(localSnippets.webComponent.includes("http://localhost:3000/embed/scroll-world.js"));
assert.ok(localSnippets.webComponent.includes("http://localhost:3000/generated/samsung_s26_desktop_gop8.mp4"));
assert.ok(localSnippets.webComponent.includes("http://localhost:3000/generated/samsung_s26_mobile_gop4.mp4"));
assert.ok(localSnippets.reactNext.includes("URL.createObjectURL"));
assert.ok(!localSnippets.reactNext.includes("@scrollworld/react"));
assert.ok(localSnippets.shopifyWebflow.includes("http://localhost:3000/generated/samsung_s26_desktop_gop8.mp4"));
assert.ok(localSnippets.standaloneHtml.includes("http://localhost:3000/generated/samsung_s26_mobile_gop4.mp4"));

for (const asset of S26_MEDIA_ASSETS) {
  const fullPath = path.join(process.cwd(), "public", asset.href.replace(/^\/+/, ""));
  assert.ok(fs.existsSync(fullPath), `Download asset missing on disk: ${fullPath}`);
}
console.log("  PASS: Snippets & individual download assets verified");
