export type GrowthChannelName =
  | "REDDIT"
  | "HUGGING_FACE"
  | "KAGGLE"
  | "G2_CAPTERRA"
  | "TRUSTPILOT"
  | "STACK_OVERFLOW"
  | "HACKER_NEWS"
  | "GITHUB"
  | "DEVTO";

export interface DirectPublishInput {
  id: string;
  channel: GrowthChannelName;
  title: string;
  bodyText: string;
  utmUrl: string;
}

export interface DirectPublishResult {
  success: boolean;
  publishedUrl?: string;
  requiresLocalSync?: boolean;
  error?: string;
}

const UNSAFE_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(?:sk-|ghp_|github_pat_|hf_)[A-Za-z0-9_-]{8,}/i,
  /\bBearer\s+[A-Za-z0-9._-]{12,}/i,
  /\bprocess\.env\.[A-Z0-9_]+/,
  /(?:^|\s)\.env(?:\.local|\.production)?\b/i,
  /```/,
];

function sanitizeError(msg: string): string {
  return msg
    .replace(/(?:sk-|ghp_|github_pat_|hf_)[A-Za-z0-9_-]{8,}/gi, "[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._-]{8,}/gi, "Bearer [REDACTED]")
    .slice(0, 220);
}

function slugify(title: string, fallbackId: string): string {
  const cleaned = title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return cleaned.length >= 4 ? cleaned : `scroll-benchmark-${fallbackId.slice(-8)}`;
}

function validateSafePayload(input: DirectPublishInput): string | null {
  for (const re of UNSAFE_PATTERNS) {
    if (re.test(input.title) || re.test(input.bodyText)) {
      return "Blocked unsafe token or fenced code block in publish payload.";
    }
  }
  try {
    const parsed = new URL(input.utmUrl);
    if (
      parsed.protocol !== "https:" ||
      (parsed.hostname !== "orbitflow.space" && parsed.hostname !== "www.orbitflow.space")
    ) {
      return "Blocked non-orbitflow.space utmUrl.";
    }
  } catch {
    return "Blocked malformed utmUrl.";
  }
  return null;
}

function buildMarkdownDoc(input: DirectPublishInput): string {
  const title = input.title.trim() || "60 FPS Scroll-Driven Video Benchmark";
  return [
    `# ${title}`,
    "",
    input.bodyText.trim(),
    "",
    "## Reference Encoding Parameters (Public FFmpeg Standard)",
    "",
    "```bash",
    "ffmpeg -i input.mp4 -c:v libx264 -g 8 -keyint_min 8 -sc_threshold 0 -movflags +faststart output-gop8.mp4",
    "```",
    "",
    "## Payload Benchmark Summary",
    "",
    "| Approach | Typical Payload | Mobile Seek Latency | GPU Memory Footprint |",
    "|---|---:|---:|---:|",
    "| WebGL / Three.js Scene | 40–80 MB | High (shader compile) | High |",
    "| Standard MP4 (GOP-250) | 3–6 MB | Stutters on reverse scroll | Low |",
    "| Hardware-Decoded MP4 (GOP-8 + faststart) | ~2.1 MB | Frame-accurate 60 FPS | Low |",
    "",
    `Canonical reference: ${input.utmUrl}`,
  ].join("\n");
}

function extractCanonicalBase(utmUrl: string): string {
  try {
    const u = new URL(utmUrl);
    return `${u.origin}${u.pathname}`;
  } catch {
    return "https://orbitflow.space/";
  }
}

async function pingIndexNowUrl(targetUrl: string): Promise<void> {
  const key = process.env.INDEXNOW_KEY?.trim();
  if (!key) return;
  try {
    await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host: "orbitflow.space",
        key,
        keyLocation: `https://orbitflow.space/${key}.txt`,
        urlList: [targetUrl],
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    // Non-blocking IndexNow notification
  }
}

