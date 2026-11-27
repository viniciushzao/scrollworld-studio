import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { NextRequest } from "next/server";
import sharp from "sharp";
import { GET as uploadGet, POST as uploadPost, PUT as uploadPut } from "@/app/api/upload/route";
import { createAuthToken } from "@/lib/security/auth";
import {
  extractDimensionsFromBuffer,
  reencodeAndStripExif,
  scanForMaliciousPolyglots,
} from "@/lib/security/image-guardrails";
import { CloudflareR2Client } from "@/lib/storage/r2";
import { ProjectRepository } from "@/lib/db/project-repository";
import { checkLocalFallbackExists, deleteLocalFallbackAsset } from "@/lib/storage/r2-local-fallback";
import { config as middlewareConfig, middleware } from "@/middleware";
import nextConfig from "../../../../next.config";

interface HeaderItem {
  key: string;
  value: string;
}

interface HeaderRule {
  source: string;
  headers: HeaderItem[];
}

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, details?: unknown): void {
  if (condition) {
    console.log(`  PASS: ${testName}`);
    passed++;
  } else {
    console.error(`  FAIL: ${testName}`, details ?? "");
    failed++;
  }
}

function buildPaddedJpegWithMarkers(width: number, height: number): Buffer {
  const sofPayload = Buffer.alloc(17);
  sofPayload.writeUInt16BE(17, 0);
  sofPayload[2] = 8;
  sofPayload.writeUInt16BE(height, 3);
  sofPayload.writeUInt16BE(width, 5);
  sofPayload[7] = 3;
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    Buffer.from([0xff, 0xff, 0xff, 0xe1, 0x00, 0x06, 0x45, 0x78, 0x69, 0x66]),
    Buffer.from([0xff, 0xd0, 0xff, 0xd8, 0xff, 0x01, 0xff, 0x00]),
    Buffer.from([0xff, 0xff, 0xc0]),
    sofPayload,
    Buffer.from([0xff, 0xd9]),
  ]);
}

