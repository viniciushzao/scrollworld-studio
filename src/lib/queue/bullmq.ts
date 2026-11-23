/**
 * BullMQ Distributed Queue & Redis Pub/Sub Telemetry Bridge (ADR-001)
 * Coordinates distributed rendering jobs between Next.js Web and standalone FFmpeg workers.
 */

import { Queue, Worker, Job, JobsOptions } from "bullmq";
import { EventEmitter } from "events";
import { getRedisClient, getRedisPublisher, createRedisSubscriber, createRedisWorkerClient, isRedisAvailable } from "./redis";
import { GenerationJobPayload, PipelineProgressEvent, isCancellationError } from "./types";

export const VIDEO_PIPELINE_QUEUE_NAME = "video-pipeline-queue";
export const JOB_EVENT_CHANNEL_PREFIX = "events:job:";
export const JOB_ABORT_CHANNEL = "events:job-abort";

const globalForBullMq = globalThis as unknown as {
  __pipelineQueueInstance?: Queue<GenerationJobPayload>;
  __pipelineWorkerInstance?: Worker<GenerationJobPayload>;
  __localEventBus?: EventEmitter;
};

/**
 * In-memory fallback event bus for single-node / local-dev setups
 */
function getLocalEventBus(): EventEmitter {
  if (!globalForBullMq.__localEventBus) {
    const bus = new EventEmitter();
    bus.setMaxListeners(500);
    globalForBullMq.__localEventBus = bus;
  }
  return globalForBullMq.__localEventBus;
}

/**
 * Returns the singleton BullMQ Queue instance for video rendering pipelines.
 */
export function getVideoPipelineQueue(): Queue<GenerationJobPayload> {
  if (!globalForBullMq.__pipelineQueueInstance) {
    const redis = getRedisClient();
    globalForBullMq.__pipelineQueueInstance = new Queue<GenerationJobPayload>(VIDEO_PIPELINE_QUEUE_NAME, {
      connection: redis,
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 3000,
        },
        removeOnComplete: {
          count: 500,
          age: 86400, // 24 hours
        },
        removeOnFail: {
          count: 1000,
          age: 604800, // 7 days
        },
      },
    });
  }

  return globalForBullMq.__pipelineQueueInstance;
}

/**
 * Enqueues a generation job into the distributed BullMQ queue.
 */
export async function enqueueVideoPipelineJob(
  payload: GenerationJobPayload,
  options?: JobsOptions
): Promise<Job<GenerationJobPayload>> {
  const queue = getVideoPipelineQueue();
  const job = await queue.add(
    `pipeline-${payload.projectId}-${Date.now()}`,
    payload,
    {
      jobId: payload.jobId,
      ...options,
    }
  );
  return job;
}

type RedisClientInstance = ReturnType<typeof getRedisPublisher>;
type RedisSubscriberInstance = ReturnType<typeof createRedisSubscriber>;

async function ensurePublisherReady(
  publisher: RedisClientInstance,
  timeoutMs = 1000
): Promise<boolean> {
  const initialStatus: string = publisher.status;
  if (initialStatus === "ready" || initialStatus === "connecting" || initialStatus === "connect") {
    return true;
  }
  if (initialStatus === "end" || initialStatus === "close") {
    return false;
  }
  if (initialStatus === "wait") {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      await Promise.race([
        publisher.connect().catch(() => {}),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, timeoutMs);
        }),
      ]);
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }
  const finalStatus: string = publisher.status;
  return finalStatus === "ready" || finalStatus === "connecting" || finalStatus === "connect";
}

/**
 * Publishes real-time telemetry events to the Redis Pub/Sub channel 'events:job:<jobId>'
 * and mirrors them to the local in-memory event bus.
 */
export async function publishJobEvent(
  jobId: string,
  event: PipelineProgressEvent
): Promise<void> {
  const channel = `${JOB_EVENT_CHANNEL_PREFIX}${jobId}`;
  const serialized = JSON.stringify(event);

  // 1. Emit on local in-process event bus
  getLocalEventBus().emit(channel, event);

  // 2. Publish to distributed Redis Pub/Sub
  try {
    const publisher = getRedisPublisher();
    if (await ensurePublisherReady(publisher)) {
      await publisher.publish(channel, serialized);
    }
  } catch {
    // Redis offline in local dev: silent fallback to in-memory bus
  }
}

/**
 * Publishes a job cancellation signal to both the local bus and distributed Redis.
 */
export async function publishAbortJob(jobId: string): Promise<void> {
  getLocalEventBus().emit(JOB_ABORT_CHANNEL, jobId);
  try {
    const publisher = getRedisPublisher();
    if (await ensurePublisherReady(publisher)) {
      await publisher.publish(JOB_ABORT_CHANNEL, JSON.stringify({ jobId }));
    }
  } catch {
    // Fallback to local
  }
}

/**
 * Subscribes to distributed job cancellation signals across nodes.
 */
