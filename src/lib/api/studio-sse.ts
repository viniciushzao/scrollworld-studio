import {
  StudioProject,
  GenerationTelemetryEvent,
} from "@/lib/types/studio";
import {
  getProjectById,
  mapDBToStudio,
  saveLocalProject,
  isProjectReadyForPlayback,
  RawDBProject,
} from "./studio-storage";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function extractNumericProgress(event: Record<string, unknown>): number | null {
  if (typeof event.progress === "number" && Number.isFinite(event.progress)) {
    return event.progress;
  }
  if (isRecord(event.metadata) && typeof event.metadata.progress === "number" && Number.isFinite(event.metadata.progress)) {
    return event.metadata.progress;
  }
  return null;
}

export interface TelemetrySubscriptionOptions {
  onTelemetry: (event: GenerationTelemetryEvent) => void;
  onComplete?: (project: StudioProject) => void;
  onError?: (error: Error) => void;
  pollingIntervalMs?: number;
  maxPollingRetries?: number;
}

export function mapStageToStep(stage: string): GenerationTelemetryEvent["step"] {
  const upper = (stage || "").toUpperCase();
  if (upper.includes("SCRAPE") || upper.includes("BRAND") || upper.includes("INTAKE")) return "scrape_brand";
  if (upper.includes("SYNTHESIS") || upper.includes("PROMPT") || upper.includes("SCRIPT")) return "prompt_synthesis";
  if (upper.includes("STILL") || upper.includes("KEYFRAME")) return "gemini_stills";
  if (upper.includes("BOUNDAR") || upper.includes("EXTRACT")) return "boundary_extraction";
  if (upper.includes("DIVE") || upper.includes("SEEDANCE") || upper.includes("CONNECTOR") || upper.includes("MOTION")) return "monid_seedance_dives";
  if (upper.includes("TRANSCOD") || upper.includes("FFMPEG") || upper.includes("ENCOD") || upper.includes("GOP")) return "ffmpeg_gop_transcode";
  if (upper.includes("UPLOAD") || upper.includes("STORAGE") || upper.includes("R2") || upper.includes("CLOUDFLARE")) return "cloudflare_r2_upload";
  if (upper.includes("COMPLET") || upper.includes("READY") || upper === "SUCCESS") return "ready";
  if (upper.includes("FAIL") || upper.includes("ERROR") || upper === "CANCELLED") return "error";
  return "gemini_stills";
}

/**
 * Establishes an SSE event stream with monotonic progress, watchdog sync, and polling fallback
 */
