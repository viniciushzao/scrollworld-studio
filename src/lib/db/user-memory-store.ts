/**
 * User Repository Types, Bounded In-Memory Store, and Normalization Helpers
 */

import { BoundedMap } from "./BoundedMap";
import { UserRole } from "@/lib/security/auth";
import { AccountStatus } from "@/types/email-verification.types";

export interface DBUser {
  id: string;
  name: string | null;
  email: string | null;
  role: UserRole;
  status: AccountStatus;
  emailVerifiedAt: Date | null;
  image?: string | null;
  stripeCustomerId?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type UserRecord = DBUser;

const gUser = globalThis as unknown as {
  __userRepoStore?: { inMemoryUsers: BoundedMap<string, DBUser> };
};
if (!gUser.__userRepoStore) {
  gUser.__userRepoStore = {
    inMemoryUsers: new BoundedMap<string, DBUser>(500),
  };
}

export const inMemoryUsers: BoundedMap<string, DBUser> = gUser.__userRepoStore.inMemoryUsers;

export function normalizeDbUser(raw: {
  id: string;
  name?: string | null;
  email?: string | null;
  role?: string | null;
  status?: string | null;
  emailVerifiedAt?: Date | null;
  emailVerified?: Date | null;
  image?: string | null;
  stripeCustomerId?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}): DBUser {
  const rawStatus = (raw.status || "ATIVO").toUpperCase();
  const status: AccountStatus =
    rawStatus === "PENDENTE" || rawStatus === "ATIVO" || rawStatus === "BLOQUEADO"
      ? (rawStatus as AccountStatus)
      : "ATIVO";

  const rawRole = (raw.role || "CREATOR").toUpperCase();
  const role: UserRole =
    rawRole === "GUEST" || rawRole === "CREATOR" || rawRole === "PRO" || rawRole === "ADMIN"
      ? (rawRole as UserRole)
      : "CREATOR";

  return {
    id: raw.id,
    name: raw.name ?? null,
    email: raw.email ?? null,
    role,
    status,
    emailVerifiedAt: raw.emailVerifiedAt ?? raw.emailVerified ?? null,
    image: raw.image ?? null,
    stripeCustomerId: raw.stripeCustomerId ?? null,
    createdAt: raw.createdAt ?? new Date(),
    updatedAt: raw.updatedAt ?? new Date(),
  };
}
