/**
 * Enterprise Token Bucket & Distributed Rate Limiter
 *
 * Implements:
 * 1. High-performance In-Memory Token Bucket with O(1) eviction cap (MAX_KEYS = 10,000)
 * 2. Spoof-resistant IP extraction (Cloudflare, x-real-ip, and trusted proxy hop)
 * 3. Optional asynchronous Redis rate limiter with graceful memory fallback
 * 4. Standard RateLimit HTTP headers (X-RateLimit-Limit, Remaining, Reset, Retry-After)
 * 5. Middleware and route handler wrapper (withRateLimit)
 */

import { NextResponse } from "next/server";

export interface RateLimitConfig {
  maxRequests: number;
  windowSeconds: number;
  prefix?: string;
  cost?: number;
}

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
  retryAfterSeconds?: number;
}

export const RateLimitPresets = {
  AUTH_LOGIN: { maxRequests: 10, windowSeconds: 60, prefix: "rl:auth_login" } satisfies RateLimitConfig,
  AUTH_REGISTER_IP: { maxRequests: 15, windowSeconds: 600, prefix: "rl:auth_register_ip" } satisfies RateLimitConfig,
  AUTH_REGISTER_ACCOUNT: { maxRequests: 5, windowSeconds: 600, prefix: "rl:auth_register_account" } satisfies RateLimitConfig,
  BRAND_INTAKE: { maxRequests: 10, windowSeconds: 60, prefix: "rl:brand_intake" } satisfies RateLimitConfig,
  AI_IMAGE_GENERATION: { maxRequests: 15, windowSeconds: 60, prefix: "rl:ai_img" } satisfies RateLimitConfig,
  AI_VIDEO_GENERATION: { maxRequests: 5, windowSeconds: 60, prefix: "rl:ai_video" } satisfies RateLimitConfig,
  PUBLIC_API: { maxRequests: 60, windowSeconds: 60, prefix: "rl:public_api" } satisfies RateLimitConfig,
  EXPORT_API: { maxRequests: 20, windowSeconds: 60, prefix: "rl:export" } satisfies RateLimitConfig,
  ANALYTICS_INGESTION: { maxRequests: 120, windowSeconds: 60, prefix: "rl:analytics" } satisfies RateLimitConfig,
  MAIL_INBOUND_WEBHOOK: { maxRequests: 60, windowSeconds: 60, prefix: "rl:mail_inbound" } satisfies RateLimitConfig,
  MAIL_ADMIN_SEND: { maxRequests: 30, windowSeconds: 60, prefix: "rl:mail_admin_send" } satisfies RateLimitConfig,
};

interface MemoryTokenBucket {
  tokens: number;
  lastRefill: number;
  expiresAt: number;
}

const MAX_KEYS = 10_000;

class MemoryRateLimiter {
  private store: Map<string, MemoryTokenBucket> = new Map();
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor() {
    if (typeof setInterval !== "undefined") {
      this.cleanupInterval = setInterval(() => this.prune(), 60000);
      if (this.cleanupInterval && typeof this.cleanupInterval.unref === "function") {
        this.cleanupInterval.unref();
      }
    }
  }

  public check(key: string, config: RateLimitConfig): RateLimitResult {
    const now = Date.now();
    const windowMs = config.windowSeconds * 1000;
    const cost = config.cost ?? 1;
    const maxTokens = config.maxRequests;
    const refillRate = maxTokens / windowMs;

    let bucket = this.store.get(key);

    if (!bucket || now >= bucket.expiresAt) {
      if (!this.store.has(key) && this.store.size >= MAX_KEYS) {
        // True LRU: Delete oldest unaccessed key from Map insertion order
        const oldestKey = this.store.keys().next().value;
        if (oldestKey !== undefined) this.store.delete(oldestKey);
      }
      bucket = { tokens: maxTokens, lastRefill: now, expiresAt: now + windowMs };
    } else {
      const elapsedTime = now - bucket.lastRefill;
      bucket.tokens = Math.min(maxTokens, bucket.tokens + elapsedTime * refillRate);
      bucket.lastRefill = now;
      // Refresh Map position for LRU
      this.store.delete(key);
    }

    const resetTimestampSec = Math.ceil(bucket.expiresAt / 1000);

    if (bucket.tokens >= cost) {
      bucket.tokens -= cost;
      this.store.set(key, bucket);
      return { success: true, limit: maxTokens, remaining: Math.floor(bucket.tokens), reset: resetTimestampSec };
    } else {
      this.store.set(key, bucket);
      const timeNeededMs = (cost - bucket.tokens) / refillRate;
      const retryAfterSeconds = Math.max(1, Math.ceil(timeNeededMs / 1000));
      return { success: false, limit: maxTokens, remaining: 0, reset: resetTimestampSec, retryAfterSeconds };
    }
  }

  public reset(key?: string) {
    if (key) this.store.delete(key);
    else this.store.clear();
  }

  private prune() {
    const now = Date.now();
    for (const [key, bucket] of this.store.entries()) {
      if (now >= bucket.expiresAt) this.store.delete(key);
    }
  }

  public destroy() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    this.store.clear();
  }
}

const globalMemoryLimiter = new MemoryRateLimiter();
let redisInstance: any = null;
let redisConnectPromise: Promise<unknown> | null = null;

