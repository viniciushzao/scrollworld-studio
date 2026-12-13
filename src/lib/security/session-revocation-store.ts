/**
 * Edge & Node Compatible Bounded Session Revocation & Live User Override Store (V4.4 & V6.2)
 *
 * Provides sub-millisecond O(1) token revocation and live status/role enforcement
 * in Edge and Node runtimes, with optional Node-only Redis synchronization via a
 * runtime bridge so Edge bundles remain 100% free of Node built-in imports.
 */

import { BoundedMap } from "@/lib/db/BoundedMap";
import type { UserRole } from "./rbac";

export type SessionAccountStatus = "PENDENTE" | "ATIVO" | "BLOQUEADO";

export interface UserSecurityOverride {
  role?: UserRole;
  status?: SessionAccountStatus;
  revokedBeforeMs?: number;
  updatedAtMs: number;
  cachedAtMs?: number;
}

export interface UserSecurityOverridePatch {
  role?: UserRole;
  status?: SessionAccountStatus;
  revokedBeforeMs?: number;
}

export interface RedisRevocationBridge {
  writeRevokedSignature: (sigB64: string, expMs: number) => Promise<void>;
  readRevokedSignature: (sigB64: string) => Promise<boolean>;
  writeUserOverride: (userId: string, patch: UserSecurityOverridePatch, updatedAtMs: number) => Promise<void>;
  readUserOverride: (userId: string) => Promise<UserSecurityOverride | null>;
}

interface SessionSecurityStore {
  revokedSignatures: BoundedMap<string, number>;
  userOverrides: BoundedMap<string, UserSecurityOverride>;
  redisBridge: RedisRevocationBridge | null;
}

const gSession = globalThis as unknown as {
  __orbitflowSessionSecurity?: SessionSecurityStore;
};

if (!gSession.__orbitflowSessionSecurity) {
  gSession.__orbitflowSessionSecurity = {
    revokedSignatures: new BoundedMap<string, number>(5000),
    userOverrides: new BoundedMap<string, UserSecurityOverride>(5000),
    redisBridge: null,
  };
}

const store = gSession.__orbitflowSessionSecurity;
const DEFAULT_REVOKE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const LOCAL_OVERRIDE_TTL_MS = 15 * 1000;

export function registerRedisRevocationBridge(bridge: RedisRevocationBridge): void {
  store.redisBridge = bridge;
}

export function revokeTokenSignature(sigB64: string, expMs?: number): void {
  if (!sigB64) return;
  const expiresAt = typeof expMs === "number" && expMs > Date.now()
    ? expMs
    : Date.now() + DEFAULT_REVOKE_TTL_MS;
  store.revokedSignatures.set(sigB64, expiresAt);
  if (store.redisBridge) {
    void store.redisBridge.writeRevokedSignature(sigB64, expiresAt);
  }
}

export async function revokeTokenSignatureAsync(sigB64: string, expMs?: number): Promise<void> {
  if (!sigB64) return;
  const expiresAt = typeof expMs === "number" && expMs > Date.now()
    ? expMs
    : Date.now() + DEFAULT_REVOKE_TTL_MS;
  store.revokedSignatures.set(sigB64, expiresAt);
  if (store.redisBridge) {
    await store.redisBridge.writeRevokedSignature(sigB64, expiresAt);
  }
}

export function isTokenSignatureRevoked(sigB64: string): boolean {
  if (!sigB64) return false;
  const expMs = store.revokedSignatures.get(sigB64);
  if (expMs === undefined) return false;
  if (Date.now() > expMs) {
    store.revokedSignatures.delete(sigB64);
    return false;
  }
  return true;
}

export async function isTokenSignatureRevokedAsync(sigB64: string): Promise<boolean> {
  if (isTokenSignatureRevoked(sigB64)) return true;
  if (!sigB64 || !store.redisBridge) return false;
  const revokedInRedis = await store.redisBridge.readRevokedSignature(sigB64);
  if (revokedInRedis) {
    store.revokedSignatures.set(sigB64, Date.now() + 5 * 60 * 1000);
    return true;
  }
  return false;
}

function buildNextOverride(
  userId: string,
  patch: UserSecurityOverridePatch
): { next: UserSecurityOverride; updatedAtMs: number } {
  const existing = store.userOverrides.get(userId);
  const now = Date.now();
  const next: UserSecurityOverride = {
    role: patch.role ?? existing?.role,
    status: patch.status ?? existing?.status,
    revokedBeforeMs: patch.revokedBeforeMs ?? existing?.revokedBeforeMs,
    updatedAtMs: now,
    cachedAtMs: now,
  };
  store.userOverrides.set(userId, next);
  return { next, updatedAtMs: now };
}

export function setUserSecurityOverride(
  userId: string,
  patch: UserSecurityOverridePatch
): void {
  if (!userId) return;
  const { updatedAtMs } = buildNextOverride(userId, patch);
  if (store.redisBridge) {
    void store.redisBridge.writeUserOverride(userId, patch, updatedAtMs);
  }
}

export async function setUserSecurityOverrideAsync(
  userId: string,
  patch: UserSecurityOverridePatch
): Promise<void> {
  if (!userId) return;
  const { updatedAtMs } = buildNextOverride(userId, patch);
  if (store.redisBridge) {
    await store.redisBridge.writeUserOverride(userId, patch, updatedAtMs);
  }
}

export function getUserSecurityOverride(userId: string): UserSecurityOverride | null {
  if (!userId) return null;
  return store.userOverrides.get(userId) ?? null;
}

export async function getUserSecurityOverrideAsync(
  userId: string
): Promise<UserSecurityOverride | null> {
  if (!userId) return null;
  const local = getUserSecurityOverride(userId);
  if (!store.redisBridge) {
    return local;
  }
  const now = Date.now();
  if (local && typeof local.cachedAtMs === "number" && now - local.cachedAtMs < LOCAL_OVERRIDE_TTL_MS) {
    return local;
  }
  const fromRedis = await store.redisBridge.readUserOverride(userId);
  if (fromRedis && (!local || fromRedis.updatedAtMs >= local.updatedAtMs)) {
    const hydrated: UserSecurityOverride = { ...fromRedis, cachedAtMs: now };
    store.userOverrides.set(userId, hydrated);
    return hydrated;
  }
  return local;
}

export function clearSessionRevocationStore(): void {
  store.revokedSignatures.clear();
  store.userOverrides.clear();
}
