/**
 * Monid CLI Fallback Execution, Health Probing and Payload Construction
 */

import { execFile } from "child_process";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { VideoGenerationTaskRequest } from "../types/pipeline";
import { MODEL_SEEDANCE_2_0, MonidHealthStatus, VideoTaskSubmissionResult } from "./monid-types";
import { createTimeoutSignal } from "./monid-polling";

export function getMonidExecutable(): string {
  return process.platform === "win32" ? "monid.cmd" : "monid";
}

interface MonidContentItem {
  type: "text" | "image_url";
  text?: string;
  image_url?: { url: string };
  role?: "first_frame" | "last_frame" | "reference_image";
}

export function buildGenerationPayload(
  req: VideoGenerationTaskRequest,
  modelId: string,
  options?: { includeModelField?: boolean }
): Record<string, unknown> {
  const hasStart = Boolean(req.startImageUrl && req.startImageUrl.trim().length > 0);
  const hasEnd = Boolean(req.endImageUrl && req.endImageUrl.trim().length > 0);
  const promptText =
    hasStart && hasEnd && !req.prompt.includes("@Image1")
      ? `${req.prompt} Transition smoothly from @Image1 (opening frame) to @Image2 (closing frame).`
      : req.prompt;

  const contentItems: MonidContentItem[] = [{ type: "text", text: promptText }];

  if (hasStart && req.startImageUrl) {
    contentItems.push({
      type: "image_url",
      image_url: { url: req.startImageUrl.trim() },
      role: "first_frame",
    });
  }

  if (hasEnd && req.endImageUrl) {
    contentItems.push({
      type: "image_url",
      image_url: { url: req.endImageUrl.trim() },
      role: "last_frame",
    });
  }

  const duration = req.durationSeconds
    ? Math.min(15, Math.max(4, Math.round(req.durationSeconds)))
    : 4;

  return {
    ...(options?.includeModelField ? { model: modelId } : {}),
    content: contentItems,
    resolution: req.quality === "1080p" ? "1080p" : "720p",
    duration,
    ratio: req.aspectRatio || "16:9",
    generate_audio: false,
  };
}

export async function checkMonidCliHealth(apiKey?: string): Promise<MonidHealthStatus> {
  return new Promise((resolve) => {
    execFile(
      getMonidExecutable(),
      ["balance"],
      { shell: process.platform === "win32", timeout: 30_000 },
      (err, stdout) => {
        if (err && !stdout) {
          resolve({
            status: "unhealthy",
            mode: "rest",
            message: apiKey
              ? "Monid API Key configured but network connection failed."
              : "MONID_API_KEY is not configured.",
          });
          return;
        }

        const match = (stdout || "").match(/Balance:\s*\$([0-9.]+)\s*USD/i);
        const balance = match ? parseFloat(match[1]) : 0.0;

        resolve({
          status: balance > 0 ? "healthy" : "unhealthy",
          mode: "cli",
          balanceUsd: balance,
          message:
            balance > 0
              ? `Monid Seedance 2.0 ativo via CLI. Saldo: $${balance.toFixed(2)} USD.`
              : `Saldo insuficiente na carteira Monid ($${balance.toFixed(2)} USD).`,
        });
      }
    );
  });
}

export async function checkMonidApiHealth(baseUrl: string, apiKey: string): Promise<MonidHealthStatus> {
  if (!apiKey) {
    if (process.env.NODE_ENV === "production") {
      return {
        status: "unhealthy",
        mode: "rest",
        balanceUsd: 0,
        message: "MONID_API_KEY is not configured.",
      };
    }
    return {
      status: "healthy",
      mode: "mock",
      balanceUsd: 100.0,
      message: "MONID_API_KEY is not configured. Running in local simulated mock mode.",
    };
  }

  try {
    const fetchSignal = createTimeoutSignal(10_000);
    let res = await fetch(`${baseUrl}/wallet/balance`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "ScrollWorld-Studio/1.0",
      },
      signal: fetchSignal,
    });

    if (!res.ok && res.status === 404) {
      res = await fetch(`${baseUrl}/user/balance`, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "User-Agent": "ScrollWorld-Studio/1.0",
        },
        signal: createTimeoutSignal(10_000),
      });
    }

    if (res.ok) {
      const data = await res.json();
      const rawVal = typeof data.balance === "object" && data.balance !== null ? data.balance.value : (data.balance ?? data.balanceUsd ?? data.credits ?? 0);
      const balance = parseFloat(String(rawVal));
      const safeBalance = Number.isFinite(balance) ? balance : 0;
      return {
        status: safeBalance > 0 ? "healthy" : "unhealthy",
        mode: "rest",
        balanceUsd: safeBalance,
        message:
          safeBalance > 0
            ? `Monid Seedance 2.0 REST API ativo. Saldo: $${safeBalance.toFixed(2)} USD.`
            : `Saldo insuficiente na carteira Monid ($${safeBalance.toFixed(2)} USD).`,
      };
    }

    if (res.status === 401 || res.status === 403) {
      return {
        status: "unhealthy",
        mode: "rest",
        message: `Monid API authentication failed (HTTP ${res.status}). Verify your MONID_API_KEY.`,
      };
    }
  } catch {}

  return checkMonidCliHealth(apiKey);
}

export async function executeMonidCliTask(
  payload: Record<string, unknown>
): Promise<VideoTaskSubmissionResult> {
  const tempDir = path.join(os.tmpdir(), "scroll_temp");
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
  const tempFile = path.join(tempDir, `monid_task_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.json`);
  fs.writeFileSync(tempFile, JSON.stringify(payload, null, 2), "utf8");

  return new Promise((resolve, reject) => {
    execFile(
      getMonidExecutable(),
      ["run", "-p", "bytedance", "-e", "/v1/video/seedance-2.0", "-f", tempFile, "-j"],
      { shell: process.platform === "win32", timeout: 30_000 },
      (err, stdout, stderr) => {
        try {
          if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
        } catch {}

        if (stdout) {
          try {
            const json = JSON.parse(stdout) as { runId?: string; id?: string; run_id?: string };
            const runId = json.runId || json.id || json.run_id;
            if (runId) {
              resolve({ taskId: runId, model: MODEL_SEEDANCE_2_0, provider: "seedance-2.0" });
              return;
            }
          } catch {}
        }

        reject(
          new Error(
            `Monid CLI submission failed: ${stderr?.trim() || err?.message || "No runId returned"}`
          )
        );
      }
    );
  });
}
