import { BotContextSnapshot } from "./types";

const MAX_TARPIT_SLOTS = 50;
const MP4_SINGLE_PATH_QUOTA_BYTES = 50 * 1024 * 1024;
const MP4_MULTI_PATH_QUOTA_BYTES = 25 * 1024 * 1024;

let activeTarpitSlots = 0;

function secureRandomFraction(): number {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] / 0x100000000;
}

export function getActiveTarpitSlots(): number {
  return activeTarpitSlots;
}

export function exceedsUnverifiedMp4Bandwidth(ctx: BotContextSnapshot): boolean {
  if (ctx.humanBeaconVerified) return false;
  const quota =
    ctx.uniqueMp4Paths.length <= 1
      ? MP4_SINGLE_PATH_QUOTA_BYTES
      : MP4_MULTI_PATH_QUOTA_BYTES;
  return ctx.estimatedMp4Bytes > quota;
}

/**
 * Bounded async tarpit with AbortSignal cleanup: releases slot immediately on client disconnect.
 */
export async function runBoundedAsyncTarpit(
  minDelayMs: number = 350,
  maxDelayMs: number = 800,
  signal?: AbortSignal
): Promise<{ acquired: boolean; delayMs: number }> {
  if (signal?.aborted || activeTarpitSlots >= MAX_TARPIT_SLOTS) {
    return { acquired: false, delayMs: 0 };
  }

  activeTarpitSlots += 1;
  const delayMs = Math.floor(
    minDelayMs + secureRandomFraction() * Math.max(0, maxDelayMs - minDelayMs)
  );

  try {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      }, delayMs);

      const onAbort = () => {
        clearTimeout(timer);
        resolve();
      };

      signal?.addEventListener("abort", onAbort, { once: true });
    });
    return { acquired: true, delayMs };
  } finally {
    activeTarpitSlots = Math.max(0, activeTarpitSlots - 1);
  }
}
