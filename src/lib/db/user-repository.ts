/**
 * User Repository with In-Memory Store Fallback
 * Provides consistent user lookup, creation, account status transitions (PENDENTE -> ATIVO),
 * and credit initialization across local dev and production.
 */

import * as crypto from "node:crypto";
import { prisma, isDatabaseConfigured } from "./prisma";
import { CreditRepository } from "./credit-repository";
import { UserRole } from "@/lib/security/auth";
import { canonicalizeEmail } from "@/lib/security/email-hygiene";
import {
  clearSessionRevocationStore,
  setUserSecurityOverride,
  setUserSecurityOverrideAsync,
} from "@/lib/security/session-revocation-store";
import "@/lib/security/session-revocation-redis";
import { AccountStatus } from "@/types/email-verification.types";
import {
  DBUser,
  UserRecord,
  inMemoryUsers,
  normalizeDbUser,
} from "./user-memory-store";

export type { DBUser, UserRecord };

export class UserRepository {
  public static findByIdInMemory(id: string): DBUser | null {
    return inMemoryUsers.get(id) || null;
  }

  public static async findById(id: string): Promise<DBUser | null> {
    if (isDatabaseConfigured()) {
      try {
        const user = await prisma.user.findUnique({ where: { id } });
        if (user) {
          const normalized = normalizeDbUser(user);
          if (process.env.NODE_ENV !== "production") {
            inMemoryUsers.set(id, normalized);
          }
          return normalized;
        }
      } catch (err: unknown) {
        if (process.env.NODE_ENV === "production") {
          console.error(`[UserRepository.findById] Production DB failure for ${id}:`, err);
          throw err;
        }
      }
    }
    return inMemoryUsers.get(id) || null;
  }

  public static async findByEmail(email: string): Promise<DBUser | null> {
    const normalizedEmail = email.toLowerCase().trim();
    if (isDatabaseConfigured()) {
      try {
        const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
        if (user) {
          const normalized = normalizeDbUser(user);
          if (process.env.NODE_ENV !== "production") {
            inMemoryUsers.set(normalized.id, normalized);
          }
          return normalized;
        }
      } catch (err: unknown) {
        if (process.env.NODE_ENV === "production") {
          console.error("[UserRepository.findByEmail] Production DB failure:", err);
          throw err;
        }
      }
    }
    for (const u of inMemoryUsers.values()) {
      if (u.email?.toLowerCase() === normalizedEmail) return u;
    }
    return null;
  }

  public static async findByStripeCustomerId(stripeCustomerId: string): Promise<DBUser | null> {
    if (!stripeCustomerId) return null;
    if (isDatabaseConfigured()) {
      try {
        const user = await prisma.user.findUnique({ where: { stripeCustomerId } });
        if (user) {
          const normalized = normalizeDbUser(user);
          if (process.env.NODE_ENV !== "production") {
            inMemoryUsers.set(normalized.id, normalized);
          }
          return normalized;
        }
      } catch (err: unknown) {
        if (process.env.NODE_ENV === "production") {
          console.error("[UserRepository.findByStripeCustomerId] Production DB failure:", err);
          throw err;
        }
      }
    }
    for (const u of inMemoryUsers.values()) {
      if (u.stripeCustomerId === stripeCustomerId) return u;
    }
    return null;
  }

