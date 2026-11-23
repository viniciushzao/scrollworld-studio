/**
 * Account Repository for ScrollWorld Studio
 * Manages OAuth (Google, GitHub) accounts and credentials accounts with Prisma PostgreSQL 16
 * and high-fidelity in-memory fallback with bounded caches and account hijack protection.
 */

import * as crypto from "crypto";
import { prisma, isDatabaseConfigured } from "./prisma";
import { BoundedMap } from "./BoundedMap";

export interface DBAccount {
  id: string;
  userId: string;
  type: string;
  provider: string;
  providerAccountId: string;
  refresh_token?: string | null;
  access_token?: string | null;
  expires_at?: number | null;
  token_type?: string | null;
  scope?: string | null;
  id_token?: string | null;
  session_state?: string | null;
}

export type AccountRecord = DBAccount;

const gAccount = globalThis as unknown as {
  __accountRepoStore?: { inMemoryAccounts: BoundedMap<string, DBAccount> };
};
if (!gAccount.__accountRepoStore) {
  gAccount.__accountRepoStore = {
    inMemoryAccounts: new BoundedMap<string, DBAccount>(500),
  };
}
const inMemoryAccounts: BoundedMap<string, DBAccount> = gAccount.__accountRepoStore.inMemoryAccounts;

function makeAccountKey(provider: string, providerAccountId: string): string {
  return `${provider.toLowerCase()}:${providerAccountId}`;
}

export class AccountRepository {
  /**
   * Finds an account by provider and provider's unique account ID
   */
  public static async findByProvider(
    provider: string,
    providerAccountId: string
  ): Promise<DBAccount | null> {
    const key = makeAccountKey(provider, providerAccountId);

    if (isDatabaseConfigured()) {
      try {
        const account = await prisma.account.findUnique({
          where: {
            provider_providerAccountId: {
              provider,
              providerAccountId,
            },
          },
        });
        if (account) return account as DBAccount;
      } catch {}
    }

    return inMemoryAccounts.get(key) || null;
  }

  /**
   * Finds all linked accounts for a given user ID
   */
  public static async findByUserId(userId: string): Promise<DBAccount[]> {
    if (isDatabaseConfigured()) {
      try {
        const accounts = await prisma.account.findMany({
          where: { userId },
        });
        if (accounts) return accounts as DBAccount[];
      } catch {}
    }

    const matches: DBAccount[] = [];
    for (const acc of inMemoryAccounts.values()) {
      if (acc.userId === userId) {
        matches.push(acc);
      }
    }
    return matches;
  }

  /**
   * Upserts an account link (OAuth or Credentials) with account hijacking prevention
   */
  public static async upsertAccount(data: {
    userId: string;
    type: string;
    provider: string;
    providerAccountId: string;
    refresh_token?: string | null;
    access_token?: string | null;
    expires_at?: number | null;
    token_type?: string | null;
    scope?: string | null;
    id_token?: string | null;
    session_state?: string | null;
  }): Promise<DBAccount> {
    const key = makeAccountKey(data.provider, data.providerAccountId);
    const id = `acc_${crypto.randomBytes(8).toString("hex")}`;

    if (isDatabaseConfigured()) {
      try {
        // High Fix: Check if account already exists with a different userId
        const existing = await prisma.account.findUnique({
          where: {
            provider_providerAccountId: {
              provider: data.provider,
              providerAccountId: data.providerAccountId,
            },
          },
        });

        if (existing && existing.userId !== data.userId) {
          throw new Error("Account linking conflict: account already bound to a different user");
        }

        const dbAccount = await prisma.account.upsert({
          where: {
            provider_providerAccountId: {
              provider: data.provider,
              providerAccountId: data.providerAccountId,
            },
          },
          update: {
            type: data.type,
            refresh_token: data.refresh_token,
            access_token: data.access_token,
            expires_at: data.expires_at,
            token_type: data.token_type,
            scope: data.scope,
            id_token: data.id_token,
            session_state: data.session_state,
          },
          create: {
            id,
            userId: data.userId,
            type: data.type,
            provider: data.provider,
            providerAccountId: data.providerAccountId,
            refresh_token: data.refresh_token,
            access_token: data.access_token,
            expires_at: data.expires_at,
            token_type: data.token_type,
            scope: data.scope,
            id_token: data.id_token,
            session_state: data.session_state,
          },
        });

        if (process.env.NODE_ENV !== "production") {
          inMemoryAccounts.set(key, dbAccount as DBAccount);
        }
        return dbAccount as DBAccount;
      } catch (err: any) {
        if (err?.message?.includes("Account linking conflict")) {
          throw err;
        }
        if (err?.code === "P2002" || err?.message?.includes("Unique constraint")) {
          throw err;
        }
      }
    }

    const existingMem = inMemoryAccounts.get(key);
    if (existingMem && existingMem.userId !== data.userId) {
      throw new Error("Account linking conflict: account already bound to a different user");
    }

    const account: DBAccount = {
      id: existingMem?.id || id,
      userId: existingMem?.userId || data.userId,
      type: data.type,
      provider: data.provider,
      providerAccountId: data.providerAccountId,
      refresh_token: data.refresh_token ?? existingMem?.refresh_token ?? null,
      access_token: data.access_token ?? existingMem?.access_token ?? null,
      expires_at: data.expires_at ?? existingMem?.expires_at ?? null,
      token_type: data.token_type ?? existingMem?.token_type ?? null,
      scope: data.scope ?? existingMem?.scope ?? null,
      id_token: data.id_token ?? existingMem?.id_token ?? null,
      session_state: data.session_state ?? existingMem?.session_state ?? null,
    };

    inMemoryAccounts.set(key, account);
    return account;
  }

  /**
   * Saves password hash for credentials authentication
   */
  public static async saveCredentials(
    userId: string,
    email: string,
    passwordHash: string
  ): Promise<DBAccount> {
    const normalizedEmail = email.toLowerCase().trim();
    return this.upsertAccount({
      userId,
      type: "credentials",
      provider: "credentials",
      providerAccountId: normalizedEmail,
      access_token: passwordHash,
    });
  }

  /**
   * Retrieves credentials account by email
   */
  public static async getCredentials(email: string): Promise<DBAccount | null> {
    const normalizedEmail = email.toLowerCase().trim();
    return this.findByProvider("credentials", normalizedEmail);
  }

  /**
   * Clears in-memory accounts for test isolation
   */
  public static clearInMemory(): void {
    inMemoryAccounts.clear();
  }
}

export default AccountRepository;
