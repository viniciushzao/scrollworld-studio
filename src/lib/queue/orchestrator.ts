/**
 * ScrollWorld Studio Pipeline DAG & State Machine Orchestrator (ADR-004)
 * Resumable State Machine with PostgreSQL Checkpoint Persistence.
 * Coordinates: Gemini Stills -> Monid Seedance 2.0 -> Boundary Frame Extraction -> GOP Transcode -> R2 Storage
 */

import {
  ProjectRepository,
  JobRepository,
  CreditRepository,
  SceneRepository,
  DBProject,
  DBScene,
} from "@/lib/db/repository";
import {
  PipelineStage,
  PipelineProgressEvent,
  GenerationJobPayload,
  UnitEconomicsSummary,
  isCancellationError,
} from "./types";
import { GeminiApiClient } from "@/lib/ai/gemini";
import { MonidApiClient } from "@/lib/ai/monid";
import { BoundaryFrameExtractor } from "@/lib/ffmpeg/extractor";
import { VideoTranscoder } from "@/lib/ffmpeg/encoder";
import { isRedisAvailable } from "./redis";
import { enqueueVideoPipelineJob, createVideoPipelineWorker } from "./bullmq";
import { pipelineEvents, PipelineEventBroadcaster } from "./pipeline-events";
import {
  PipelineExecutionContext,
  ExtractedBoundaryAsset,
  executeStage1Stills,
  executeStage2Dives,
  executeStage3Boundaries,
  executeStage4Connectors,
  executeStage5Transcode,
  executeStage6Complete,
} from "./pipeline-stages";

export class VideoPipelineOrchestrator {
  private events: PipelineEventBroadcaster;
  private static readonly MAX_CONCURRENT_LOCAL_DAGS = 2;
  private static activeLocalDags = 0;
  private static localDagQueue: Array<() => Promise<void>> = [];

  private static enqueueLocalDAG(task: () => Promise<void>): void {
    const runNext = () => {
      if (VideoPipelineOrchestrator.activeLocalDags >= VideoPipelineOrchestrator.MAX_CONCURRENT_LOCAL_DAGS) {
        return;
      }
      const nextTask = VideoPipelineOrchestrator.localDagQueue.shift();
      if (!nextTask) return;

      VideoPipelineOrchestrator.activeLocalDags++;
      nextTask().finally(() => {
        VideoPipelineOrchestrator.activeLocalDags--;
        runNext();
      });
    };

    if (VideoPipelineOrchestrator.localDagQueue.length >= 20) {
      throw new Error("System under heavy load: in-process rendering queue is full. Please try again shortly.");
    }

    VideoPipelineOrchestrator.localDagQueue.push(task);
    runNext();
  }

  constructor(eventBroadcaster = pipelineEvents) {
    this.events = eventBroadcaster;
  }

  public cancelJob(jobId: string): boolean {
    return this.events.cancelJob(jobId);
  }

  public cancelAllActiveJobs(reason?: string): void {
    this.events.cancelAllActive(reason);
  }

  public subscribe(
    jobId: string,
    listener: (event: PipelineProgressEvent) => void
  ): () => void {
    return this.events.subscribe(jobId, listener);
  }

  public calculateUnitEconomics(
    sceneCount: number,
    mode: "draft" | "production" = "production",
    creationMode: "prompt" | "custom-images" = "prompt"
  ): UnitEconomicsSummary {
    const isCustom = creationMode === "custom-images";
    const stillsCost = isCustom ? 0.0 : Number((sceneCount * 0.03).toFixed(2));
    const divesCost = isCustom
      ? 0.0
      : mode === "production"
      ? Number((sceneCount * 2.99).toFixed(2))
      : Number((sceneCount * 0.28).toFixed(2));
    const connectorsCount = Math.max(0, sceneCount - 1);
    const connectorsCost = isCustom
      ? Number((connectorsCount * 3.49).toFixed(2))
      : mode === "production"
      ? Number((connectorsCount * 3.49).toFixed(2))
      : Number((connectorsCount * 0.49).toFixed(2));
    const transcodeCost = isCustom ? 0.0 : Number((Math.max(1, connectorsCount) * 0.04).toFixed(2));
    const totalCost = Number((stillsCost + divesCost + connectorsCost + transcodeCost).toFixed(2));
    const totalTokens = isCustom ? 0 : 1200 + sceneCount * 240;

    return {
      stillsCostUsd: stillsCost,
      divesCostUsd: divesCost,
      connectorsCostUsd: connectorsCost,
      transcodeCostUsd: transcodeCost,
      totalCostUsd: totalCost,
      totalGeminiTokens: totalTokens,
    };
  }

