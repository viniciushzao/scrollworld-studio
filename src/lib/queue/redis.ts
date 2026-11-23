/**
 * Resilient Redis Connection Manager & Singleton (IORedis)
 * Optimized for BullMQ distributed queues, Pub/Sub event streams, and automatic reconnections.
 */

import Redis, { RedisOptions } from "ioredis";

const DEFAULT_REDIS_URL = "redis://localhost:6379";

export function getRedisUrl(): string {
  return process.env.REDIS_URL || DEFAULT_REDIS_URL;
}

export function getBaseRedisOptions(): RedisOptions {
  return {
    maxRetriesPerRequest: null, // Required by BullMQ
    enableReadyCheck: true,
    autoResubscribe: true,
    autoResendUnfulfilledCommands: true,
    lazyConnect: true,
    connectTimeout: 10000,
    keepAlive: 30000,
    retryStrategy(times: number): number | null {
      const delay = Math.min(times * 150, 3000);
      return delay;
    },
    reconnectOnError(err: Error): boolean {
      const targetErrors = ["READONLY", "ECONNRESET", "ETIMEDOUT", "EPIPE"];
      return targetErrors.some((target) => err.message.includes(target));
    },
  };
}

interface RedisGlobalState {
  redisClient?: Redis;
  redisPublisher?: Redis;
}

const globalForRedis = globalThis as unknown as RedisGlobalState;

/**
 * Returns the shared singleton Redis client instance.
 */
export function getRedisClient(): Redis {
  if (!globalForRedis.redisClient) {
    const redisUrl = getRedisUrl();
    const client = new Redis(redisUrl, getBaseRedisOptions());

    client.on("error", (error) => {
      // Suppress unhandled crash on offline redis in local dev
      if (process.env.NODE_ENV !== "production") {
        // Soft debug log in dev
      }
    });

    globalForRedis.redisClient = client;
  }

  return globalForRedis.redisClient;
}

/**
 * Returns a dedicated publisher client or the shared client.
 */
export function getRedisPublisher(): Redis {
  if (!globalForRedis.redisPublisher) {
    const redisUrl = getRedisUrl();
    const publisher = new Redis(redisUrl, getBaseRedisOptions());
    publisher.on("error", () => {});
    globalForRedis.redisPublisher = publisher;
  }

  return globalForRedis.redisPublisher;
}

/**
 * Creates a dedicated isolated subscriber client (required for Redis Pub/Sub commands).
 */
export function createRedisSubscriber(): Redis {
  const redisUrl = getRedisUrl();
  const subscriber = new Redis(redisUrl, {
    ...getBaseRedisOptions(),
    lazyConnect: false,
  });

  subscriber.on("error", () => {});
  return subscriber;
}

/**
 * Creates a dedicated isolated client for BullMQ workers to prevent blocking singleton connections.
 */
export function createRedisWorkerClient(): Redis {
  const redisUrl = getRedisUrl();
  const workerClient = new Redis(redisUrl, {
    ...getBaseRedisOptions(),
    lazyConnect: false,
  });

  workerClient.on("error", () => {});
  return workerClient;
}

/**
 * Verifies if Redis is reachable via an active PING within a specified timeout.
 */
export async function isRedisAvailable(timeoutMs = 500): Promise<boolean> {
  const client = getRedisClient();

  if (client.status === "ready") {
    return true;
  }

  if (client.status === "end" || client.status === "close") {
    return false;
  }

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(false);
    }, timeoutMs);

    client
      .ping()
      .then((res) => {
        clearTimeout(timer);
        resolve(res === "PONG");
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(false);
      });
  });
}

/**
 * Gracefully disconnects all Redis singleton connections.
 */
export async function closeRedisConnections(): Promise<void> {
  const promises: Promise<any>[] = [];

  if (globalForRedis.redisClient) {
    promises.push(globalForRedis.redisClient.quit().catch(() => globalForRedis.redisClient?.disconnect()));
    globalForRedis.redisClient = undefined;
  }

  if (globalForRedis.redisPublisher) {
    promises.push(globalForRedis.redisPublisher.quit().catch(() => globalForRedis.redisPublisher?.disconnect()));
    globalForRedis.redisPublisher = undefined;
  }

  await Promise.allSettled(promises);
}
