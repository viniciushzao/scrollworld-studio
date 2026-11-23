/**
 * Generation Job Repository
 * Manages pipeline execution state, telemetry logs, and progress checkpoints.
 */

import crypto from "node:crypto";
import { prisma, isDatabaseConfigured } from "./prisma";
import { BoundedMap } from "./BoundedMap";
import { PipelineStage, LogLevel } from "@/lib/queue/types";
import { sanitizePII } from "@/lib/analytics/pii-sanitizer";

export interface DBJobLog {
  id: string;
  jobId: string;
  level: LogLevel;
  stage: string;
  message: string;
  metadata?: any;
  timestamp: Date;
}

export interface DBGenerationJob {
  id: string;
  projectId: string;
  type: "FULL_PIPELINE" | "INTAKE" | "STILLS" | "DIVES" | "CONNECTORS" | "TRANSCODE";
  status: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";
  currentStage: PipelineStage | string;
  progress: number;
  estimatedCostUsd: number;
  totalTokensUsed: number;
  activeSceneIndex?: number | null;
  totalScenes: number;
  previewUrl?: string | null;
  error?: string | null;
  startedAt?: Date | null;
  completedAt?: Date | null;
  logs?: DBJobLog[];
  createdAt: Date;
  updatedAt: Date;
}

export type JobRecord = DBGenerationJob;
export type JobLogRecord = DBJobLog;

const gJob = globalThis as unknown as {
  __jobRepoStore?: {
    memoryJobs: BoundedMap<string, DBGenerationJob>;
    memoryLogs: BoundedMap<string, DBJobLog[]>;
  };
};

if (!gJob.__jobRepoStore) {
  gJob.__jobRepoStore = {
    memoryJobs: new BoundedMap<string, DBGenerationJob>(500),
    memoryLogs: new BoundedMap<string, DBJobLog[]>(500),
  };
}

const memoryJobs: BoundedMap<string, DBGenerationJob> = gJob.__jobRepoStore.memoryJobs;
const memoryLogs: BoundedMap<string, DBJobLog[]> = gJob.__jobRepoStore.memoryLogs;

export class GenerationJobRepository {
  static async createJob(
    projectId: string,
    type: "FULL_PIPELINE" | "INTAKE" | "STILLS" | "DIVES" | "CONNECTORS" | "TRANSCODE" = "FULL_PIPELINE",
    totalScenes: number = 6
  ): Promise<DBGenerationJob> {
    const job: DBGenerationJob = {
      id: `job_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
      projectId,
      type,
      status: "PENDING",
      currentStage: "PENDING",
      progress: 0.0,
      estimatedCostUsd: 0.0,
      totalTokensUsed: 0,
      totalScenes,
      startedAt: null,
      logs: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (isDatabaseConfigured()) {
      try {
        await prisma.generationJob.create({
          data: {
            id: job.id,
            projectId: job.projectId,
            type: job.type as any,
            status: job.status as any,
            currentStage: job.currentStage,
            progress: job.progress,
            totalScenes: job.totalScenes,
            startedAt: job.startedAt,
          },
        });
        if (process.env.NODE_ENV !== "production") {
          memoryJobs.set(job.id, job);
          memoryLogs.set(job.id, []);
        }
        return job;
      } catch {}
    }

    memoryJobs.set(job.id, job);
    memoryLogs.set(job.id, []);
    return job;
  }

  static async findById(jobId: string): Promise<DBGenerationJob | null> {
    if (isDatabaseConfigured()) {
      try {
        const dbJob = await prisma.generationJob.findUnique({
          where: { id: jobId },
          include: { logs: { orderBy: { timestamp: "desc" }, take: 50 } },
        });
        if (dbJob) return dbJob as unknown as DBGenerationJob;
      } catch {}
    }

    const job = memoryJobs.get(jobId);
    if (!job) return null;
    job.logs = memoryLogs.get(jobId) || [];
    return job;
  }

  static async updateProgress(
    jobId: string,
    data: {
      stage: PipelineStage | string;
      progress: number;
      estimatedCostUsd?: number;
      totalTokensUsed?: number;
      previewUrl?: string;
      activeSceneIndex?: number;
      error?: string;
      status?: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";
    }
  ): Promise<void> {
    const job = memoryJobs.get(jobId);
    if (job) {
      job.currentStage = data.stage;
      job.progress = data.progress;
      if (data.estimatedCostUsd !== undefined) job.estimatedCostUsd = data.estimatedCostUsd;
      if (data.totalTokensUsed !== undefined) job.totalTokensUsed = data.totalTokensUsed;
      if (data.previewUrl !== undefined) job.previewUrl = data.previewUrl;
      if (data.activeSceneIndex !== undefined) job.activeSceneIndex = data.activeSceneIndex;
      if (data.error !== undefined) job.error = data.error;
      if (data.status) job.status = data.status;
      if (data.status === "COMPLETED" || data.status === "FAILED" || data.status === "CANCELLED") {
        job.completedAt = new Date();
      }
      job.updatedAt = new Date();
    }

    if (isDatabaseConfigured()) {
      try {
        await prisma.generationJob.update({
          where: { id: jobId },
          data: {
            currentStage: data.stage,
            progress: data.progress,
            estimatedCostUsd: data.estimatedCostUsd,
            totalTokensUsed: data.totalTokensUsed,
            previewUrl: data.previewUrl,
            activeSceneIndex: data.activeSceneIndex,
            error: data.error,
            status: data.status as any,
            completedAt:
              data.status === "COMPLETED" || data.status === "FAILED" || data.status === "CANCELLED"
                ? new Date()
                : undefined,
          },
        });
      } catch {}
    }
  }

  static async appendLog(
    jobId: string,
    level: LogLevel,
    stage: string,
    message: string,
    metadata?: any
  ): Promise<DBJobLog> {
    const sanitizedMsg = typeof message === "string" ? sanitizePII(message) : String(message);
    const sanitizedMeta = metadata !== undefined && metadata !== null ? sanitizePII(metadata) : metadata;

    const log: DBJobLog = {
      id: `log_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
      jobId,
      level,
      stage,
      message: sanitizedMsg,
      metadata: sanitizedMeta,
      timestamp: new Date(),
    };

    const existingLogs = memoryLogs.get(jobId) || [];
    existingLogs.unshift(log);
    memoryLogs.set(jobId, existingLogs.slice(0, 100));

    if (isDatabaseConfigured()) {
      try {
        await prisma.jobLog.create({
          data: {
            id: log.id,
            jobId,
            level: level as any,
            stage,
            message: sanitizedMsg,
            metadata: sanitizedMeta,
          },
        });
      } catch {}
    }

    return log;
  }

  static clearInMemory(): void {
    memoryJobs.clear();
    memoryLogs.clear();
  }
}

export const JobRepository = GenerationJobRepository;
export default GenerationJobRepository;
