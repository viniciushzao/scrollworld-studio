/**
 * Resilient Prisma Client Loader & Connection Pool Configuration
 * Configures connection pool bounds for PostgreSQL and provides graceful fallback stubs.
 */

let prismaInstance: any = null;
let pgPoolInstance: any = null;

const gPrismaState = globalThis as unknown as { __dbCircuitOpenUntil?: number };
if (typeof gPrismaState.__dbCircuitOpenUntil === "undefined") {
  gPrismaState.__dbCircuitOpenUntil = 0;
}

export const PG_POOL_CONFIG = {
  max: Number(process.env.PG_POOL_MAX) || 50,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: Number(process.env.PG_POOL_TIMEOUT_MS) || 10_000,
};

export function isDatabaseConfigured(): boolean {
  if (
    process.env.NODE_ENV !== "production" &&
    Date.now() < (gPrismaState.__dbCircuitOpenUntil || 0)
  ) {
    return false;
  }
  return Boolean(
    process.env.DATABASE_URL &&
    process.env.DATABASE_URL.trim() !== "" &&
    !process.env.DATABASE_URL.includes("placeholder")
  );
}

function tripCircuitIfUnreachable(err: any): void {
  if (process.env.NODE_ENV === "production") return;
  const msg = String(err?.message || "");
  if (
    err?.code === "P1001" ||
    err?.errorCode === "P1001" ||
    msg.includes("Can't reach database server") ||
    msg.includes("ECONNREFUSED")
  ) {
    gPrismaState.__dbCircuitOpenUntil = Date.now() + 10_000;
  }
}

if (typeof process !== "undefined" && typeof process.once === "function") {
  const closePgPool = async () => {
    if (pgPoolInstance && typeof pgPoolInstance.end === "function") {
      try {
        await pgPoolInstance.end();
      } catch {}
      pgPoolInstance = null;
    }
  };
  process.once("SIGTERM", closePgPool);
  process.once("SIGINT", closePgPool);
}

export function getPgPool(): any {
  if (pgPoolInstance) return pgPoolInstance;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Pool } = require("pg");
    pgPoolInstance =
      (globalThis as any).pgPool ||
      new Pool({
        connectionString: process.env.DATABASE_URL,
        ...PG_POOL_CONFIG,
      });
    if (process.env.NODE_ENV !== "production") {
      (globalThis as any).pgPool = pgPoolInstance;
    }
  } catch {
    pgPoolInstance = null;
  }
  return pgPoolInstance;
}

try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { PrismaClient } = require("@prisma/client");

  const clientOptions: any = {
    log: process.env.NODE_ENV === "production" ? ["error"] : [],
  };

  try {
    const pool = getPgPool();
    if (pool) {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { PrismaPg } = require("@prisma/adapter-pg");
      clientOptions.adapter = new PrismaPg(pool);
    }
  } catch {
    // adapter-pg not installed, standard Prisma engine will connect directly
  }

  const rawClient = (globalThis as any).rawPrisma || new PrismaClient(clientOptions);
  if (process.env.NODE_ENV !== "production") {
    (globalThis as any).rawPrisma = rawClient;
  }

  prismaInstance = new Proxy(rawClient, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value === "function") {
        return (...args: any[]) => {
          const res = value.apply(target, args);
          if (res && typeof res.catch === "function") {
            return res.catch((err: any) => {
              tripCircuitIfUnreachable(err);
              throw err;
            });
          }
          return res;
        };
      }
      if (value && typeof value === "object" && !String(prop).startsWith("$")) {
        return new Proxy(value, {
          get(modelTarget, methodProp, modelReceiver) {
            const fn = Reflect.get(modelTarget, methodProp, modelReceiver);
            if (typeof fn === "function") {
              return (...args: any[]) => {
                const res = fn.apply(modelTarget, args);
                if (res && typeof res.catch === "function") {
                  return res.catch((err: any) => {
                    tripCircuitIfUnreachable(err);
                    throw err;
                  });
                }
                return res;
              };
            }
            return fn;
          },
        });
      }
      return value;
    },
  });
} catch {
  prismaInstance = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "$queryRaw" || prop === "$executeRaw" || prop === "$transaction") {
          return () => Promise.reject(new Error("Prisma client is uninitialized or offline"));
        }
        return new Proxy(
          {},
          {
            get(_t, method) {
              return () =>
                Promise.reject(
                  new Error(`Prisma.${String(prop)}.${String(method)} unavailable (client offline)`)
                );
            },
          }
        );
      },
    }
  );
}

declare global {
  var prisma: any | undefined;
  var rawPrisma: any | undefined;
  var pgPool: any | undefined;
}

export const prisma = prismaInstance;
if (process.env.NODE_ENV !== "production") {
  (globalThis as any).prisma = prisma;
}
export default prisma;
