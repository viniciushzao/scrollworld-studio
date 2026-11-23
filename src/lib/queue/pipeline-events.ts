/**
 * ScrollWorld Video Pipeline Event Bus & Telemetry Broadcaster
 * Handles real-time DAG telemetry across in-memory EventEmitter, BullMQ, and Redis Pub/Sub.
 */

import { EventEmitter } from "events";
import { JobRepository } from "@/lib/db/repository";
import { PipelineProgressEvent, GenerationJobPayload } from "./types";
import { publishJobEvent, publishAbortJob, subscribeAbortChannel } from "./bullmq";

export class PipelineEventBroadcaster {
  private emitter = new EventEmitter();
  private abortControllers = new Map<string, AbortController>();
  private unsubscribeAbort?: () => void;

  constructor() {
    this.emitter.setMaxListeners(200);
    this.unsubscribeAbort = subscribeAbortChannel((targetJobId: string) => {
      this.cancelLocal(targetJobId);
    });
  }

  public registerAbortController(jobId: string, controller: AbortController): void {
    this.abortControllers.set(jobId, controller);
  }

  public getAbortSignal(jobId: string): AbortSignal {
    let controller = this.abortControllers.get(jobId);
    if (!controller) {
      controller = new AbortController();
      this.abortControllers.set(jobId, controller);
    }
    return controller.signal;
  }

  public removeAbortController(jobId: string): void {
    this.abortControllers.delete(jobId);
  }

  public cancelLocal(jobId: string): boolean {
    const controller = this.abortControllers.get(jobId);
    if (controller) {
      controller.abort();
      this.abortControllers.delete(jobId);
      return true;
    }
    return false;
  }

  public cancelJob(jobId: string): boolean {
    const localCancelled = this.cancelLocal(jobId);
    publishAbortJob(jobId).catch(() => {});
    return localCancelled;
  }

  public cancelAllActive(reason?: string): void {
    for (const [jobId, controller] of this.abortControllers.entries()) {
      controller.abort(reason);
      if (reason !== "WORKER_SHUTDOWN") {
        publishAbortJob(jobId).catch(() => {});
      }
    }
    this.abortControllers.clear();
  }

  public dispose(): void {
    if (this.unsubscribeAbort) {
      this.unsubscribeAbort();
      this.unsubscribeAbort = undefined;
    }
    this.cancelAllActive();
  }

  public subscribe(
    jobId: string,
    listener: (event: PipelineProgressEvent) => void
  ): () => void {
    const eventName = `job:${jobId}`;
    this.emitter.on(eventName, listener);
    return () => {
      this.emitter.off(eventName, listener);
    };
  }

  public async emitProgress(
    payload: GenerationJobPayload,
    event: Omit<PipelineProgressEvent, "jobId" | "projectId" | "timestamp">
  ): Promise<void> {
    const fullEvent: PipelineProgressEvent = {
      ...event,
      jobId: payload.jobId,
      projectId: payload.projectId,
      timestamp: Date.now(),
    };

    // 1. Emit on local memory bus for SSE and direct listeners
    this.emitter.emit(`job:${payload.jobId}`, fullEvent);

    // 2. Publish to Redis Pub/Sub distributed telemetry channel
    try {
      await publishJobEvent(payload.jobId, fullEvent);
    } catch {
      // Non-fatal if Redis is unavailable in standalone dev mode
    }

    // 3. Persist log entry in database
    await JobRepository.appendLog(
      payload.jobId,
      event.error ? "ERROR" : "INFO",
      event.stage,
      event.message,
      { progress: event.progress, cost: event.estimatedCostUsd }
    );

    // 4. Update job checkpoint state in database
    await JobRepository.updateProgress(payload.jobId, {
      stage: event.stage,
      progress: event.progress,
      estimatedCostUsd: event.estimatedCostUsd,
      totalTokensUsed: event.totalTokensUsed,
      previewUrl: event.previewUrl,
      activeSceneIndex: event.activeSceneIndex,
      error: event.error,
      status:
        event.stage === "COMPLETED"
          ? "COMPLETED"
          : event.stage === "FAILED"
          ? "FAILED"
          : event.stage === "CANCELLED"
          ? "CANCELLED"
          : "RUNNING",
    });
  }
}

export const pipelineEvents = new PipelineEventBroadcaster();