  public async startPipeline(
    projectId: string,
    options?: {
      mode?: "draft" | "production";
      aspectRatio?: "16:9" | "9:16";
      forceRegenerate?: boolean;
      creationMode?: "prompt" | "custom-images";
      chargedUserId?: string;
      chargedCostUsd?: number;
      chargeReferenceId?: string;
      previousStatus?: DBProject["status"];
    }
  ): Promise<{ jobId: string; projectId: string; status: string; stage: PipelineStage }> {
    const project = await ProjectRepository.findByIdOrSlug(projectId);
    if (!project) {
      throw new Error(`Project with ID ${projectId} not found`);
    }

    const sceneCount = project.scenes?.length || 6;
    const job = await JobRepository.createJob(project.id, "FULL_PIPELINE", sceneCount);
    const previousStatus: DBProject["status"] =
      options?.previousStatus || (project.status === "GENERATING" ? "DRAFT" : project.status) || "DRAFT";

    if (project.status !== "GENERATING") {
      await ProjectRepository.update(project.id, { status: "GENERATING" }, undefined, { bypassOwnership: true });
    }

    const payload: GenerationJobPayload = {
      jobId: job.id,
      projectId: project.id,
      userId: project.userId || undefined,
      chargedUserId: options?.chargedUserId,
      chargedCostUsd: options?.chargedCostUsd,
      chargeReferenceId: options?.chargeReferenceId,
      previousStatus,
      sceneCount,
      mode: options?.mode || "production",
      aspectRatio: options?.aspectRatio || "16:9",
      forceRegenerate: options?.forceRegenerate ?? false,
      creationMode:
        options?.creationMode ||
        project.creationMode ||
        (project as { settings?: { creationMode?: "prompt" | "custom-images" } }).settings?.creationMode ||
        "prompt",
    };

    try {
      const redisAvailable = await isRedisAvailable();
      if (redisAvailable) {
        if (process.env.ENABLE_EMBEDDED_WORKER === "true") {
          createVideoPipelineWorker();
        }
        await enqueueVideoPipelineJob(payload);
      } else {
        VideoPipelineOrchestrator.enqueueLocalDAG(async () => {
          await this.runDAG(payload, project).catch((err) => {
            console.error(`[Local DAG Runner Error]: ${err?.message || err}`);
          });
        });
      }
    } catch (enqueueErr) {
      await JobRepository.updateProgress(job.id, {
        stage: "FAILED",
        progress: 0,
        error: enqueueErr instanceof Error ? enqueueErr.message : String(enqueueErr),
        status: "FAILED",
      }).catch(() => {});
      if (!options?.previousStatus) {
        await ProjectRepository.releaseRenderLock(project.id, previousStatus).catch(() => {});
      }
      throw enqueueErr;
    }

    return {
      jobId: job.id,
      projectId: project.id,
      status: "RUNNING",
      stage: "STILLS_GENERATING",
    };
  }