async function publishDevToDirect(input: DirectPublishInput): Promise<DirectPublishResult> {
  const apiKey = process.env.DEVTO_API_KEY?.trim();
  if (!apiKey) {
    return { success: false, requiresLocalSync: true, error: "DEVTO_API_KEY absent on server; queued for local sync." };
  }

  const res = await fetch("https://dev.to/api/articles", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-key": apiKey,
      "User-Agent": "OrbitFlow-Growth-Agent/1.0",
    },
    body: JSON.stringify({
      article: {
        title: input.title.trim().slice(0, 128) || "60 FPS Scroll-Driven Video Benchmark",
        published: true,
        body_markdown: buildMarkdownDoc(input),
        canonical_url: extractCanonicalBase(input.utmUrl),
        tags: ["webdev", "performance", "video", "frontend"],
      },
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const detail = sanitizeError(await res.text().catch(() => ""));
    return { success: false, error: `Dev.to HTTP ${res.status}: ${detail}` };
  }
  const data = (await res.json()) as { url?: string };
  if (!data.url) return { success: false, error: "Dev.to response missing url." };
  void pingIndexNowUrl(extractCanonicalBase(input.utmUrl));
  return { success: true, publishedUrl: data.url };
}

async function publishGitHubDirect(input: DirectPublishInput): Promise<DirectPublishResult> {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    return { success: false, requiresLocalSync: true, error: "GITHUB_TOKEN absent on server; queued for local sync." };
  }

  const slug = slugify(input.title, input.id);
  const res = await fetch("https://api.github.com/gists", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "OrbitFlow-Growth-Agent/1.0",
    },
    body: JSON.stringify({
      description: input.title.replace(/\s+/g, " ").trim().slice(0, 140),
      public: true,
      files: { [`${slug}.md`]: { content: buildMarkdownDoc(input) } },
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const detail = sanitizeError(await res.text().catch(() => ""));
    return { success: false, error: `GitHub Gist HTTP ${res.status}: ${detail}` };
  }
  const data = (await res.json()) as { html_url?: string };
  if (!data.html_url) return { success: false, error: "GitHub response missing html_url." };
  void pingIndexNowUrl(extractCanonicalBase(input.utmUrl));
  return { success: true, publishedUrl: data.html_url };
}

async function publishHuggingFaceDirect(input: DirectPublishInput): Promise<DirectPublishResult> {
  const token = process.env.HUGGINGFACE_TOKEN?.trim();
  if (!token) {
    return { success: false, requiresLocalSync: true, error: "HUGGINGFACE_TOKEN absent on server; queued for local sync." };
  }

  const preferred = (process.env.BRAND_HANDLE || "viniciusproencateam").trim().replace(/^@/, "");
  let owner = preferred;
  let isOrg = false;
  try {
    const whoRes = await fetch("https://huggingface.co/api/whoami-v2", {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    if (whoRes.ok) {
      const info = (await whoRes.json()) as { name?: string; orgs?: Array<{ name?: string }> };
      const orgMatch = info.orgs?.find((o) => o.name?.trim() === preferred);
      if (orgMatch?.name) {
        owner = orgMatch.name.trim();
        isOrg = true;
      } else if (info.name?.trim()) {
        owner = info.name.trim();
      }
    }
  } catch {
    // Keep preferred owner
  }

  const repoName = `orbitflow-${slugify(input.title, input.id)}`.slice(0, 64).replace(/-+$/g, "");
  const createPayload: Record<string, unknown> = { type: "dataset", name: repoName, private: false };
  if (isOrg) createPayload.organization = owner;

  const createRes = await fetch("https://huggingface.co/api/repos/create", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(createPayload),
    signal: AbortSignal.timeout(15000),
  });
  if (!createRes.ok && createRes.status !== 409) {
    const detail = sanitizeError(await createRes.text().catch(() => ""));
    return { success: false, error: `Hugging Face create HTTP ${createRes.status}: ${detail}` };
  }

  const card = [
    "---",
    "license: cc0-1.0",
    "tags:",
    "  - web-performance",
    "  - video-encoding",
    "  - scrollytelling",
    "---",
    "",
    buildMarkdownDoc(input),
  ].join("\n");

  const ndjson = [
    JSON.stringify({ key: "header", value: { summary: "Publish educational scroll-video benchmark dataset card" } }),
    JSON.stringify({
      key: "file",
      value: { content: Buffer.from(card, "utf8").toString("base64"), path: "README.md", encoding: "base64" },
    }),
  ].join("\n");

  const commitRes = await fetch(
    `https://huggingface.co/api/datasets/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/commit/main`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/x-ndjson" },
      body: ndjson,
      signal: AbortSignal.timeout(15000),
    }
  );
  if (!commitRes.ok) {
    const detail = sanitizeError(await commitRes.text().catch(() => ""));
    return { success: false, error: `Hugging Face commit HTTP ${commitRes.status}: ${detail}` };
  }

  void pingIndexNowUrl(extractCanonicalBase(input.utmUrl));
  return { success: true, publishedUrl: `https://huggingface.co/datasets/${owner}/${repoName}` };
}

export async function publishGrowthDirectlyFromServer(
  input: DirectPublishInput
): Promise<DirectPublishResult> {
  const unsafe = validateSafePayload(input);
  if (unsafe) return { success: false, error: unsafe };

  if (input.channel === "DEVTO") return publishDevToDirect(input);
  if (input.channel === "GITHUB") return publishGitHubDirect(input);
  if (input.channel === "HUGGING_FACE") return publishHuggingFaceDirect(input);

  return {
    success: false,
    requiresLocalSync: true,
    error: `${input.channel} queued as APPROVED for local agent sync or manual copy.`,
  };
}
