import { NextRequest } from "next/server";
import { subscribeJobEvents } from "@/lib/queue/bullmq";
import { JobRepository, ProjectRepository } from "@/lib/db/repository";
import { PipelineProgressEvent } from "@/lib/queue/types";
import { getAuthenticatedUser, authenticateUserFromRequest, verifyProjectOwnership } from "@/lib/security/auth";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function extractLatestLogMessage(logs: unknown): string | undefined {
  if (!Array.isArray(logs) || logs.length === 0) return undefined;
  const first: unknown = logs[0];
  if (typeof first === "object" && first !== null && "message" in first) {
    const msg = (first as { message?: unknown }).message;
    return typeof msg === "string" && msg.trim() ? msg : undefined;
  }
  return undefined;
}

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: RouteContext
) {
  const authUser = (await authenticateUserFromRequest(request.headers, request.cookies)) || getAuthenticatedUser(request.headers);
  if (!authUser || authUser.role === "GUEST") {
    return new Response(
      JSON.stringify({
        success: false,
        error: "Unauthorized",
        code: "AUTH_REQUIRED",
        message: "Autenticação necessária para assinar eventos SSE.",
      }),
      { status: 401, headers: { "Content-Type": "application/json" } }
    );
  }

  const { id } = await context.params;
  const jobId = id;

  // Verify ownership of the associated job/project
  const job = await JobRepository.findById(jobId);
  const projectId = job ? job.projectId : jobId;
  const project = await ProjectRepository.findByIdOrSlug(projectId);
  if (!job && !project) {
    return new Response(
      JSON.stringify({
        success: false,
        error: "Not Found",
        code: "NOT_FOUND",
        message: "Job ou projeto não encontrado.",
      }),
      { status: 404, headers: { "Content-Type": "application/json" } }
    );
  }
  if (!project && authUser.role !== "ADMIN") {
    return new Response(
      JSON.stringify({
        success: false,
        error: "Forbidden",
        code: "FORBIDDEN",
        message: "Você não tem permissão para visualizar o progresso deste projeto.",
      }),
      { status: 403, headers: { "Content-Type": "application/json" } }
    );
  }
  if (project) {
    const hasAccess = verifyProjectOwnership(project.userId, authUser.id, authUser.role, "READ");
    if (!hasAccess) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Forbidden",
          code: "FORBIDDEN",
          message: "Você não tem permissão para visualizar o progresso deste projeto.",
        }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      );
    }
  }

  const encoder = new TextEncoder();
  let streamCleanup: (() => void) | null = null;

  const stream = new ReadableStream({
    async start(controller) {
      let isClosed = false;
      let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
      let dbSyncTimer: ReturnType<typeof setInterval> | null = null;
      let completionTimer: ReturnType<typeof setTimeout> | null = null;
      let unsubscribe: (() => void) | null = null;
      let lastEmittedProgress = -1;
      let lastEmittedStage = "";
      let lastEmittedMessage = "";
      let terminalSent = false;
      let dbSyncInFlight = false;

      const cleanup = () => {
        if (isClosed) return;
        isClosed = true;
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (dbSyncTimer) {
          clearInterval(dbSyncTimer);
          dbSyncTimer = null;
        }
        if (completionTimer) {
          clearTimeout(completionTimer);
          completionTimer = null;
        }
        if (unsubscribe) {
          try {
            unsubscribe();
          } catch {}
          unsubscribe = null;
        }
        try {
          controller.close();
        } catch {}
      };

      streamCleanup = cleanup;

      const sendEvent = (event: string, data: Record<string, unknown>) => {
        if (isClosed) return;
        try {
          const serialized = JSON.stringify({ ...data, eventType: event });
          const payload = `event: ${event}\ndata: ${serialized}\n\n`;
          controller.enqueue(encoder.encode(payload));
        } catch {
          cleanup();
        }
      };

      const sendHeartbeat = () => {
        if (isClosed) return;
        try {
          controller.enqueue(encoder.encode(": keep-alive\n\n"));
        } catch {
          cleanup();
        }
      };

      const emitTerminal = (
        status: string,
        payload: Record<string, unknown>,
        closeDelayMs = 1500
      ) => {
        if (terminalSent || isClosed) return;
        terminalSent = true;
        const upperStatus = status.toUpperCase();
        if (upperStatus === "FAILED" || upperStatus === "CANCELLED") {
          sendEvent("failed", { ...payload, status: upperStatus });
        } else {
          sendEvent("complete", { ...payload, status: upperStatus });
        }
        if (closeDelayMs <= 0) {
          cleanup();
        } else if (!completionTimer) {
          completionTimer = setTimeout(() => cleanup(), closeDelayMs);
        }
      };

      // 1. Send initial current state if job already exists in database
      try {
        const initialJob = await JobRepository.findById(jobId);
        if (initialJob) {
          const initialMsg =
            extractLatestLogMessage(initialJob.logs) ||
            `Connected to job ${initialJob.id} at stage ${initialJob.currentStage}`;
          lastEmittedProgress = initialJob.progress ?? 0;
          lastEmittedStage = String(initialJob.currentStage || "");
          lastEmittedMessage = initialMsg;

          sendEvent("telemetry", {
            jobId: initialJob.id,
            projectId: initialJob.projectId,
            stage: initialJob.currentStage,
            status: initialJob.status,
            progress: initialJob.progress,
            totalTokensUsed: initialJob.totalTokensUsed,
            estimatedCostUsd: initialJob.estimatedCostUsd,
            activeSceneIndex: initialJob.activeSceneIndex,
            totalScenes: initialJob.totalScenes,
            previewUrl: initialJob.previewUrl,
            message: initialMsg,
            timestamp: Date.now(),
            error: initialJob.error || undefined,
          });

          if (initialJob.logs && initialJob.logs.length > 0) {
            for (const log of [...initialJob.logs].reverse()) {
              sendEvent("log", log as unknown as Record<string, unknown>);
            }
          }

          if (
            initialJob.status === "COMPLETED" ||
            initialJob.status === "FAILED" ||
            initialJob.status === "CANCELLED"
          ) {
            emitTerminal(
              initialJob.status,
              {
                jobId: initialJob.id,
                progress: initialJob.progress,
                totalCost: initialJob.estimatedCostUsd,
                totalTokens: initialJob.totalTokensUsed,
                error: initialJob.error || undefined,
              },
              0
            );
            return;
          }
        }
      } catch {
        // Fallback gracefully if database read fails
      }

      // 2. Subscribe to live DAG progress updates via Redis Pub/Sub or local bus
      unsubscribe = subscribeJobEvents(jobId, (event: PipelineProgressEvent) => {
        if (isClosed) return;

        lastEmittedProgress = Math.max(lastEmittedProgress, event.progress);
        lastEmittedStage = String(event.stage || "");
        if (event.message) lastEmittedMessage = event.message;

        sendEvent("telemetry", { ...event });
        sendEvent("stage", {
          stage: event.stage,
          stageTitle: event.stageTitle,
          progress: event.progress,
        });

        sendEvent("log", {
          level: event.error ? "ERROR" : "INFO",
          stage: event.stage,
          progress: event.progress,
          message: event.message,
          timestamp: event.timestamp,
        });

        if (event.sceneUpdated) {
          sendEvent("clip_ready", { ...event.sceneUpdated });
        }

        const stageStr = String(event.stage || "").toUpperCase();
        if (stageStr === "FAILED" || stageStr === "CANCELLED") {
          emitTerminal(stageStr, {
            jobId: event.jobId,
            progress: event.progress,
            error: event.error || event.message,
          });
        } else if (stageStr === "COMPLETED" || stageStr === "READY" || event.progress >= 100) {
          emitTerminal("COMPLETED", {
            jobId: event.jobId,
            progress: event.progress,
            totalCost: event.estimatedCostUsd,
            totalTokens: event.totalTokensUsed,
          });
        }
      });

      // 3. Periodic DB reconciliation loop to guarantee real-time telemetry and terminal closure
      dbSyncTimer = setInterval(async () => {
        if (isClosed || terminalSent || dbSyncInFlight) return;
        dbSyncInFlight = true;
        try {
          const latest = await JobRepository.findById(jobId);
          if (!latest || isClosed || terminalSent) return;

          const latestMsg = extractLatestLogMessage(latest.logs) || "";
          const stageChanged = String(latest.currentStage || "") !== lastEmittedStage;
          const progressAdvanced = (latest.progress ?? 0) > lastEmittedProgress;
          const messageChanged = Boolean(latestMsg) && latestMsg !== lastEmittedMessage;

          if (progressAdvanced || stageChanged || messageChanged) {
            lastEmittedProgress = Math.max(lastEmittedProgress, latest.progress ?? 0);
            lastEmittedStage = String(latest.currentStage || "");
            if (latestMsg) lastEmittedMessage = latestMsg;

            sendEvent("telemetry", {
              jobId: latest.id,
              projectId: latest.projectId,
              stage: latest.currentStage,
              status: latest.status,
              progress: latest.progress,
              totalTokensUsed: latest.totalTokensUsed,
              estimatedCostUsd: latest.estimatedCostUsd,
              activeSceneIndex: latest.activeSceneIndex,
              totalScenes: latest.totalScenes,
              previewUrl: latest.previewUrl,
              message: latestMsg || `Rendering pipeline stage: ${latest.currentStage}...`,
              timestamp: Date.now(),
              error: latest.error || undefined,
            });
          }

          if (latest.status === "COMPLETED" || latest.currentStage === "COMPLETED") {
            emitTerminal("COMPLETED", {
              jobId: latest.id,
              progress: 100,
              totalCost: latest.estimatedCostUsd,
              totalTokens: latest.totalTokensUsed,
            });
          } else if (latest.status === "FAILED" || latest.status === "CANCELLED") {
            emitTerminal(latest.status, {
              jobId: latest.id,
              progress: latest.progress,
              error: latest.error || latestMsg || "Pipeline execution failed.",
            });
          }
        } catch {
          // Transient DB read error; retry on next tick
        } finally {
          dbSyncInFlight = false;
        }
      }, 3000);

      heartbeatTimer = setInterval(sendHeartbeat, 15000);

      request.signal.addEventListener("abort", () => {
        cleanup();
      });
    },
    cancel() {
      if (streamCleanup) {
        streamCleanup();
        streamCleanup = null;
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform, no-store, must-revalidate",
      "X-Accel-Buffering": "no",
    },
  });
}
