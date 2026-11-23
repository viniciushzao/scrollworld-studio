/**
 * Shared FFmpeg Child Process Runner with Timeout, AbortSignal & Bounded Stderr Cap
 */

import { spawn } from "child_process";

export interface RunFFmpegCommandOptions {
  timeoutMs?: number;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
  errorPrefix?: string;
}

export function runFFmpegCommand(
  ffmpegPath: string,
  args: string[],
  options?: RunFFmpegCommandOptions
): Promise<void> {
  const timeoutMs = options?.timeoutMs || 30000;
  const errorPrefix = options?.errorPrefix || "FFmpeg exited with code";

  return new Promise((resolve, reject) => {
    if (options?.signal?.aborted) {
      return reject(new Error("FFmpeg command aborted before start"));
    }

    const proc = spawn(ffmpegPath, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    let isSettled = false;

    const abortHandler = () => {
      if (!isSettled) {
        isSettled = true;
        clearTimeout(timer);
        try {
          proc.kill("SIGKILL");
        } catch {}
        reject(new Error("FFmpeg command aborted by signal"));
      }
    };

    if (options?.signal) {
      options.signal.addEventListener("abort", abortHandler, { once: true });
    }

    const timer = setTimeout(() => {
      if (!isSettled) {
        isSettled = true;
        if (options?.signal) {
          options.signal.removeEventListener("abort", abortHandler);
        }
        try {
          proc.kill("SIGKILL");
        } catch {}
        reject(new Error(`FFmpeg timed out after ${timeoutMs}ms`));
      }
    }, timeoutMs);

    proc.stderr.on("data", (data) => {
      stderr += data.toString();
      if (stderr.length > 10240) {
        stderr = stderr.slice(-10240);
      }
    });

    proc.on("close", (code) => {
      clearTimeout(timer);
      if (options?.signal) {
        options.signal.removeEventListener("abort", abortHandler);
      }
      if (isSettled) return;
      isSettled = true;
      if (code === 0) resolve();
      else reject(new Error(`${errorPrefix} ${code}: ${stderr.slice(-400)}`));
    });

    proc.on("error", (err) => {
      clearTimeout(timer);
      if (options?.signal) {
        options.signal.removeEventListener("abort", abortHandler);
      }
      if (isSettled) return;
      isSettled = true;
      reject(err);
    });
  });
}