  public static async upsertUser(data: {
    id?: string;
    email?: string | null;
    name?: string | null;
    role?: UserRole;
    status?: AccountStatus;
    emailVerifiedAt?: Date | null;
    image?: string | null;
    stripeCustomerId?: string | null;
  }): Promise<DBUser> {
    const email = data.email?.toLowerCase().trim() || null;
    const name = data.name || (email ? email.split("@")[0] : "Creator");

    let existingUser: DBUser | null = null;
    if (email) {
      existingUser = await this.findByEmail(email);
    }

    const userId =
      data.id ||
      existingUser?.id ||
      `usr_${crypto.randomBytes(8).toString("hex")}`;

    // SEC: Never regress an existing ATIVO verified account back to PENDENTE
    const isExistingAtivo =
      existingUser?.status === "ATIVO" ||
      inMemoryUsers.get(userId)?.status === "ATIVO";

    const resolvedStatus: AccountStatus =
      isExistingAtivo && data.status === "PENDENTE"
        ? "ATIVO"
        : data.status || existingUser?.status || "ATIVO";

    const resolvedVerifiedAt: Date | null =
      isExistingAtivo && data.status === "PENDENTE"
        ? existingUser?.emailVerifiedAt || inMemoryUsers.get(userId)?.emailVerifiedAt || new Date()
        : data.emailVerifiedAt !== undefined
        ? data.emailVerifiedAt
        : existingUser?.emailVerifiedAt ?? (resolvedStatus === "ATIVO" ? new Date() : null);

    if (isDatabaseConfigured()) {
      try {
        const updatePayload: Record<string, unknown> = {
          name,
          email,
          ...(data.role ? { role: data.role } : {}),
          ...(data.status ? { status: resolvedStatus } : {}),
          ...(data.emailVerifiedAt !== undefined || isExistingAtivo
            ? { emailVerifiedAt: resolvedVerifiedAt, emailVerified: resolvedVerifiedAt }
            : {}),
          ...(data.image !== undefined ? { image: data.image } : {}),
          ...(data.stripeCustomerId !== undefined
            ? { stripeCustomerId: data.stripeCustomerId }
            : {}),
        };

        const dbUser = await prisma.user.upsert({
          where: { id: userId },
          update: updatePayload,
          create: {
            id: userId,
            name,
            email,
            role: data.role || "CREATOR",
            status: resolvedStatus,
            emailVerifiedAt: resolvedVerifiedAt,
            emailVerified: resolvedVerifiedAt,
            image: data.image || null,
            stripeCustomerId: data.stripeCustomerId || null,
          },
        });
        const normalized = normalizeDbUser(dbUser);
        setUserSecurityOverride(normalized.id, {
          status: normalized.status,
          role: normalized.role,
        });
        if (process.env.NODE_ENV !== "production") {
          inMemoryUsers.set(userId, normalized);
        }
        return normalized;
      } catch (err: unknown) {
        const errObj = err as { code?: string; message?: string };
        if (
          process.env.NODE_ENV === "production" ||
          errObj?.code === "P2002" ||
          errObj?.message?.includes("Unique constraint")
        ) {
          throw err;
        }
      }
    }

    const existing = inMemoryUsers.get(userId) || existingUser;
    const user: DBUser = {
      id: userId,
      name,
      email,
      role: data.role || existing?.role || "CREATOR",
      status: resolvedStatus,
      emailVerifiedAt: resolvedVerifiedAt,
      image: data.image !== undefined ? data.image : existing?.image || null,
      stripeCustomerId:
        data.stripeCustomerId !== undefined
          ? data.stripeCustomerId
          : existing?.stripeCustomerId || null,
      createdAt: existing?.createdAt || new Date(),
      updatedAt: new Date(),
    };
    inMemoryUsers.set(userId, user);
    setUserSecurityOverride(user.id, {
      status: user.status,
      role: user.role,
    });

    if (user.status === "PENDENTE") {
      await CreditRepository.initializePendingBalance(userId);
    } else {
      await CreditRepository.getBalance(userId);
    }

    return user;
  }

  public static async hasCanonicalEmailConflict(
    canonicalEmail: string
  ): Promise<boolean> {
    const target = canonicalizeEmail(canonicalEmail);
    if (!target) return false;

    for (const u of inMemoryUsers.values()) {
      if (u.email && canonicalizeEmail(u.email) === target) {
        return true;
      }
    }

    if (isDatabaseConfigured()) {
      try {
        const direct = await prisma.user.findUnique({
          where: { email: target },
          select: { id: true },
        });
        if (direct) return true;

        const atIndex = target.lastIndexOf("@");
        const domain = atIndex > 0 ? target.slice(atIndex + 1) : "";
        if (domain) {
          const domainUsers = await prisma.user.findMany({
            where: { email: { endsWith: `@${domain}`, mode: "insensitive" } },
            select: { email: true },
            take: 1000,
          });
          if (domainUsers.some((u: { email: string | null }) => Boolean(u.email) && canonicalizeEmail(u.email!) === target)) {
            return true;
          }
        }
      } catch (err: unknown) {
        if (process.env.NODE_ENV === "production") {
          console.error("[UserRepository.hasCanonicalEmailConflict] Production DB failure:", err);
          throw err;
        }
      }
    }

    return false;
  }

