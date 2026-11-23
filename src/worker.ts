/**
 * ScrollWorld Studio - Autonomous Compute Worker Process (ADR-001)
 * Dedicated background worker executing Gemini Imagen 3, Monid Seedance 2.0,
 * and local FFmpeg 7.x transcoding from BullMQ distributed queue.
 */

import { prisma } from "@/lib/db/prisma";
import { isRedisAvailable, closeRedisConnections } from "@/lib/queue/redis";
import { executeCompleteRetentionPurge } from "@/lib/retention/purge-service";

function sanitizeWorkerErrorMessage(err: unknown): { code?: string; name?: string; message: string } {
  if (!err) return { message: "Unknown error" };
  const errObj = err as { code?: string; name?: string; message?: string; stack?: string };
  const rawMsg = errObj.message || String(err);
  const sanitized = rawMsg
    .replace(/(?:postgres(?:ql)?|redis):\/\/[^\s@]+@/gi, "database://[REDACTED]@")
    .replace(/(?:password|secret|key|token)=([^\s&]+)/gi, "$1=[REDACTED]");
  return {
    code: errObj.code,
    name: errObj.name,
    message: sanitized,
  };
}
import { createVideoPipelineWorker, VIDEO_PIPELINE_QUEUE_NAME } from "@/lib/queue/bullmq";
import { VideoTranscoder } from "@/lib/ffmpeg/encoder";
import { orchestrator } from "@/lib/queue/orchestrator";

const SHUTDOWN_TIMEOUT_MS = 30000;

interface WorkerLogger {
  info: (msg: string, meta?: Record<string, any>) => void;
  warn: (msg: string, meta?: Record<string, any>) => void;
  error: (msg: string, meta?: Record<string, any>) => void;
}

const logger: WorkerLogger = {
  info: (msg, meta) => {
    process.stdout.write(
      JSON.stringify({ level: "INFO", time: new Date().toISOString(), message: msg, ...meta }) + "\n"
    );
  },
  warn: (msg, meta) => {
    process.stdout.write(
      JSON.stringify({ level: "WARN", time: new Date().toISOString(), message: msg, ...meta }) + "\n"
    );
  },
  error: (msg, meta) => {
    process.stderr.write(
      JSON.stringify({ level: "ERROR", time: new Date().toISOString(), message: msg, ...meta }) + "\n"
    );
  },
};

async function bootstrapWorker() {
  logger.info("Initializing ScrollWorld Autonomous Pipeline Worker...", {
    nodeEnv: process.env.NODE_ENV || "development",
    pid: process.pid,
  });

  // 1. Verify Database Connectivity
  try {
    await prisma.$queryRaw`SELECT 1`;
    logger.info("Database connection established successfully (PostgreSQL).");
  } catch (err: any) {
    const sanitized = sanitizeWorkerErrorMessage(err);
    logger.error("Failed to connect to PostgreSQL database.", {
      name: sanitized.name,
      code: sanitized.code,
      message: sanitized.message,
    });
    process.exit(1);
  }

  // 2. Verify Redis Connectivity
  const redisHealthy = await isRedisAvailable(5000);
  if (!redisHealthy) {
    logger.error("Failed to connect to Redis server. Check REDIS_URL environment variable.");
    process.exit(1);
  }
  logger.info("Redis connection established successfully.");

  // 3. Verify FFmpeg Availability
  const transcoder = new VideoTranscoder();
  const ffmpegAvailable = await transcoder.isFfmpegAvailable();
  if (ffmpegAvailable) {
    logger.info("FFmpeg binary detected and verified for hardware/software transcoding.");
  } else {
    logger.warn("FFmpeg binary not detected in PATH; operations requiring local encoding will use fallback.");
  }

  // 4. Initialize BullMQ Worker
  const concurrency = parseInt(process.env.WORKER_CONCURRENCY || "2", 10);
  const worker = createVideoPipelineWorker(concurrency);

  logger.info(`Worker listening on queue '${VIDEO_PIPELINE_QUEUE_NAME}'`, {
    concurrency,
    queue: VIDEO_PIPELINE_QUEUE_NAME,
  });

  // 5. Schedule Automated Data Retention Purge (Every 24 hours)
  const RETENTION_INTERVAL_MS = 24 * 60 * 60 * 1000;
  const purgeTimer = setInterval(async () => {
    try {
      const summary = await executeCompleteRetentionPurge();
      logger.info("Executed scheduled data retention purge.", summary as any);
    } catch (purgeErr) {
      logger.error("Failed to execute data retention purge.", sanitizeWorkerErrorMessage(purgeErr));
    }
  }, RETENTION_INTERVAL_MS);
  purgeTimer.unref();

  executeCompleteRetentionPurge()
    .then((summary) => logger.info("Completed startup data retention purge.", summary as any))
    .catch((purgeErr) => logger.error("Failed startup data retention purge.", sanitizeWorkerErrorMessage(purgeErr)));

  // 6. Setup Graceful Shutdown
  let isShuttingDown = false;

  const gracefulShutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    clearInterval(purgeTimer);

    logger.info(`Received ${signal}. Initiating graceful shutdown (timeout: ${SHUTDOWN_TIMEOUT_MS}ms)...`);

    const abortGraceTimer = setTimeout(() => {
      logger.warn("Shutdown active jobs exceeding grace period (20s). Aborting running child tasks...");
      orchestrator.cancelAllActiveJobs("WORKER_SHUTDOWN");
    }, 20000);

    const forceExitTimer = setTimeout(() => {
      logger.error("Graceful shutdown timed out. Forcing process exit.");
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);

    try {
      // Pause worker from pulling new jobs
      await worker.pause(true);
      // Wait for in-flight jobs to complete or abort
      await worker.close();
      clearTimeout(abortGraceTimer);
      logger.info("BullMQ worker stopped accepting jobs and drained active tasks.");

      // Close Redis connections
      await closeRedisConnections();
      logger.info("Redis connections closed.");

      // Disconnect Prisma
      await prisma.$disconnect();
      logger.info("Database connections disconnected.");

      clearTimeout(forceExitTimer);
      logger.info("Worker shutdown completed cleanly.");
      process.exit(0);
    } catch (err: any) {
      clearTimeout(forceExitTimer);
      logger.error("Error during graceful shutdown.", sanitizeWorkerErrorMessage(err));
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
  process.on("SIGINT", () => gracefulShutdown("SIGINT"));
  process.on("SIGUSR2", () => gracefulShutdown("SIGUSR2"));

  process.on("uncaughtException", (err) => {
    logger.error("Uncaught exception encountered in worker thread.", sanitizeWorkerErrorMessage(err));
    gracefulShutdown("uncaughtException");
  });

  process.on("unhandledRejection", (reason) => {
    logger.error("Unhandled promise rejection encountered in worker thread.", sanitizeWorkerErrorMessage(reason));
  });
}

bootstrapWorker().catch((err) => {
  logger.error("Fatal startup error in worker process.", sanitizeWorkerErrorMessage(err));
  process.exit(1);
});
