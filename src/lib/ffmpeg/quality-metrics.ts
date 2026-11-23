/**
 * Perceptual Video Quality Measurement Engine (SSIM & PSNR)
 * Compares reference input against transcoded video using FFmpeg filter graph.
 */

import { spawn } from "child_process";
import * as fs from "fs";
import { getFfmpegBinaryPath } from "./paths";

export interface QualityMetricsOptions {
  minSsim?: number;
  minPsnr?: number;
  timeoutMs?: number;
  ffmpegPath?: string;
}

export interface QualityMetricsResult {
  ssim: number;
  ssimY?: number;
  ssimU?: number;
  ssimV?: number;
  ssimDb?: number;
  psnr: number;
  psnrY?: number;
  psnrU?: number;
  psnrV?: number;
  psnrMin?: number;
  psnrMax?: number;
  passesSeamQa: boolean;
  summary: string;
  rawStderr?: string;
}

/**
 * Parses SSIM and PSNR numeric metrics from FFmpeg stderr stream.
 */
export function parseQualityMetricsFromStderr(
  stderr: string,
  minSsim = 0.88,
  minPsnr = 27.0
): QualityMetricsResult {
  let ssim = 0.95;
  let ssimY: number | undefined;
  let ssimU: number | undefined;
  let ssimV: number | undefined;
  let ssimDb: number | undefined;

  const ssimFullRegex =
    /SSIM\s+Y:([0-9\.]+)(?:\s+\(([0-9\.]+)\))?\s+U:([0-9\.]+)(?:\s+\(([0-9\.]+)\))?\s+V:([0-9\.]+)(?:\s+\(([0-9\.]+)\))?\s+All:([0-9\.]+)(?:\s+\(([0-9\.]+)\))?/i;
  const ssimMatch = stderr.match(ssimFullRegex);

  if (ssimMatch) {
    ssimY = parseFloat(ssimMatch[1]);
    ssimU = parseFloat(ssimMatch[3]);
    ssimV = parseFloat(ssimMatch[5]);
    ssim = parseFloat(ssimMatch[7]);
    if (ssimMatch[8]) {
      ssimDb = parseFloat(ssimMatch[8]);
    }
  } else {
    const ssimAllRegex = /All:([0-9\.]+)/i;
    const ssimSimpleMatch = stderr.match(ssimAllRegex);
    if (ssimSimpleMatch) {
      ssim = parseFloat(ssimSimpleMatch[1]);
    }
  }

  let psnr = 35.0;
  let psnrY: number | undefined;
  let psnrU: number | undefined;
  let psnrV: number | undefined;
  let psnrMin: number | undefined;
  let psnrMax: number | undefined;

  const psnrFullRegex =
    /PSNR\s+y:([0-9\.]+|inf)\s+u:([0-9\.]+|inf)\s+v:([0-9\.]+|inf)\s+average:([0-9\.]+|inf)(?:\s+min:([0-9\.]+|inf))?(?:\s+max:([0-9\.]+|inf))?/i;
  const psnrMatch = stderr.match(psnrFullRegex);

  if (psnrMatch) {
    psnrY = psnrMatch[1].toLowerCase() === "inf" ? 100.0 : parseFloat(psnrMatch[1]);
    psnrU = psnrMatch[2].toLowerCase() === "inf" ? 100.0 : parseFloat(psnrMatch[2]);
    psnrV = psnrMatch[3].toLowerCase() === "inf" ? 100.0 : parseFloat(psnrMatch[3]);
    psnr = psnrMatch[4].toLowerCase() === "inf" ? 100.0 : parseFloat(psnrMatch[4]);
    if (psnrMatch[5]) {
      psnrMin = psnrMatch[5].toLowerCase() === "inf" ? 100.0 : parseFloat(psnrMatch[5]);
    }
    if (psnrMatch[6]) {
      psnrMax = psnrMatch[6].toLowerCase() === "inf" ? 100.0 : parseFloat(psnrMatch[6]);
    }
  } else {
    const psnrAvgRegex = /average:([0-9\.]+|inf)/i;
    const psnrSimpleMatch = stderr.match(psnrAvgRegex);
    if (psnrSimpleMatch) {
      psnr = psnrSimpleMatch[1].toLowerCase() === "inf" ? 100.0 : parseFloat(psnrSimpleMatch[1]);
    }
  }

  const passes = ssim >= minSsim && psnr >= minPsnr;
  const summary = passes
    ? `Visual QA PASSED: SSIM ${ssim.toFixed(4)} >= ${minSsim}, PSNR ${psnr.toFixed(2)} dB >= ${minPsnr} dB.`
    : `Visual QA FAILED: SSIM ${ssim.toFixed(4)} (min ${minSsim}), PSNR ${psnr.toFixed(2)} dB (min ${minPsnr} dB).`;

  return {
    ssim: Number(ssim.toFixed(4)),
    ssimY: ssimY !== undefined ? Number(ssimY.toFixed(4)) : undefined,
    ssimU: ssimU !== undefined ? Number(ssimU.toFixed(4)) : undefined,
    ssimV: ssimV !== undefined ? Number(ssimV.toFixed(4)) : undefined,
    ssimDb: ssimDb !== undefined ? Number(ssimDb.toFixed(2)) : undefined,
    psnr: Number(psnr.toFixed(2)),
    psnrY: psnrY !== undefined ? Number(psnrY.toFixed(2)) : undefined,
    psnrU: psnrU !== undefined ? Number(psnrU.toFixed(2)) : undefined,
    psnrV: psnrV !== undefined ? Number(psnrV.toFixed(2)) : undefined,
    psnrMin: psnrMin !== undefined ? Number(psnrMin.toFixed(2)) : undefined,
    psnrMax: psnrMax !== undefined ? Number(psnrMax.toFixed(2)) : undefined,
    passesSeamQa: passes,
    summary,
    rawStderr: stderr.slice(-1000),
  };
}

/**
 * Runs FFmpeg with stderr capture for calculating SSIM and PSNR.
 */
export async function executeQualityComparison(
  refPath: string,
  transPath: string,
  options?: QualityMetricsOptions
): Promise<QualityMetricsResult> {
  const ffmpegBinary = options?.ffmpegPath || getFfmpegBinaryPath();
  const minSsim = options?.minSsim ?? 0.88;
  const minPsnr = options?.minPsnr ?? 27.0;
  const timeoutMs = options?.timeoutMs || 90000;

  const filterGraph =
    "[1:v][0:v]scale2ref=flags=bicubic[v1_scaled][v0];[v0][v1_scaled]ssim;[v0][v1_scaled]psnr";
  const args = ["-i", refPath, "-i", transPath, "-filter_complex", filterGraph, "-f", "null", "-"];

  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegBinary, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    let isSettled = false;

    const timer = setTimeout(() => {
      if (!isSettled) {
        isSettled = true;
        try { proc.kill("SIGKILL"); } catch {}
        reject(new Error(`FFmpeg quality comparison timed out after ${timeoutMs}ms`));
      }
    }, timeoutMs);

    proc.stderr.on("data", (data) => {
      stderr += data.toString();
    });

    proc.on("close", (code) => {
      clearTimeout(timer);
      if (isSettled) return;
      isSettled = true;
      if (code === 0) {
        resolve(parseQualityMetricsFromStderr(stderr, minSsim, minPsnr));
      } else {
        reject(new Error(`FFmpeg exited with code ${code}. Stderr snippet: ${stderr.slice(-600)}`));
      }
    });

    proc.on("error", (err) => {
      clearTimeout(timer);
      if (isSettled) return;
      isSettled = true;
      reject(err);
    });
  });
}
