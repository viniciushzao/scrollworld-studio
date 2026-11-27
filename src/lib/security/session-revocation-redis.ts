/**
 * Node-Only Redis Persistence Bridge for Session Revocation & User Security Overrides
 *
 * Bridges Edge-safe `session-revocation-store.ts` with Redis when running in Node.js
 * with `REDIS_URL` configured, ensuring revocations survive container restarts and
 * synchronize across processes without importing Node modules into Edge middleware.
 */

import { getRedisConnection } from "./rate-limit";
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
  hset: (key: string, data: Record<string, string>) => Promise<unknown>;
  hgetall: (key: string) => Promise<Record<string, string>>;
  expire: (key: string, seconds: number) => Promise<unknown>;
}

function getRedis(): RedisLikeClient | null {
  if (typeof process === "undefined" || !process.versions?.node || !process.env.REDIS_URL) {
    return null;
  }
  return getRedisConnection() as RedisLikeClient | null;
}

function warnRedisError(op: string, err: unknown): void {
  if (process.env.NODE_ENV === "production") {
    console.warn(`[SessionRevocationRedis] ${op} failed:`, err instanceof Error ? err.message : "unknown");
  }
}

export function ensureRedisRevocationBridgeRegistered(): void {
  registerRedisRevocationBridge({
    async writeRevokedSignature(sigB64: string, expMs: number): Promise<void> {
      const redis = getRedis();
      if (!redis) return;
      const ttlSec = Math.max(60, Math.ceil((expMs - Date.now()) / 1000));
      try {
        await redis.set(`${SIG_PREFIX}${sigB64}`, "1", "EX", Math.min(ttlSec, DEFAULT_TTL_SEC));
      } catch (err: unknown) {
        warnRedisError("writeRevokedSignature", err);
      }
    },
    async readRevokedSignature(sigB64: string): Promise<boolean> {
      const redis = getRedis();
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
      const redis = getRedis();
      if (!redis) return;
      const fields: Record<string, string> = {
        updatedAtMs: String(updatedAtMs),
      };
      if (patch.role) fields.role = patch.role;
      if (patch.status) fields.status = patch.status;
      if (typeof patch.revokedBeforeMs === "number") {
        fields.revokedBeforeMs = String(patch.revokedBeforeMs);
      }
      const key = `${USER_PREFIX}${userId}`;
      try {
        await redis.hset(key, fields);
        await redis.expire(key, DEFAULT_TTL_SEC);
      } catch (err: unknown) {
        warnRedisError("writeUserOverride", err);
      }
    },
    async readUserOverride(userId: string): Promise<UserSecurityOverride | null> {
      const redis = getRedis();
      if (!redis) return null;
      try {
        const raw = await redis.hgetall(`${USER_PREFIX}${userId}`);
        if (!raw || Object.keys(raw).length === 0) return null;
        const parsedRevokedBefore = raw.revokedBeforeMs ? Number(raw.revokedBeforeMs) : undefined;
        const parsedUpdatedAt = raw.updatedAtMs ? Number(raw.updatedAtMs) : Date.now();
        return {
          role: raw.role as UserRole | undefined,
          status: raw.status as SessionAccountStatus | undefined,
          revokedBeforeMs: Number.isFinite(parsedRevokedBefore) ? parsedRevokedBefore : undefined,
          updatedAtMs: Number.isFinite(parsedUpdatedAt) ? parsedUpdatedAt : Date.now(),
        };
      } catch (err: unknown) {
        warnRedisError("readUserOverride", err);
        return null;
      }
    },
  });
}

ensureRedisRevocationBridgeRegistered();