export function subscribeAbortChannel(onAbort: (jobId: string) => void): () => void {
  const localEventBus = getLocalEventBus();
  const localHandler = (targetJobId: string) => onAbort(targetJobId);
  localEventBus.on(JOB_ABORT_CHANNEL, localHandler);

  let subscriber: RedisSubscriberInstance | null = null;
  let isClosed = false;

  try {
    subscriber = createRedisSubscriber();
    subscriber.subscribe(JOB_ABORT_CHANNEL, (err?: Error | null) => {
      if (err) {}
    });

    subscriber.on("message", (ch: string, message: string) => {
      if (ch === JOB_ABORT_CHANNEL && !isClosed) {
        try {
          const parsed = JSON.parse(message);
          if (parsed?.jobId) onAbort(parsed.jobId);
        } catch {}
      }
    });
  } catch {}

  return () => {
    if (isClosed) return;
    isClosed = true;
    localEventBus.off(JOB_ABORT_CHANNEL, localHandler);
    if (subscriber) {
      subscriber.unsubscribe(JOB_ABORT_CHANNEL).catch(() => {});
      subscriber.quit().catch(() => subscriber?.disconnect());
      subscriber = null;
    }
  };
}

/**
 * Subscribes to real-time progress events for a specific job across distributed nodes.
 * Connects to Redis Pub/Sub with automatic fallback to local EventEmitter.
 */
export function subscribeJobEvents(
  jobId: string,
  listener: (event: PipelineProgressEvent) => void
): () => void {
  const channel = `${JOB_EVENT_CHANNEL_PREFIX}${jobId}`;

  // 1. Local event listener
  const localEventBus = getLocalEventBus();
  const localHandler = (evt: PipelineProgressEvent) => listener(evt);
  localEventBus.on(channel, localHandler);

  let subscriber: RedisSubscriberInstance | null = null;
  let isClosed = false;

  // 2. Distributed Redis Subscriber
  try {
    subscriber = createRedisSubscriber();
    subscriber.subscribe(channel, (err?: Error | null) => {
      if (err) {
        // Fallback to local
      }
    });

    subscriber.on("message", (ch: string, message: string) => {
      if (ch === channel && !isClosed) {
        try {
          const parsed = JSON.parse(message);
          listener(parsed);
        } catch {}
      }
    });
  } catch (err) {
    // Fallback to local bus
  }

  return () => {
    if (isClosed) return;
    isClosed = true;

    localEventBus.off(channel, localHandler);

    if (subscriber) {
      subscriber.unsubscribe(channel).catch(() => {});
      subscriber.quit().catch(() => subscriber?.disconnect());
      subscriber = null;
    }
  };
}

/**
 * Creates and starts a standalone BullMQ Worker processor for the video pipeline.
 */
export function createVideoPipelineWorker(concurrency = 2): Worker<GenerationJobPayload> {
  if (globalForBullMq.__pipelineWorkerInstance) {
    return globalForBullMq.__pipelineWorkerInstance;
  }
  const workerRedis = createRedisWorkerClient();

  const worker = new Worker<GenerationJobPayload>(
    VIDEO_PIPELINE_QUEUE_NAME,
    async (job: Job<GenerationJobPayload>) => {
      const payload = job.data;
      const maxAttempts = job.opts?.attempts || 1;
      const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts;
      try {
        const { orchestrator } = await import("./orchestrator");
        await orchestrator.executeJob(payload, { isFinalAttempt, job });
      } catch (err: unknown) {
        if (isCancellationError(err)) {
          await job.discard();
        }
        throw err;
      }
    },
    {
      connection: workerRedis,
      concurrency: concurrency,
      lockDuration: 1800000, // 30 minutes lock duration for multi-stage AI + FFmpeg compute tasks
      stalledInterval: 60000,
      maxStalledCount: 2,
    }
  );

  worker.on("failed", async (job, err) => {
    if (!job?.data) return;
    const maxAttempts = job.opts?.attempts || 1;
    const isStalledOrFinal = job.attemptsMade >= maxAttempts || /stall/i.test(err?.message || "");
    if (!isStalledOrFinal) return;
    try {
      const { ProjectRepository, JobRepository, CreditRepository } = await import("@/lib/db/repository");
      const { orchestrator } = await import("./orchestrator");
      await ProjectRepository.releaseRenderLock(job.data.projectId, "FAILED").catch(() => {});
      await JobRepository.updateProgress(job.data.jobId, {
        stage: "FAILED",
        progress: 0,
        error: err?.message || "Job failed or stalled",
        status: "FAILED",
      }).catch(() => {});
      const targetUserId = job.data.chargedUserId || job.data.userId;
      if (targetUserId && !targetUserId.startsWith("guest")) {
        const econ = orchestrator.calculateUnitEconomics(
          job.data.sceneCount || 6,
          job.data.mode,
          job.data.creationMode || "prompt"
        );
        const refundAmount = job.data.chargedCostUsd ?? econ.totalCostUsd;
        if (refundAmount > 0) {
          await CreditRepository.addCredits(
            targetUserId,
            refundAmount,
            `Automatic refund for terminal/stalled job ${job.data.jobId}`,
            `refund_${job.data.chargeReferenceId || job.data.jobId}`
          ).catch(() => {});
        }
      }
    } catch {}
  });

  worker.on("error", (err) => {
    // Worker level error
  });

  globalForBullMq.__pipelineWorkerInstance = worker;
  return worker;
}