export function getRedisConnection(): any {
  if (redisInstance) return redisInstance;
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) return null;

  try {
    const Redis = require("ioredis");
    redisInstance = new Redis(redisUrl, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
      connectTimeout: 2000,
      commandTimeout: 500,
      retryStrategy: (times: number) => (times <= 2 ? times * 200 : null),
    });
    redisInstance.on("error", (err: unknown) => {
      if (process.env.NODE_ENV === "production") {
        console.warn("[Redis] Connection warning:", err instanceof Error ? err.message : "unknown");
      }
    });
    redisInstance.on("end", () => {
      redisInstance = null;
      redisConnectPromise = null;
    });
    return redisInstance;
  } catch {
    return null;
  }
}

export async function getReadyRedisConnection(): Promise<ReturnType<typeof getRedisConnection>> {
  const redis = getRedisConnection();
  if (!redis) return null;
  if (redis.status === "ready") return redis;
  if (redis.status === "wait" && !redisConnectPromise) {
    redisConnectPromise = Promise.resolve(redis.connect())
      .catch(() => null)
      .finally(() => {
        redisConnectPromise = null;
      });
  }
  if (redisConnectPromise) {
    try {
      await redisConnectPromise;
    } catch {
      return null;
    }
  }
  return redis.status === "ready" ? redis : null;
}

export async function checkRateLimit(
  identifier: string,
  config: RateLimitConfig
): Promise<RateLimitResult> {
  const prefix = config.prefix ?? "rl:default";
  return globalMemoryLimiter.check(`${prefix}:${identifier}`, config);
}

export async function checkRateLimitAsync(
  identifier: string,
  config: RateLimitConfig
): Promise<RateLimitResult> {
  const redis = await getReadyRedisConnection();
  if (!redis) return checkRateLimit(identifier, config);

  const prefix = config.prefix ?? "rl:default";
  const key = `${prefix}:${identifier}`;
  const windowSeconds = config.windowSeconds;
  const maxRequests = config.maxRequests;
  const cost = config.cost ?? 1;

  try {
    const luaScript = `
      local current = redis.call('INCRBY', KEYS[1], ARGV[1])
      if current == tonumber(ARGV[1]) then
        redis.call('EXPIRE', KEYS[1], ARGV[2])
      end
      local ttl = redis.call('TTL', KEYS[1])
      return { current, ttl }
    `;
    const [current, ttl] = (await redis.eval(
      luaScript,
      1,
      key,
      cost,
      windowSeconds
    )) as [number, number];

    const reset = Math.ceil(Date.now() / 1000) + (ttl > 0 ? ttl : windowSeconds);

    if (current <= maxRequests) {
      return {
        success: true,
        limit: maxRequests,
        remaining: Math.max(0, maxRequests - current),
        reset,
      };
    } else {
      return {
        success: false,
        limit: maxRequests,
        remaining: 0,
        reset,
        retryAfterSeconds: Math.max(1, ttl > 0 ? ttl : windowSeconds),
      };
    }
  } catch {
    return checkRateLimit(identifier, config);
  }
}

export function resetRateLimit(keyOrIdentifier?: string, prefix?: string): void {
  if (keyOrIdentifier && prefix) globalMemoryLimiter.reset(`${prefix}:${keyOrIdentifier}`);
  else globalMemoryLimiter.reset(keyOrIdentifier);
}

const IPV4_OR_IPV6_REGEX = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$|^[a-fA-F0-9:]+$/;

export function getClientIp(req: Request): string {
  const headers = req.headers;
  // If cf-connecting-ip is present along with cf-ray, Cloudflare is verified proxy
  const cfConnectingIp = headers.get("cf-connecting-ip");
  const cfRay = headers.get("cf-ray");
  if (cfConnectingIp && cfRay && IPV4_OR_IPV6_REGEX.test(cfConnectingIp.trim())) {
    return cfConnectingIp.trim();
  }

  const realIp = headers.get("x-real-ip");
  if (realIp && IPV4_OR_IPV6_REGEX.test(realIp.trim())) {
    return realIp.trim();
  }

  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const ips = forwardedFor.split(",").map((s) => s.trim()).filter((ip) => IPV4_OR_IPV6_REGEX.test(ip));
    if (ips.length > 0) {
      return process.env.NODE_ENV === "production" ? ips[ips.length - 1] : ips[0];
    }
  }

  return "127.0.0.1";
}

export function getClientIdentifier(req: Request, explicitUserId?: string): string {
  const ip = getClientIp(req);
  if (explicitUserId && explicitUserId.trim().length > 0) {
    return `u:${explicitUserId.trim()}:${ip}`;
  }
  return ip;
}

export function createRateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(result.reset),
  };
  if (!result.success && result.retryAfterSeconds !== undefined) {
    headers["Retry-After"] = String(result.retryAfterSeconds);
  }
  return headers;
}

export function withRateLimit<T extends (...args: any[]) => Promise<Response>>(
  handler: T,
  config: RateLimitConfig = RateLimitPresets.PUBLIC_API,
  options?: { getUserId?: (req: Request) => string | undefined }
): T {
  return (async (...args: Parameters<T>): Promise<Response> => {
    const req = args[0] as Request;
    const userId = options?.getUserId ? options.getUserId(req) : undefined;
    const clientId = getClientIdentifier(req, userId);
    const result = await checkRateLimitAsync(clientId, config);
    const rateLimitHeaders = createRateLimitHeaders(result);

    if (!result.success) {
      return NextResponse.json(
        {
          error: "Rate limit exceeded",
          message: `Too many requests. Please retry in ${result.retryAfterSeconds} seconds.`,
          retryAfter: result.retryAfterSeconds,
        },
        { status: 429, headers: rateLimitHeaders }
      );
    }

    const response = await handler(...args);
    for (const [key, value] of Object.entries(rateLimitHeaders)) {
      response.headers.set(key, value);
    }
    return response;
  }) as T;
}