  public static async updateVerificationStatus(
    userId: string,
    status: AccountStatus,
    verifiedAt: Date | null = status === "ATIVO" ? new Date() : null
  ): Promise<DBUser | null> {
    if (!isDatabaseConfigured() && process.env.NODE_ENV === "production") {
      throw new Error("Database not configured in production");
    }
    if (isDatabaseConfigured()) {
      try {
        const updateData: Record<string, unknown> = {
          emailVerified: verifiedAt,
          status,
          emailVerifiedAt: verifiedAt,
        };
        const updated = await prisma.user.update({
          where: { id: userId },
          data: updateData,
        });
        if (updated) {
          const normalized = normalizeDbUser(updated);
          await setUserSecurityOverrideAsync(userId, {
            status: normalized.status,
            role: normalized.role,
          });
          if (process.env.NODE_ENV !== "production") {
            inMemoryUsers.set(userId, normalized);
          }
          return normalized;
        }
      } catch (err: unknown) {
        if (process.env.NODE_ENV === "production") {
          console.error(`[UserRepository.updateVerificationStatus] DB write failed for user ${userId}:`, err);
          throw err;
        }
      }
    }

    const existing = inMemoryUsers.get(userId);
    if (!existing) {
      return null;
    }

    const updatedUser: DBUser = {
      ...existing,
      status,
      emailVerifiedAt: verifiedAt,
      updatedAt: new Date(),
    };
    inMemoryUsers.set(userId, updatedUser);
    await setUserSecurityOverrideAsync(userId, { status, role: updatedUser.role });
    return updatedUser;
  }

  public static async updateRole(
    userId: string,
    role: UserRole
  ): Promise<DBUser | null> {
    if (!isDatabaseConfigured() && process.env.NODE_ENV === "production") {
      throw new Error("Database not configured in production");
    }
    if (isDatabaseConfigured()) {
      try {
        const updated = await prisma.user.update({
          where: { id: userId },
          data: { role },
        });
        if (updated) {
          const user = normalizeDbUser(updated);
          await setUserSecurityOverrideAsync(userId, {
            role: user.role,
            status: user.status,
          });
          if (process.env.NODE_ENV !== "production") {
            inMemoryUsers.set(userId, user);
          }
          return user;
        }
      } catch (err) {
        if (process.env.NODE_ENV === "production") {
          console.error(`[UserRepository.updateRole] DB write failed for user ${userId}:`, err);
          throw err;
        }
      }
    }

    const existing = inMemoryUsers.get(userId);
    if (!existing) {
      const newUser: DBUser = {
        id: userId,
        name: "Creator",
        email: null,
        role,
        status: "ATIVO",
        emailVerifiedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      inMemoryUsers.set(userId, newUser);
      await setUserSecurityOverrideAsync(userId, { role, status: newUser.status });
      return newUser;
    }

    const updatedUser: DBUser = {
      ...existing,
      role,
      updatedAt: new Date(),
    };
    inMemoryUsers.set(userId, updatedUser);
    await setUserSecurityOverrideAsync(userId, { role, status: updatedUser.status });
    return updatedUser;
  }

  public static async updateStripeCustomerId(
    userId: string,
    stripeCustomerId: string | null
  ): Promise<DBUser | null> {
    if (isDatabaseConfigured()) {
      try {
        const updated = await prisma.user.update({
          where: { id: userId },
          data: { stripeCustomerId },
        });
        if (updated) {
          const user = normalizeDbUser(updated);
          if (process.env.NODE_ENV !== "production") {
            inMemoryUsers.set(userId, user);
          }
          return user;
        }
      } catch (err) {
        if (process.env.NODE_ENV === "production") {
          console.error(`[UserRepository.updateStripeCustomerId] DB write failed for user ${userId}:`, err);
          throw err;
        }
      }
    }

    const existing = inMemoryUsers.get(userId);
    if (existing) {
      const updatedUser: DBUser = {
        ...existing,
        stripeCustomerId,
        updatedAt: new Date(),
      };
      inMemoryUsers.set(userId, updatedUser);
      return updatedUser;
    }
    return null;
  }

  public static getAllInMemoryUsers(): DBUser[] {
    return Array.from(inMemoryUsers.values());
  }

  public static clearInMemory(): void {
    inMemoryUsers.clear();
    clearSessionRevocationStore();
  }
}

export default UserRepository;
