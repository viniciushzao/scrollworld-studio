/**
 * Instant IndexNow Ping Script for https://orbitflow.space/
 * Submits all core and programmatic SEO URLs to Bing / ChatGPT Search / Yandex.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { SITE_URL } from "../src/constants/seo";
import {
  ALTERNATIVE_SLUGS,
  USE_CASE_SLUGS,
} from "../src/lib/seo/programmatic-pages";

const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";

function resolveIndexNowKey(): string {
  if (process.env.INDEXNOW_KEY?.trim()) {
    return process.env.INDEXNOW_KEY.trim();
  }
  const envPath = path.resolve(process.cwd(), "local-agent-server/.env");
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      if (line.startsWith("INDEXNOW_KEY=")) {
        const val = line.slice("INDEXNOW_KEY=".length).trim();
        if (val) return val;
      }
    }
  }
  const keyFile = path.resolve(process.cwd(), "public/orbitflow-indexnow-key.txt");
  if (fs.existsSync(keyFile)) {
    return fs.readFileSync(keyFile, "utf8").trim();
  }
  throw new Error("INDEXNOW_KEY is not configured.");
}

export function buildIndexNowUrlList(): string[] {
  const localizedPaths = [
    "/",
    "/about",
    "/samsung-s26-ultra",
    "/demonstracao-vendas",
    ...ALTERNATIVE_SLUGS.map((slug) => `/alternatives/${slug}`),
    ...USE_CASE_SLUGS.map((slug) => `/use-cases/${slug}`),
  ];

  const urls: string[] = [];
  for (const p of localizedPaths) {
    urls.push(p === "/" ? `${SITE_URL}/` : `${SITE_URL}${p}`);
    urls.push(p === "/" ? `${SITE_URL}/pt` : `${SITE_URL}/pt${p}`);
    urls.push(p === "/" ? `${SITE_URL}/es` : `${SITE_URL}/es${p}`);
  }
  return urls;
}

async function main(): Promise<void> {
  const key = resolveIndexNowKey();
  const host = new URL(SITE_URL).host;
  const urlList = buildIndexNowUrlList();
  const payload = {
    host,
    key,
    keyLocation: `${SITE_URL}/${key}.txt`,
    urlList,
  };

  if (process.argv.includes("--dry-run")) {
    console.log("[IndexNow] Dry-run payload URLs:", urlList.length);
    console.log(JSON.stringify({ host: payload.host, urlCount: urlList.length }, null, 2));
    return;
  }

  const res = await fetch(INDEXNOW_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
  });

  console.log(`[IndexNow] Submitted ${urlList.length} URLs -> HTTP ${res.status}`);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`IndexNow failed (${res.status}): ${text}`);
  }
}

if (
  typeof process !== "undefined" &&
  process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/seo-indexnow-ping.ts")
) {
  main().catch((err) => {
    console.error("[IndexNow] Error:", err);
    process.exit(1);
  });
}