export function subscribeToTelemetry(
  jobId: string,
  projectId: string,
  options: TelemetrySubscriptionOptions
): () => void {
  let isClosed = false;
  let isTerminalHandled = false;
  let eventSource: EventSource | null = null;
  let pollingTimer: ReturnType<typeof setTimeout> | null = null;
  let sseWatchdogTimer: ReturnType<typeof setInterval> | null = null;
  let inFlightPollController: AbortController | null = null;
  let watchdogController: AbortController | null = null;
  let watchdogPollInFlight = false;
  let pollingRetries = 0;
  let consecutiveErrors = 0;
  let lastProgress = 0;
  let lastMeaningfulEventAt = Date.now();
  const maxRetries = options.maxPollingRetries ?? 450;
  const pollingInterval = options.pollingIntervalMs ?? 2000;

  const onlineHandler = () => {
    if (isClosed) return;
    if (!eventSource) {
      if (pollingTimer) {
        clearTimeout(pollingTimer);
        pollingTimer = null;
      }
      initSse();
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("online", onlineHandler);
  }

  const cleanup = () => {
    isClosed = true;
    if (typeof window !== "undefined") {
      window.removeEventListener("online", onlineHandler);
    }
    if (inFlightPollController) {
      inFlightPollController.abort();
      inFlightPollController = null;
    }
    if (watchdogController) {
      watchdogController.abort();
      watchdogController = null;
    }
    if (sseWatchdogTimer) {
      clearInterval(sseWatchdogTimer);
      sseWatchdogTimer = null;
    }
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
    if (pollingTimer) {
      clearTimeout(pollingTimer);
      pollingTimer = null;
    }
  };

  const finishSuccess = async () => {
    if (isTerminalHandled) return;
    isTerminalHandled = true;
    cleanup();

    lastProgress = 100;
    options.onTelemetry({
      jobId,
      projectId,
      step: "ready",
      stepTitle: "Concluído",
      progress: 100,
      message: "Renderização finalizada com sucesso!",
      timestamp: Date.now(),
      totalScenes: 4,
    });

    let readyProject: StudioProject | null = null;
    let lastFetchedProject: StudioProject | null = null;
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
          credentials: "include",
          cache: "no-store",
        });
        if (res.ok) {
          const rawJson: unknown = await res.json();
          const json = isRecord(rawJson) ? rawJson : {};
          if (json.success && isRecord(json.data)) {
            const candidate = mapDBToStudio(json.data as unknown as RawDBProject);
            lastFetchedProject = candidate;
            if (isProjectReadyForPlayback(candidate)) {
              readyProject = candidate;
              saveLocalProject(candidate);
              break;
            }
          }
        }
      } catch (e) {
        console.warn(`[studio-sse] Attempt ${attempt} to fetch finished project failed:`, e);
      }
      if (attempt < 4) {
        await new Promise((r) => setTimeout(r, 500 * attempt));
      }
    }

    const resolvedProject = readyProject || lastFetchedProject;
    if (resolvedProject) {
      saveLocalProject(resolvedProject);
      options.onComplete?.(resolvedProject);
      return;
    }

    // Try fetching from projects list if direct ID lookup failed
    try {
      const listRes = await fetch("/api/projects", { credentials: "include", cache: "no-store" });
      if (listRes.ok) {
        const listJson: unknown = await listRes.json();
        const list = Array.isArray(listJson)
          ? listJson
          : isRecord(listJson) && Array.isArray(listJson.data)
          ? listJson.data
          : [];
        const match = list.find(
          (p): p is RawDBProject =>
            isRecord(p) && (p.id === projectId || p.slug === projectId)
        );
        if (match) {
          const mapped = mapDBToStudio(match);
          saveLocalProject(mapped);
          options.onComplete?.(mapped);
          return;
        }
      }
    } catch {}

    // Fallback to local project keeping existing scenes rather than wiping with empty scenes: []
    const local = getProjectById(projectId);
    if (local && local.scenes && local.scenes.length > 0) {
      const preserved: StudioProject = {
        ...local,
        status: "ready",
        updatedAt: new Date().toISOString(),
      };
      saveLocalProject(preserved);
      options.onComplete?.(preserved);
      return;
    }

    // Default project fallback only if no local state existed
    options.onComplete?.({
      id: projectId,
      title: "Generated Experience",
      description: "",
      artStyle: "hyper-realistic",
      cameraMotion: "forward-dive",
      scenes: local?.scenes || [],
      status: "ready",
      createdAt: local?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      settings: local?.settings || {
        aspectRatio: "16:9",
        dampingFactor: 0.18,
        lingerFactor: 0.3,
        scrollSensitivity: 1.0,
        enableAudio: false,
        themeColor: "#06b6d4",
        fontFamily: "Plus Jakarta Sans",
        showOverlayText: true,
        showScrollIndicator: true,
        showProgressDots: true,
      },
    });
  };

  const finishError = (errorMsg: string) => {
    if (isTerminalHandled) return;
    isTerminalHandled = true;
    cleanup();
    options.onError?.(new Error(errorMsg));
  };

  const applyServerStatusPayload = (jobData: Record<string, unknown>): "terminal" | "active" => {
    const rawStatus = asString(jobData.status).toUpperCase();
    const stage = asString(jobData.stage) || asString(jobData.currentStage) || rawStatus || "PROCESSING";
    const upperStage = stage.toUpperCase();
    const numericProgress = typeof jobData.progress === "number" && Number.isFinite(jobData.progress)
      ? jobData.progress
      : null;
    if (numericProgress !== null) {
      lastProgress = Math.max(lastProgress, numericProgress);
    }

    const logs = Array.isArray(jobData.logs) ? jobData.logs : [];
    const latestLogMsg = logs.length > 0 && isRecord(logs[0]) ? asString(logs[0].message) : "";
    const message = asString(jobData.message) || latestLogMsg || `Render pipeline executing: ${stage}...`;
    lastMeaningfulEventAt = Date.now();

    options.onTelemetry({
      jobId,
      projectId,
      step: mapStageToStep(stage),
      stepTitle: asString(jobData.stageTitle) || stage,
      progress: lastProgress,
      message,
      previewUrl: asString(jobData.previewUrl) || undefined,
      estimatedCostUsd: typeof jobData.estimatedCostUsd === "number" ? jobData.estimatedCostUsd : undefined,
      timestamp: Date.now(),
      totalScenes: typeof jobData.totalScenes === "number" ? jobData.totalScenes : 4,
    });

    if (rawStatus === "COMPLETED" || upperStage === "COMPLETED" || upperStage === "READY") {
      finishSuccess().catch((e) => console.error("[studio-sse] finishSuccess error:", e));
      return "terminal";
    }
    if (
      rawStatus === "FAILED" ||
      rawStatus === "CANCELLED" ||
      upperStage === "FAILED" ||
      upperStage === "CANCELLED"
    ) {
      finishError(asString(jobData.error) || latestLogMsg || "Generation job failed on server.");
      return "terminal";
    }
    return "active";
  };

  // Recursive polling fallback routine with exponential backoff & jitter
  const scheduleNextPoll = (delayMs: number) => {
    if (isClosed || isTerminalHandled) return;
    if (pollingTimer) {
      clearTimeout(pollingTimer);
    }
    pollingTimer = setTimeout(pollTick, delayMs);
  };

  const pollTick = async () => {
    if (isClosed || isTerminalHandled) return;
    pollingRetries++;

    if (inFlightPollController) {
      inFlightPollController.abort();
    }
    inFlightPollController = new AbortController();
    const signal = inFlightPollController.signal;

    try {
      let res: Response | null = null;
      try {
        res = await fetch(`/api/render/${encodeURIComponent(jobId)}`, { signal, credentials: "include", cache: "no-store" });
      } catch {
        if (signal.aborted) return;
      }

      if (!res || !res.ok) {
        try {
          res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, { signal, credentials: "include", cache: "no-store" });
        } catch {
          if (signal.aborted) return;
        }
      }

      if (signal.aborted || isClosed) return;
      inFlightPollController = null;

      if (!res || !res.ok) {
        consecutiveErrors++;
        if (res?.status === 404 && consecutiveErrors >= 5) {
          finishError("Project or render job not found on server.");
          return;
        }
        if (pollingRetries >= maxRetries) {
          finishError("Timeout polling render status.");
          return;
        }
        const backoffDelay = Math.min(
          10000,
          Math.floor(pollingInterval * Math.pow(1.2, Math.min(consecutiveErrors, 5)) + Math.random() * 400)
        );
        scheduleNextPoll(backoffDelay);
        return;
      }

      consecutiveErrors = 0;
      const rawJson: unknown = await res.json();
      const jobData = isRecord(rawJson) && isRecord(rawJson.data) ? rawJson.data : null;

      if (jobData) {
        const outcome = applyServerStatusPayload(jobData);
        if (outcome === "terminal") return;
      }

      scheduleNextPoll(pollingInterval);
    } catch (pollErr: unknown) {
      const isAbort = pollErr instanceof Error && pollErr.name === "AbortError";
      if (isAbort || signal.aborted) return;
      consecutiveErrors++;
      if (pollingRetries >= maxRetries) {
        const errMsg = pollErr instanceof Error ? pollErr.message : "Polling failed.";
        finishError(errMsg);
        return;
      }
      const backoffDelay = Math.min(
        10000,
        Math.floor(pollingInterval * Math.pow(1.2, Math.min(consecutiveErrors, 5)) + Math.random() * 400)
      );
      scheduleNextPoll(backoffDelay);
    }
  };

  const syncOnceFromServer = async () => {
    if (isClosed || isTerminalHandled || watchdogPollInFlight) return;
    watchdogPollInFlight = true;
    const ctrl = new AbortController();
    watchdogController = ctrl;
    try {
      let res = await fetch(`/api/render/${encodeURIComponent(jobId)}`, {
        signal: ctrl.signal,
        credentials: "include",
        cache: "no-store",
      }).catch(() => null);
      if ((!res || !res.ok) && !ctrl.signal.aborted && !isClosed) {
        res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
          signal: ctrl.signal,
          credentials: "include",
          cache: "no-store",
        }).catch(() => null);
      }
      if (!res || !res.ok || ctrl.signal.aborted || isClosed || isTerminalHandled) return;
      const rawJson: unknown = await res.json().catch(() => null);
      const jobData = isRecord(rawJson) && isRecord(rawJson.data) ? rawJson.data : null;
      if (jobData) applyServerStatusPayload(jobData);
    } finally {
      if (watchdogController === ctrl) watchdogController = null;
      watchdogPollInFlight = false;
    }
  };

  const startPollingFallback = () => {
    if (isClosed || isTerminalHandled || pollingTimer) return;
    console.warn(`[studio-sse] SSE unavailable for job ${jobId}. Switching to resilient polling fallback.`);
    scheduleNextPoll(0);
  };

  const initSse = () => {
    if (isClosed || isTerminalHandled) return;
    if (typeof window === "undefined" || typeof EventSource === "undefined") {
      startPollingFallback();
      return;
    }

    try {
      eventSource = new EventSource(`/api/sse/${encodeURIComponent(jobId)}`);
      let sseErrorCount = 0;

      const resetSseErrors = () => {
        sseErrorCount = 0;
      };

      const handleIncomingEvent = (rawData: string, sourceEvent?: string) => {
        if (isClosed || isTerminalHandled) return;
        resetSseErrors();
        try {
          const parsed: unknown = JSON.parse(rawData);
          if (!isRecord(parsed)) return;
          const stageName = asString(parsed.stage) || asString(parsed.currentStage) || asString(parsed.status);
          const upperStage = stageName.toUpperCase();
          const upperStatus = asString(parsed.status).toUpperCase();
          const numericProgress = extractNumericProgress(parsed);
          if (numericProgress !== null) {
            lastProgress = Math.max(lastProgress, numericProgress);
          }

          const message = asString(parsed.message);
          if (numericProgress !== null || stageName || message) {
            lastMeaningfulEventAt = Date.now();
          }

          if (sourceEvent !== "clip_ready") {
            options.onTelemetry({
              jobId,
              projectId,
              step: mapStageToStep(stageName),
              stepTitle: asString(parsed.stageTitle) || stageName || "Processing",
              progress: lastProgress,
              message,
              previewUrl: asString(parsed.previewUrl) || undefined,
              estimatedCostUsd: typeof parsed.estimatedCostUsd === "number" ? parsed.estimatedCostUsd : undefined,
              timestamp: typeof parsed.timestamp === "number" ? parsed.timestamp : Date.now(),
              totalScenes: typeof parsed.totalScenes === "number" ? parsed.totalScenes : 4,
            });
          }

          const errText = asString(parsed.error);
          if (
            upperStage === "FAILED" ||
            upperStage === "CANCELLED" ||
            upperStatus === "FAILED" ||
            upperStatus === "CANCELLED" ||
            errText.length > 0
          ) {
            finishError(errText || message || "Pipeline execution failed.");
          } else if (
            upperStage === "COMPLETED" ||
            upperStatus === "COMPLETED" ||
            upperStage === "READY" ||
            upperStatus === "READY" ||
            sourceEvent === "complete" ||
            parsed.eventType === "complete"
          ) {
            finishSuccess().catch((e) => console.error("[studio-sse] finishSuccess error:", e));
          }
        } catch (parseErr) {
          console.error("SSE parse error:", parseErr);
        }
      };

      eventSource.onmessage = (e) => handleIncomingEvent(e.data, "message");
      eventSource.addEventListener("telemetry", (e: Event) => handleIncomingEvent((e as MessageEvent<string>).data, "telemetry"));
      eventSource.addEventListener("stage", (e: Event) => handleIncomingEvent((e as MessageEvent<string>).data, "stage"));
      eventSource.addEventListener("log", (e: Event) => handleIncomingEvent((e as MessageEvent<string>).data, "log"));
      eventSource.addEventListener("clip_ready", (e: Event) => handleIncomingEvent((e as MessageEvent<string>).data, "clip_ready"));
      eventSource.addEventListener("complete", (e: Event) => handleIncomingEvent((e as MessageEvent<string>).data, "complete"));
      eventSource.addEventListener("failed", (e: Event) => handleIncomingEvent((e as MessageEvent<string>).data, "failed"));

      if (sseWatchdogTimer) clearInterval(sseWatchdogTimer);
      sseWatchdogTimer = setInterval(() => {
        if (isClosed || isTerminalHandled || pollingTimer || watchdogPollInFlight) return;
        if (Date.now() - lastMeaningfulEventAt >= 10_000) {
          syncOnceFromServer().catch(() => {});
        }
      }, 5000);

      eventSource.onerror = () => {
        sseErrorCount++;
        if (!eventSource || eventSource.readyState === EventSource.CLOSED || sseErrorCount >= 3) {
          if (sseWatchdogTimer) {
            clearInterval(sseWatchdogTimer);
            sseWatchdogTimer = null;
          }
          if (eventSource) {
            eventSource.close();
            eventSource = null;
          }
          startPollingFallback();
        }
      };
    } catch {
      startPollingFallback();
    }
  };

  initSse();

  return cleanup;
}