  public async executeJob(
    payload: GenerationJobPayload,
    options?: { isFinalAttempt?: boolean; job?: { updateProgress?: (progress: number) => Promise<unknown> } }
  ): Promise<void> {
    const project = await ProjectRepository.findByIdOrSlug(payload.projectId);
    if (!project) {
      const errorMsg = `Project ${payload.projectId} not found for job ${payload.jobId}`;
      const isFinalAttempt = options?.isFinalAttempt !== false;
      console.error(`[VideoPipelineOrchestrator] ${errorMsg}`);

      if (isFinalAttempt) {
        try {
          await this.events.emitProgress(payload, {
            stage: "FAILED",
            stageTitle: "Generation Failed",
            progress: 0,
            totalTokensUsed: 0,
            estimatedCostUsd: 0,
            totalScenes: 0,
            error: errorMsg,
            message: errorMsg,
          });
        } catch {}

        const targetUserId = payload.chargedUserId || payload.userId;
        if (targetUserId && !targetUserId.startsWith("guest")) {
          try {
            const unitEconomics = this.calculateUnitEconomics(
              payload.sceneCount || 6,
              payload.mode,
              payload.creationMode || "prompt"
            );
            const refundUsd = payload.chargedCostUsd ?? unitEconomics.totalCostUsd;
            if (refundUsd > 0) {
              const reason = `Compensating refund for missing project in job ${payload.jobId}`;
              await CreditRepository.addCredits(
                targetUserId,
                refundUsd,
                reason,
                `refund_${payload.chargeReferenceId || payload.jobId}`
              );
            }
          } catch (refundErr) {
            console.error(`[VideoPipelineOrchestrator] Auto-refund failed for missing project:`, refundErr);
          }
        }
      }

      throw new Error(errorMsg);
    }
    await this.runDAG(payload, project, options);
  }