async function runTests(): Promise<void> {
  console.log("=== UPLOAD, PREVIEW, GUARDRAILS & CSP TEST SUITE ===");

  const envBackup = {
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_PUBLIC_DOMAIN: process.env.R2_PUBLIC_DOMAIN,
    R2_PUBLIC_URL: process.env.R2_PUBLIC_URL,
    NODE_ENV: process.env.NODE_ENV,
    APP_URL: process.env.APP_URL,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  };
  const createdPaths: string[] = [];
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sw-r2-test-"));

  try {
    const aliceToken = await createAuthToken({ id: "alice_w92", email: "alice@test.io", role: "CREATOR", status: "ATIVO" });
    const bobToken = await createAuthToken({ id: "bob_w92", email: "bob@test.io", role: "CREATOR", status: "ATIVO" });
    const adminToken = await createAuthToken({ id: "admin_w92", email: "admin@test.io", role: "ADMIN", status: "ATIVO" });
    const pendingToken = await createAuthToken({ id: "pend_w92", email: "pend@test.io", role: "CREATOR", status: "PENDENTE" });
    const blockedToken = await createAuthToken({ id: "blk_w92", email: "blk@test.io", role: "CREATOR", status: "BLOQUEADO" });
    const guestToken = await createAuthToken({ id: "guest_w92", role: "GUEST" });

    // 1. GET /api/upload tenant isolation, Range 206, demos, ADMIN
    const aliceDir = path.join(process.cwd(), "public", "uploads", "user_alice_w92");
    const demosDir = path.join(process.cwd(), "public", "demos");
    fs.mkdirSync(aliceDir, { recursive: true });
    fs.mkdirSync(demosDir, { recursive: true });
    const aliceFile = path.join(aliceDir, "preview_test.png");
    const demoFile = path.join(demosDir, "w92_demo.png");
    const pngBytes = await sharp({ create: { width: 720, height: 720, channels: 3, background: { r: 30, g: 60, b: 90 } } }).png().toBuffer();
    fs.writeFileSync(aliceFile, pngBytes);
    fs.writeFileSync(demoFile, pngBytes);
    createdPaths.push(aliceDir, demoFile);

    const missingKeyRes = await uploadGet(new NextRequest("http://localhost:3000/api/upload"));
    assert(missingKeyRes.status === 400, "GET /api/upload returns 400 when key is missing");

    const traversalRes = await uploadGet(new NextRequest("http://localhost:3000/api/upload?key=../package.json", { headers: { authorization: `Bearer ${aliceToken}` } }));
    assert(traversalRes.status === 400, "GET /api/upload blocks path traversal keys with 400");

    const unauthRes = await uploadGet(new NextRequest("http://localhost:3000/api/upload?key=user_alice_w92/preview_test.png"));
    assert(unauthRes.status === 401, "GET /api/upload returns 401 for unauthenticated requests");

    const guestRes = await uploadGet(new NextRequest("http://localhost:3000/api/upload?key=user_alice_w92/preview_test.png", { headers: { authorization: `Bearer ${guestToken}` } }));
    assert(guestRes.status === 401, "GET /api/upload returns 401 for GUEST tokens");

    const pendRes = await uploadGet(new NextRequest("http://localhost:3000/api/upload?key=user_alice_w92/preview_test.png", { headers: { authorization: `Bearer ${pendingToken}` } }));
    assert(pendRes.status === 403, "GET /api/upload blocks PENDENTE users with 403");

    const blkRes = await uploadGet(new NextRequest("http://localhost:3000/api/upload?key=user_alice_w92/preview_test.png", { headers: { authorization: `Bearer ${blockedToken}` } }));
    assert(blkRes.status === 403, "GET /api/upload blocks BLOQUEADO users with 403");

    const crossTenantRes = await uploadGet(new NextRequest("http://localhost:3000/api/upload?key=user_alice_w92/preview_test.png", { headers: { authorization: `Bearer ${bobToken}` } }));
    assert(crossTenantRes.status === 403, "GET /api/upload blocks cross-tenant access with 403");

    const ownerRes = await uploadGet(new NextRequest("http://localhost:3000/api/upload?key=user_alice_w92/preview_test.png", { headers: { authorization: `Bearer ${aliceToken}` } }));
    assert(
      ownerRes.status === 200 &&
        ownerRes.headers.get("X-Content-Type-Options") === "nosniff" &&
        ownerRes.headers.get("Cross-Origin-Resource-Policy") === "cross-origin" &&
        ownerRes.headers.get("Cache-Control") === "private, no-store, max-age=0" &&
        ownerRes.headers.get("Vary") === "Cookie, Authorization",
      "GET /api/upload serves private owner asset with nosniff, private no-store, and Vary headers"
    );
    assert(
      unauthRes.headers.get("Cache-Control") === "private, no-store, max-age=0" &&
        crossTenantRes.headers.get("Vary") === "Cookie, Authorization",
      "GET /api/upload attaches private no-store and Vary headers on 401/403 responses"
    );

    // 1b. Cross-tenant public poster spoofing blocked vs owner public poster allowed with short cache
    const alicePosterName = "upload_1795000000_abcdef12.png";
    const alicePosterKey = `user_alice_w92/${alicePosterName}`;
    fs.writeFileSync(path.join(aliceDir, alicePosterName), pngBytes);
    const makeBrand = (name: string) => ({
      name,
      primaryColor: "#000000",
      secondaryColor: "#111111",
      accentColor: "#ffffff",
      typography: "Inter",
      keywords: ["test"],
    });
    const makeScene = (stillPosterUrl: string) => ({
      order: 0,
      title: "S1",
      prompt: "p",
      cameraMovement: "forward-dive" as const,
      diveScrollPx: 1200,
      lingerFactor: 0.3,
      duration: 4,
      tags: [],
      stillPosterUrl,
    });
    const bobSpoofProj = await ProjectRepository.create(
      {
        title: "Bob Spoof Public Project",
        artStyle: "minimalist-apple",
        aspectRatio: "16:9",
        cameraMotion: "forward-dive",
        dampingFactor: 0.08,
        lingerFactor: 0.3,
        scrollSensitivity: 1.0,
        enableAudio: false,
        brand: makeBrand("Bob"),
        scenes: [makeScene(`/api/upload?key=${encodeURIComponent(alicePosterKey)}`)],
      },
      "bob_w92"
    );
    await ProjectRepository.update(bobSpoofProj.id, { isPublic: true }, "bob_w92");
    const spoofPosterRes = await uploadGet(new NextRequest(`http://localhost:3000/api/upload?key=${encodeURIComponent(alicePosterKey)}`));
    assert(spoofPosterRes.status === 401, "GET /api/upload blocks cross-tenant public poster spoofing with 401");

    const alicePubProj = await ProjectRepository.create(
      {
        title: "Alice Public Project",
        artStyle: "minimalist-apple",
        aspectRatio: "16:9",
        cameraMotion: "forward-dive",
        dampingFactor: 0.08,
        lingerFactor: 0.3,
        scrollSensitivity: 1.0,
        enableAudio: false,
        brand: makeBrand("Alice"),
        scenes: [makeScene(`/api/upload?key=${encodeURIComponent(alicePosterKey)}`)],
      },
      "alice_w92"
    );
    await ProjectRepository.update(alicePubProj.id, { isPublic: true }, "alice_w92");
    const validPubPosterRes = await uploadGet(new NextRequest(`http://localhost:3000/api/upload?key=${encodeURIComponent(alicePosterKey)}`));
    assert(
      validPubPosterRes.status === 200 &&
        validPubPosterRes.headers.get("Cache-Control") === "public, max-age=60, s-maxage=300, must-revalidate",
      "GET /api/upload serves owner public poster with revocable short Cache-Control"
    );
    await ProjectRepository.delete(bobSpoofProj.id, "bob_w92").catch(() => {});
    await ProjectRepository.delete(alicePubProj.id, "alice_w92").catch(() => {});

    const rangeRes = await uploadGet(new NextRequest("http://localhost:3000/api/upload?key=user_alice_w92/preview_test.png", { headers: { authorization: `Bearer ${aliceToken}`, range: "bytes=0-7" } }));
    assert(rangeRes.status === 206 && rangeRes.headers.get("Content-Range") === `bytes 0-7/${pngBytes.length}`, "GET /api/upload supports HTTP 206 Range streaming");

    const adminReadRes = await uploadGet(new NextRequest("http://localhost:3000/api/upload?key=user_alice_w92/preview_test.png", { headers: { authorization: `Bearer ${adminToken}` } }));
    assert(adminReadRes.status === 200, "GET /api/upload allows ADMIN to inspect tenant assets");

    const demoReadRes = await uploadGet(new NextRequest("http://localhost:3000/api/upload?key=demos/w92_demo.png", { headers: { authorization: `Bearer ${bobToken}` } }));
    assert(demoReadRes.status === 200, "GET /api/upload allows authenticated CREATOR to read demos/ assets");

    // 2. POST /api/upload: File validation, batch limit, EXIF rotation dimensions, ADMIN no double prefix
    const nonFileForm = new FormData();
    nonFileForm.append("file", "not-a-file");
    const nonFileRes = await uploadPost(new NextRequest("http://localhost:3000/api/upload", { method: "POST", headers: { authorization: `Bearer ${aliceToken}` }, body: nonFileForm }));
    assert(nonFileRes.status === 400, "POST /api/upload rejects non-File entries with 400");

    const batchForm = new FormData();
    for (let i = 0; i < 7; i++) batchForm.append("files", new File([pngBytes], `img_${i}.png`, { type: "image/png" }));
    const batchRes = await uploadPost(new NextRequest("http://localhost:3000/api/upload", { method: "POST", headers: { authorization: `Bearer ${aliceToken}` }, body: batchForm }));
    assert(batchRes.status === 400, "POST /api/upload enforces max 6 files per batch");

    const rotatedJpeg = await sharp({ create: { width: 1200, height: 800, channels: 3, background: { r: 90, g: 50, b: 30 } } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const rotForm = new FormData();
    rotForm.append("aspectRatio", "9:16");
    rotForm.append("files", new File([rotatedJpeg], "portrait.jpg", { type: "image/jpeg" }));
    const rotRes = await uploadPost(new NextRequest("http://localhost:3000/api/upload", { method: "POST", headers: { authorization: `Bearer ${aliceToken}` }, body: rotForm }));
    const rotJson = await rotRes.json();
    if (rotJson?.data?.url) {
      const keyParam = new URL(`http://localhost${rotJson.data.url}`).searchParams.get("key");
      if (keyParam) createdPaths.push(path.join(process.cwd(), "public", "uploads", keyParam));
    }
    assert(rotRes.status === 200 && rotJson.data?.width === 800 && rotJson.data?.height === 1200 && rotJson.data?.needsCrop === false, "POST /api/upload computes dimensions after EXIF rotation");
    assert(typeof rotJson.data?.url === "string" && rotJson.data.url.startsWith("/api/upload?key=user_alice_w92%2F"), "POST /api/upload returns tenant-scoped /api/upload fallback URL");

    const adminForm = new FormData();
    adminForm.append("files", new File([pngBytes], "admin.png", { type: "image/png" }));
    const adminUpRes = await uploadPost(new NextRequest("http://localhost:3000/api/upload", { method: "POST", headers: { authorization: `Bearer ${adminToken}` }, body: adminForm }));
    const adminUpJson = await adminUpRes.json();
    if (adminUpJson?.data?.url) {
      const keyParam = new URL(`http://localhost${adminUpJson.data.url}`).searchParams.get("key");
      if (keyParam) createdPaths.push(path.join(process.cwd(), "public", "uploads", keyParam));
    }
    assert(
      adminUpRes.status === 200 && typeof adminUpJson.data?.url === "string" && !adminUpJson.data.url.includes("uploads%2Fupload_"),
      "POST /api/upload removes uploads/ double prefix for ADMIN"
    );

    // 3. PUT /api/upload: status block, MP4 ftyp + polyglot, dimension guardrails, size limit
    const putPendingRes = await uploadPut(new NextRequest("http://localhost:3000/api/upload?key=user_pend_w92/a.png", { method: "PUT", headers: { authorization: `Bearer ${pendingToken}` }, body: pngBytes }));
    assert(putPendingRes.status === 403, "PUT /api/upload blocks PENDENTE accounts");

    const spoofMp4 = Buffer.from("<!--ftyp--><script>alert(1)</script>");
    const spoofMp4Res = await uploadPut(new NextRequest("http://localhost:3000/api/upload?key=user_alice_w92/evil.mp4", { method: "PUT", headers: { authorization: `Bearer ${aliceToken}` }, body: spoofMp4 }));
    assert(spoofMp4Res.status === 415, "PUT /api/upload rejects invalid MP4 ftyp box");

    const validFtypPolyglot = Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x10]), Buffer.from("ftypisom\x00\x00\x02\x00"), Buffer.from("<script>alert(1)</script>")]);
    const polyVideoRes = await uploadPut(new NextRequest("http://localhost:3000/api/upload?key=user_alice_w92/poly.mp4", { method: "PUT", headers: { authorization: `Bearer ${aliceToken}` }, body: validFtypPolyglot }));
    assert(polyVideoRes.status === 400, "PUT /api/upload blocks XSS/polyglot payloads inside video buffers");

    const smallPng = await sharp({ create: { width: 200, height: 200, channels: 3, background: { r: 10, g: 10, b: 10 } } }).png().toBuffer();
    const smallPutRes = await uploadPut(new NextRequest("http://localhost:3000/api/upload?key=user_alice_w92/small.png", { method: "PUT", headers: { authorization: `Bearer ${aliceToken}` }, body: smallPng }));
    assert(smallPutRes.status === 400, "PUT /api/upload enforces GUARDRAIL_LIMITS min 720px dimensions");

    const oversizedPutRes = await uploadPut(new NextRequest("http://localhost:3000/api/upload?key=user_alice_w92/huge.mp4", { method: "PUT", headers: { authorization: `Bearer ${aliceToken}`, "content-length": String(101 * 1024 * 1024) }, body: Buffer.from("x") }));
    assert(oversizedPutRes.status === 413, "PUT /api/upload rejects Content-Length > 100MB before buffering");

    // 4. Image Guardrails: XMP allowlist, polyglot blocks, JPEG padding/standalone markers, Sharp error propagation
    const xmpBuf = Buffer.from('<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><?xml version="1.0" encoding="utf-8"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description version="1.0"/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>');
    assert(scanForMaliciousPolyglots(xmpBuf) === false, "scanForMaliciousPolyglots allows benign Adobe XMP XML");
    assert(scanForMaliciousPolyglots(Buffer.from("<x:xmpmeta><script>alert(1)</script></x:xmpmeta>")) === true, "scanForMaliciousPolyglots blocks <script inside XMP");
    assert(scanForMaliciousPolyglots(Buffer.from("<html onload=alert(1)>")) === true, "scanForMaliciousPolyglots blocks <html and event handlers");
    assert(scanForMaliciousPolyglots(Buffer.from("<iframe src=x>")) === true, "scanForMaliciousPolyglots blocks <iframe");
    assert(scanForMaliciousPolyglots(Buffer.from("<svg>")) === true, "scanForMaliciousPolyglots blocks <svg");
    assert(scanForMaliciousPolyglots(Buffer.from("<?php system($_GET['x']); ?>")) === true, "scanForMaliciousPolyglots blocks <?php");
    assert(scanForMaliciousPolyglots(Buffer.from('<?xml version="1.0"?><evil/>')) === true, "scanForMaliciousPolyglots blocks uncontextualized <?xml");

    const paddedDims = extractDimensionsFromBuffer(buildPaddedJpegWithMarkers(1920, 1080));
    assert(paddedDims?.width === 1920 && paddedDims?.height === 1080, "extractDimensionsFromBuffer skips 0xFF padding and 0xD0..0xD9 markers in JPEG");

    let sharpPropagated = false;
    try {
      await reencodeAndStripExif(Buffer.from("not-a-valid-image-buffer"));
    } catch {
      sharpPropagated = true;
    }
    assert(sharpPropagated, "reencodeAndStripExif propagates Sharp errors instead of returning unstripped buffer");

    // 5. R2 client env mapping, placeholder rejection, fallback URLs & symlink containment
    process.env.R2_ACCOUNT_ID = "real_account_id";
    process.env.R2_ACCESS_KEY_ID = "real_access_key";
    process.env.R2_SECRET_ACCESS_KEY = "your_r2_secret_access_key";
    const placeholderR2 = new CloudflareR2Client();
    assert(placeholderR2.isConfigured() === false, "CloudflareR2Client treats placeholder R2_SECRET_ACCESS_KEY as unconfigured");

    process.env.R2_PUBLIC_URL = "https://stale.example.com";
    delete process.env.R2_PUBLIC_DOMAIN;
    const unconfiguredPresign = await placeholderR2.getPresignedDownloadUrl("user_1/clip.mp4");
    assert(unconfiguredPresign.downloadUrl === "/api/upload?key=user_1%2Fclip.mp4", "Unconfigured download URL uses /api/upload?key= fallback");

    process.env.R2_SECRET_ACCESS_KEY = "real_secret_key";
    process.env.R2_PUBLIC_DOMAIN = "cdn.scrollworld.test";
    const domainR2 = new CloudflareR2Client();
    assert(domainR2.isConfigured() === true, "CloudflareR2Client becomes configured when all R2 secrets are real");
    assert(domainR2.getPublicUrl("user_1/a.png") === "https://cdn.scrollworld.test/user_1/a.png", "R2 resolves R2_PUBLIC_DOMAIN over R2_PUBLIC_URL");

    delete process.env.R2_PUBLIC_DOMAIN;
    delete process.env.R2_PUBLIC_URL;
    const noCdnR2 = new CloudflareR2Client();
    assert(noCdnR2.getPublicUrl("user_1/a.png") === "/api/upload?key=user_1%2Fa.png", "Configured R2 without CDN domain falls back to /api/upload?key=");

    assert(checkLocalFallbackExists(path.join(process.cwd(), "public", "uploads"), "embed/scroll-world.js") === false, "checkLocalFallbackExists rejects non-media public paths");
    assert(deleteLocalFallbackAsset(path.join(process.cwd(), "public", "uploads"), "embed/scroll-world.js") === false, "deleteLocalFallbackAsset rejects non-media public paths");

    const baseStorage = path.join(tempRoot, "uploads");
    const outsideDir = path.join(tempRoot, "outside");
    fs.mkdirSync(baseStorage, { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.writeFileSync(path.join(outsideDir, "secret.txt"), "top-secret");
    const linkPath = path.join(baseStorage, "escape_link");
    fs.symlinkSync(outsideDir, linkPath, process.platform === "win32" ? "junction" : "dir");
    let symlinkBlocked = false;
    try {
      checkLocalFallbackExists(baseStorage, "escape_link/secret.txt");
    } catch {
      symlinkBlocked = true;
    }
    assert(symlinkBlocked, "checkLocalFallbackExists blocks symlink/junction escape via fs.realpathSync");

    // 6. next.config.ts CSP, CORP & middleware matcher isolation
    delete process.env.R2_PUBLIC_DOMAIN;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.APP_URL = "http://localhost:3000";
    const prodHttpHeaders = (await nextConfig.headers!()) as HeaderRule[];
    const globalHttpCsp = prodHttpHeaders.find((r) => r.source === "/:path*")?.headers.find((h) => h.key === "Content-Security-Policy")?.value || "";
    const uploadsRule = prodHttpHeaders.find((r) => r.source === "/uploads/:path*");
    assert(!globalHttpCsp.includes("media.scrollworld.app"), "CSP removes hardcoded media.scrollworld.app");
    assert(!globalHttpCsp.includes("upgrade-insecure-requests"), "CSP omits upgrade-insecure-requests for HTTP APP_URL");
    assert(uploadsRule?.headers.some((h) => h.key === "Cross-Origin-Resource-Policy") === true, "next.config.ts sets CORP header on /uploads/:path*");

    process.env.R2_PUBLIC_DOMAIN = "media.tenant.example";
    process.env.APP_URL = "https://studio.tenant.example";
    const prodHttpsHeaders = (await nextConfig.headers!()) as HeaderRule[];
    const globalHttpsCsp = prodHttpsHeaders.find((r) => r.source === "/:path*")?.headers.find((h) => h.key === "Content-Security-Policy")?.value || "";
    assert(globalHttpsCsp.includes("https://media.tenant.example"), "CSP injects configured R2_PUBLIC_DOMAIN into connect-src");
    assert(globalHttpsCsp.includes("upgrade-insecure-requests;"), "CSP emits upgrade-insecure-requests when prod + HTTPS APP_URL");

    const matcherRegex = new RegExp(`^${middlewareConfig.matcher[0]}$`, "i");
    assert(matcherRegex.test("/api/upload/evil.png") && matcherRegex.test("/api/projects/evil.js"), "Middleware matcher protects /api/* paths even with static extensions");
    assert(!matcherRegex.test("/logo.png") && !matcherRegex.test("/embed/scroll-world.js"), "Middleware matcher still excludes public static assets and /embed/");
    const spoofedApiRes = await middleware(new NextRequest("http://localhost:3000/api/upload/evil.png", { headers: { "x-user-id": "usr_1", "x-user-role": "ADMIN" } }));
    assert(spoofedApiRes.status === 401, "Middleware enforces auth and strips spoofed headers on /api/upload/evil.png");
  } finally {
    for (const [k, v] of Object.entries(envBackup)) {
      if (v === undefined) delete (process.env as Record<string, string | undefined>)[k];
      else (process.env as Record<string, string | undefined>)[k] = v;
    }
    for (const target of createdPaths) {
      try { fs.rmSync(target, { recursive: true, force: true }); } catch {}
    }
    try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {}
  }

  console.log(`\nSUMMARY: ${passed} Passed, ${failed} Failed`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error("Test suite runtime error:", err);
  process.exit(1);
});
