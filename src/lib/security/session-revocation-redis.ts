/**
 * Node-Only Redis Persistence Bridge for Session Revocation & User Security Overrides
 *
 * Bridges Edge-safe `session-revocation-store.ts` with Redis when running in Node.js
 * with `REDIS_URL` configured, ensuring revocations survive container restarts and
 * synchronize across processes without importing Node modules into Edge middleware.
 */

import { getReadyRedisConnection } from "./rate-limit";
import {
  registerRedisRevocationBridge,
  SessionAccountStatus,
  UserSecurityOverride,
  UserSecurityOverridePatch,
} from "./session-revocation-store";
import type { UserRole } from "./rbac";

const SIG_PREFIX = "sec:rev:sig:";
const USER_PREFIX = "sec:rev:usr:";
const DEFAULT_TTL_SEC = 30 * 24 * 60 * 60;

interface RedisLikeClient {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string, mode: string, ttl: number) => Promise<unknown>;
  hgetall: (key: string) => Promise<Record<string, string>>;
  eval: (script: string, numKeys: number, ...args: (string | number)[]) => Promise<unknown>;
}

const WRITE_OVERRIDE_LUA = `
local key = KEYS[1]
local ttl = tonumber(ARGV[1])
local nextUpdatedAt = tonumber(ARGV[2])
local curUpdatedAt = tonumber(redis.call('HGET', key, 'updatedAtMs') or '0') or 0
if nextUpdatedAt < curUpdatedAt then
  return 0
end
redis.call('HSET', key, 'updatedAtMs', tostring(nextUpdatedAt))
if ARGV[3] ~= '' then redis.call('HSET', key, 'role', ARGV[3]) end
if ARGV[4] ~= '' then redis.call('HSET', key, 'status', ARGV[4]) end
if ARGV[5] ~= '' then redis.call('HSET', key, 'revokedBeforeMs', ARGV[5]) end
redis.call('EXPIRE', key, ttl)
return 1
`;

async function getRedis(): Promise<RedisLikeClient | null> {
  if (typeof process === "undefined" || !process.versions?.node || !process.env.REDIS_URL) {
    return null;
  }
  return (await getReadyRedisConnection()) as RedisLikeClient | null;
}

function warnRedisError(op: string, err: unknown): void {
  if (process.env.NODE_ENV === "production") {
    console.warn(`[SessionRevocationRedis] ${op} failed:`, err instanceof Error ? err.message : "unknown");
  }
}

export function ensureRedisRevocationBridgeRegistered(): void {
  registerRedisRevocationBridge({
    async writeRevokedSignature(sigB64: string, expMs: number): Promise<void> {
      const redis = await getRedis();
      if (!redis) return;
      const ttlSec = Math.max(60, Math.ceil((expMs - Date.now()) / 1000));
      try {
        await redis.set(`${SIG_PREFIX}${sigB64}`, "1", "EX", Math.min(ttlSec, DEFAULT_TTL_SEC));
      } catch (err: unknown) {
        warnRedisError("writeRevokedSignature", err);
      }
    },
    async readRevokedSignature(sigB64: string): Promise<boolean> {
      const redis = await getRedis();
      if (!redis) return false;
      try {
        const val = await redis.get(`${SIG_PREFIX}${sigB64}`);
        return val === "1";
      } catch (err: unknown) {
        warnRedisError("readRevokedSignature", err);
        return false;
      }
    },
    async writeUserOverride(
      userId: string,
      patch: UserSecurityOverridePatch,
      updatedAtMs: number
    ): Promise<void> {
      const redis = await getRedis();
      if (!redis) return;
      const key = `${USER_PREFIX}${userId}`;
      try {
        await redis.eval(
          WRITE_OVERRIDE_LUA,
          1,
          key,
          DEFAULT_TTL_SEC,
          updatedAtMs,
          patch.role || "",
          patch.status || "",
          typeof patch.revokedBeforeMs === "number" ? String(patch.revokedBeforeMs) : ""
        );
      } catch (err: unknown) {
        warnRedisError("writeUserOverride", err);
      }
    },
    async readUserOverride(userId: string): Promise<UserSecurityOverride | null> {
      const redis = await getRedis();
      if (!redis) return null;
      try {
        const raw = await redis.hgetall(`${USER_PREFIX}${userId}`);
        if (!raw || Object.keys(raw).length === 0) return null;
        const parsedRevokedBefore = raw.revokedBeforeMs ? Number(raw.revokedBeforeMs) : undefined;
        const parsedUpdatedAt = raw.updatedAtMs ? Number(raw.updatedAtMs) : 0;
        return {
          role: raw.role as UserRole | undefined,
          status: raw.status as SessionAccountStatus | undefined,
          revokedBeforeMs: Number.isFinite(parsedRevokedBefore) ? parsedRevokedBefore : undefined,
          updatedAtMs: Number.isFinite(parsedUpdatedAt) ? parsedUpdatedAt : 0,
        };
      } catch (err: unknown) {
        warnRedisError("readUserOverride", err);
        return null;
      }
    },
  });
}

ensureRedisRevocationBridgeRegistered();