  public async runDAG(
    payload: GenerationJobPayload,
    initialProject: DBProject,
    options?: { isFinalAttempt?: boolean; job?: { updateProgress?: (progress: number) => Promise<unknown> } }
  ): Promise<void> {
    const signal = this.events.getAbortSignal(payload.jobId);
    const initialCreationMode = payload.creationMode || initialProject.creationMode || "prompt";
    let project = initialProject;
    let sceneCount = initialProject.scenes?.length || payload.sceneCount || 6;
    let totalCost = payload.chargedCostUsd ?? this.calculateUnitEconomics(sceneCount, payload.mode, initialCreationMode).totalCostUsd;
    let ctx: PipelineExecutionContext = {
      payload,
      project,
      scenes: initialProject.scenes || [],
      sceneCount,
      currentCost: 0.0,
      billableCost: 0.0,
      currentTokens: initialCreationMode === "custom-images" ? 0 : 1200,
      events: this.events,
      signal,
      bullmqJob: options?.job,
    };

    try {
      project = (await ProjectRepository.findByIdOrSlug(payload.projectId)) || initialProject;
      const scenes: DBScene[] = project.scenes || [];
      sceneCount = scenes.length || 6;

      const settingsObj = (project as { settings?: { creationMode?: "prompt" | "custom-images" } }).settings;
      const creationMode = payload.creationMode || project.creationMode || settingsObj?.creationMode || "prompt";
      const economics = this.calculateUnitEconomics(sceneCount, payload.mode, creationMode);
      totalCost = payload.chargedCostUsd ?? economics.totalCostUsd;

      ctx = {
        payload,
        project,
        scenes,
        sceneCount,
        currentCost: 0.0,
        billableCost: 0.0,
        currentTokens: creationMode === "custom-images" ? 0 : 1200,
        events: this.events,
        signal,
        bullmqJob: options?.job,
      };

      const geminiClient = new GeminiApiClient();
      const monidClient = new MonidApiClient();
      const boundaryExtractor = new BoundaryFrameExtractor();
      const transcoder = new VideoTranscoder();

      const diveVideos: string[] = [];
      const boundaryAssets: ExtractedBoundaryAsset[] = [];

      // Stage 1: Stills
      await executeStage1Stills(ctx, geminiClient);
      if (options?.job?.updateProgress) await options.job.updateProgress(25).catch(() => {});

      // Stage 2: Dives
      await executeStage2Dives(ctx, monidClient, diveVideos);
      if (options?.job?.updateProgress) await options.job.updateProgress(50).catch(() => {});

      // Stage 3: Boundary Frame Extraction + R2 Upload
      await executeStage3Boundaries(ctx, boundaryExtractor, diveVideos, boundaryAssets);
      if (options?.job?.updateProgress) await options.job.updateProgress(70).catch(() => {});

      // Stage 4: Connectors Synthesis
      await executeStage4Connectors(ctx, monidClient, boundaryAssets);
      if (options?.job?.updateProgress) await options.job.updateProgress(85).catch(() => {});

      // Stage 5: FFmpeg GOP 8 Transcoding + R2 Upload & Local Temp Cleanup
      await executeStage5Transcode(ctx, transcoder);
      if (options?.job?.updateProgress) await options.job.updateProgress(95).catch(() => {});

      // Stage 6: Completion
      await executeStage6Complete(ctx);
      if (options?.job?.updateProgress) await options.job.updateProgress(100).catch(() => {});
    } catch (err: unknown) {
      console.error(`[Master Pipeline Orchestrator] Execution failure on job ${payload.jobId}:`, err);
      const errorMessage = err instanceof Error ? err.message : String(err);
      const isAborted = isCancellationError(err, signal);
      const isFinalAttempt = options?.isFinalAttempt !== false;

      if (!isAborted && !isFinalAttempt) {
        console.warn(`[Master Pipeline Orchestrator] Attempt failed for job ${payload.jobId}; preserving GENERATING lock for retry.`);
        throw err;
      }

      if (isAborted) {
        const restoredStatus: DBProject["status"] =
          payload.previousStatus && payload.previousStatus !== "GENERATING"
            ? payload.previousStatus
            : "DRAFT";
        await ProjectRepository.releaseRenderLock(project.id, restoredStatus).catch(() => {});
        await this.events.emitProgress(payload, {
          stage: "CANCELLED",
          stageTitle: "Generation Cancelled",
          progress: 0,
          totalTokensUsed: ctx.currentTokens,
          estimatedCostUsd: ctx.currentCost,
          totalScenes: sceneCount,
          error: "Job cancelled by user",
          message: "Pipeline cancelled by user",
        }).catch(() => {});
      } else {
        await ProjectRepository.releaseRenderLock(project.id, "FAILED").catch(() => {});
        await this.events.emitProgress(payload, {
          stage: "FAILED",
          stageTitle: "Generation Failed",
          progress: 0,
          totalTokensUsed: ctx.currentTokens,
          estimatedCostUsd: ctx.currentCost,
          totalScenes: sceneCount,
          error: errorMessage,
          message: `Pipeline failed: ${errorMessage}`,
        }).catch(() => {});
      }

      // Automatic refund: full totalCost on terminal failure, unspent balance on user cancel
      const targetUserId = payload.chargedUserId || payload.userId || project.userId;
      if ((isAborted || isFinalAttempt) && targetUserId && !targetUserId.startsWith("guest")) {
        const unspentRefund = Math.max(0, Number((totalCost - ctx.billableCost).toFixed(2)));
        const finalRefund = isAborted ? unspentRefund : totalCost;
        if (finalRefund > 0) {
          const reason = isAborted
            ? `Refund for cancelled job ${payload.jobId}`
            : `Refund for failed render job ${payload.jobId}`;

          try {
            await CreditRepository.addCredits(
              targetUserId,
              finalRefund,
              reason,
              `refund_${payload.chargeReferenceId || payload.jobId}`
            );
          } catch (refundErr) {
            console.error(`[Master Pipeline Orchestrator] Compensating credit refund failed for user ${targetUserId}:`, refundErr);
          }
        }
      }

      throw isAborted ? new Error("Job cancelled by user") : err;
    } finally {
      this.events.removeAbortController(payload.jobId);
    }
  }
}

const globalForOrchestrator = globalThis as unknown as {
  orchestrator: VideoPipelineOrchestrator | undefined;
};

export const orchestrator =
  globalForOrchestrator.orchestrator ?? new VideoPipelineOrchestrator();

if (process.env.NODE_ENV !== "production") {
  globalForOrchestrator.orchestrator = orchestrator;
}

export { pipelineEvents } from "./pipeline-events";
export * from "./pipeline-stages";
