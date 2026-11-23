import { StudioProject, GenerationTelemetryEvent, ArtStylePreset, CameraMotion } from "@/lib/types/studio";
import {
  mapDBToStudio,
  mapStudioToDBPayload,
  getLocalProjects,
  getProjects,
  getProjectById,
  saveLocalProject,
  removeLocalProject,
  fetchProjects,
  fetchProjectById,
  deleteProject,
  RawDBProject,
} from "./studio-storage";
import { subscribeToTelemetry, TelemetrySubscriptionOptions } from "./studio-sse";
import {
  checkSystemHealth,
  getUserCredits,
  topUpCredits,
  createCheckoutSession,
  openCustomerPortal,
  HealthCheckResponse,
  UserCreditsResponse,
} from "./studio-billing";

export interface CreateProjectPayload {
  brandUrl?: string;
  promptDescription?: string;
  artStyle: ArtStylePreset;
  cameraMotion: CameraMotion;
  sceneCount?: number;
  aspectRatio?: "16:9" | "9:16";
}

export type AutosaveStatus = "idle" | "saving" | "saved" | "error";
export type { TelemetrySubscriptionOptions, HealthCheckResponse, UserCreditsResponse };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAbortError(err: unknown): boolean {
  if (err instanceof Error && err.name === "AbortError") return true;
  return typeof DOMException !== "undefined" && err instanceof DOMException && err.name === "AbortError";
}

function extractStringField(obj: Record<string, unknown>, key: string): string | undefined {
  const val = obj[key];
  return typeof val === "string" ? val : undefined;
}

/** Enterprise Studio Client for ScrollWorld Studio */
export class StudioClient {
  private static autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  private static pendingProject: StudioProject | null = null;
  private static autosaveStatus: AutosaveStatus = "idle";
  private static autosaveListeners: Set<(status: AutosaveStatus) => void> = new Set();
  private static autosaveProjectListeners: Set<(project: StudioProject) => void> = new Set();
  private static readonly DEFAULT_AUTOSAVE_DEBOUNCE_MS = 800;
  private static saveSequenceId: number = 0;
  private static projectSaveSeq: Map<string, number> = new Map();
  private static autosaveProjectControllers: Map<string, AbortController> = new Map();
  private static inFlightSavePromises: Set<Promise<unknown>> = new Set();
  private static autosaveResetTimer: ReturnType<typeof setTimeout> | null = null;
  private static generationAbortController: AbortController | null = null;
  private static generationSeq: number = 0;
  private static activeTelemetryCleanup: (() => void) | null = null;
  private static activeTelemetryReject: ((err: Error) => void) | null = null;

  private static nextProjectSeq(projectId: string): number {
    const next = (this.projectSaveSeq.get(projectId) ?? 0) + 1;
    this.projectSaveSeq.set(projectId, next);
    return next;
  }

  private static abortProjectController(projectId: string): void {
    const controller = this.autosaveProjectControllers.get(projectId);
    if (controller) {
      try { controller.abort(); } catch {}
      this.autosaveProjectControllers.delete(projectId);
    }
  }

  private static raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
    if (signal.aborted) {
      return Promise.reject(new Error("Generation cancelled"));
    }
    return new Promise<T>((resolve, reject) => {
      const onAbort = () => reject(new Error("Generation cancelled"));
      signal.addEventListener("abort", onAbort, { once: true });
      promise.then(
        (value) => {
          signal.removeEventListener("abort", onAbort);
          resolve(value);
        },
        (err) => {
          signal.removeEventListener("abort", onAbort);
          reject(err);
        }
      );
    });
  }

  public static cancelActiveGeneration(): void {
    this.generationSeq++;
    if (this.generationAbortController) {
      try { this.generationAbortController.abort(); } catch {}
      this.generationAbortController = null;
    }
    if (this.activeTelemetryCleanup) {
      try { this.activeTelemetryCleanup(); } catch {}
      this.activeTelemetryCleanup = null;
    }
    if (this.activeTelemetryReject) {
      const rejectFn = this.activeTelemetryReject;
      this.activeTelemetryReject = null;
      try { rejectFn(new Error("Generation cancelled")); } catch {}
    }
  }

  public static dispose(): void {
    this.cancelAutosave();
    this.cancelActiveGeneration();
    this.projectSaveSeq.clear();
    this.inFlightSavePromises.clear();
    this.autosaveListeners.clear();
    this.autosaveProjectListeners.clear();
  }

  public static mapDBToStudio = mapDBToStudio;
  public static mapStudioToDBPayload = mapStudioToDBPayload;
  public static getProjects = getProjects;
  public static getLocalProjects = getLocalProjects;
  public static getProjectById = getProjectById;
  public static saveLocalProject = saveLocalProject;
  public static removeLocalProject = removeLocalProject;
  public static subscribeToTelemetry = subscribeToTelemetry;

  public static checkSystemHealth = checkSystemHealth;
  public static getUserCredits = getUserCredits;
  public static topUpCredits = topUpCredits;
  public static createCheckoutSession = createCheckoutSession;
  public static openCustomerPortal = openCustomerPortal;

  public static onAutosaveStatus(listener: (status: AutosaveStatus) => void): () => void {
    this.autosaveListeners.add(listener);
    listener(this.autosaveStatus);
    return () => this.autosaveListeners.delete(listener);
  }

  public static onAutosaveProject(listener: (project: StudioProject) => void): () => void {
    this.autosaveProjectListeners.add(listener);
    return () => this.autosaveProjectListeners.delete(listener);
  }

  public static getAutosaveStatus(): AutosaveStatus {
    return this.autosaveStatus;
  }

  private static setAutosaveStatus(status: AutosaveStatus): void {
    this.autosaveStatus = status;
    this.autosaveListeners.forEach((fn) => { try { fn(status); } catch {} });
  }

  private static scheduleAutosaveIdleReset(expectedSeq: number): void {
    if (this.autosaveResetTimer) clearTimeout(this.autosaveResetTimer);
    this.autosaveResetTimer = setTimeout(() => {
      this.autosaveResetTimer = null;
      if (this.autosaveStatus === "saved" && expectedSeq === this.saveSequenceId) {
        this.setAutosaveStatus("idle");
      }
    }, 2000);
  }

  public static autoSave(project: StudioProject, options?: { debounceMs?: number }): void {
    if (this.autosaveResetTimer) {
      clearTimeout(this.autosaveResetTimer);
      this.autosaveResetTimer = null;
    }
    if (this.pendingProject && this.pendingProject.id !== project.id) {
      const prev = this.pendingProject;
      if (this.autosaveTimer) { clearTimeout(this.autosaveTimer); this.autosaveTimer = null; }
      this.abortProjectController(prev.id);
      const prevController = new AbortController();
      this.autosaveProjectControllers.set(prev.id, prevController);
      const prevSeq = this.nextProjectSeq(prev.id);
      const switchSave = this.syncProjectRemote(prev, prevController.signal, prevSeq)
        .then((res) => {
          if (res.success && res.data && !prevController.signal.aborted && prevSeq === this.projectSaveSeq.get(prev.id)) {
            this.autosaveProjectListeners.forEach((fn) => { try { fn(res.data!); } catch {} });
          }
        })
        .catch(() => {})
        .finally(() => {
          if (this.autosaveProjectControllers.get(prev.id) === prevController) {
            this.autosaveProjectControllers.delete(prev.id);
          }
          this.inFlightSavePromises.delete(switchSave);
        });
      this.inFlightSavePromises.add(switchSave);
    }

    saveLocalProject(project);
    this.pendingProject = project;
    this.saveSequenceId++;
    const currentSeq = this.saveSequenceId;
    const currentProjSeq = this.nextProjectSeq(project.id);

    if (this.autosaveTimer) { clearTimeout(this.autosaveTimer); this.autosaveTimer = null; }
    this.abortProjectController(project.id);

    this.setAutosaveStatus("saving");
    const debounceMs = options?.debounceMs ?? this.DEFAULT_AUTOSAVE_DEBOUNCE_MS;

    this.autosaveTimer = setTimeout(async () => {
      if (!this.pendingProject || currentSeq !== this.saveSequenceId) return;
      const target = this.pendingProject;
      this.pendingProject = null;
      this.autosaveTimer = null;

      const controller = new AbortController();
      this.autosaveProjectControllers.set(target.id, controller);

      const savePromise = this.syncProjectRemote(target, controller.signal, currentProjSeq);
      this.inFlightSavePromises.add(savePromise);
      try {
        const result = await savePromise;
        if (currentSeq === this.saveSequenceId && currentProjSeq === this.projectSaveSeq.get(target.id)) {
          this.setAutosaveStatus(result.success ? "saved" : "error");
          const savedProject = result.data;
          if (result.success && savedProject) {
            this.autosaveProjectListeners.forEach((fn) => { try { fn(savedProject); } catch {} });
            this.scheduleAutosaveIdleReset(currentSeq);
          }
        }
      } catch (err: unknown) {
        if (!isAbortError(err) && currentSeq === this.saveSequenceId) {
          this.setAutosaveStatus("error");
        }
      } finally {
        if (this.autosaveProjectControllers.get(target.id) === controller) {
          this.autosaveProjectControllers.delete(target.id);
        }
        this.inFlightSavePromises.delete(savePromise);
      }
    }, debounceMs);
  }

  public static async flushAutosave(): Promise<void> {
    if (this.autosaveTimer) { clearTimeout(this.autosaveTimer); this.autosaveTimer = null; }
    while (this.pendingProject || this.inFlightSavePromises.size > 0) {
      if (this.pendingProject) {
        if (this.autosaveResetTimer) { clearTimeout(this.autosaveResetTimer); this.autosaveResetTimer = null; }
        const target = this.pendingProject;
        this.pendingProject = null;
        this.saveSequenceId++;
        const currentSeq = this.saveSequenceId;
        const currentProjSeq = this.nextProjectSeq(target.id);
        this.abortProjectController(target.id);

        this.setAutosaveStatus("saving");
        const controller = new AbortController();
        this.autosaveProjectControllers.set(target.id, controller);

        const savePromise = this.syncProjectRemote(target, controller.signal, currentProjSeq);
        this.inFlightSavePromises.add(savePromise);
        try {
          const result = await savePromise;
          if (currentSeq === this.saveSequenceId && currentProjSeq === this.projectSaveSeq.get(target.id)) {
            this.setAutosaveStatus(result.success ? "saved" : "error");
            const savedProject = result.data;
            if (result.success && savedProject) {
              this.autosaveProjectListeners.forEach((fn) => { try { fn(savedProject); } catch {} });
              this.scheduleAutosaveIdleReset(currentSeq);
            }
          }
        } catch (err: unknown) {
          if (!isAbortError(err) && currentSeq === this.saveSequenceId) {
            this.setAutosaveStatus("error");
          }
        } finally {
          if (this.autosaveProjectControllers.get(target.id) === controller) {
            this.autosaveProjectControllers.delete(target.id);
          }
          this.inFlightSavePromises.delete(savePromise);
        }
      } else if (this.inFlightSavePromises.size > 0) {
        await Promise.allSettled(Array.from(this.inFlightSavePromises));
      }
    }
  }

  public static cancelAutosave(): void {
    this.saveSequenceId++;
    for (const key of this.projectSaveSeq.keys()) {
      this.nextProjectSeq(key);
    }
    if (this.autosaveTimer) { clearTimeout(this.autosaveTimer); this.autosaveTimer = null; }
    if (this.autosaveResetTimer) { clearTimeout(this.autosaveResetTimer); this.autosaveResetTimer = null; }
    for (const controller of this.autosaveProjectControllers.values()) {
      try { controller.abort(); } catch {}
    }
    this.autosaveProjectControllers.clear();
    this.pendingProject = null;
    this.setAutosaveStatus("idle");
  }

  public static async syncProjectRemote(project: StudioProject, signal?: AbortSignal, expectedProjSeq?: number) {
    if (!project.id || project.id.startsWith("sample-")) return { success: true, data: project };
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(project.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify(mapStudioToDBPayload(project)),
        signal,
      });
      if (!res.ok) {
        const rawErr: unknown = await res.json().catch(() => ({}));
        const errMsg = isRecord(rawErr) ? extractStringField(rawErr, "message") : undefined;
        return { success: false, error: errMsg || `Status ${res.status}` };
      }
      const rawJson: unknown = await res.json();
      const rawData = isRecord(rawJson) ? rawJson.data : undefined;
      const mapped = isRecord(rawData) ? mapDBToStudio(rawData as unknown as RawDBProject) : project;
      if (expectedProjSeq === undefined || expectedProjSeq === this.projectSaveSeq.get(project.id)) {
        saveLocalProject(mapped);
      }
      return { success: true, data: mapped };
    } catch (err: unknown) {
      const aborted = isAbortError(err) || Boolean(signal?.aborted);
      if (aborted) return { success: false, error: "Aborted by newer save" };
      return { success: false, error: err instanceof Error ? err.message : "Sync network error" };
    }
  }

  public static saveProject(project: StudioProject): void {
    this.autoSave(project);
  }

  public static fetchProjects = fetchProjects;
  public static fetchProjectById = fetchProjectById;
  public static deleteProject = deleteProject;

  public static async startGenerationPipeline(
    payload: CreateProjectPayload,
    onTelemetry: (event: GenerationTelemetryEvent) => void
  ): Promise<StudioProject> {
    this.cancelActiveGeneration();
    const runId = ++this.generationSeq;
    const genController = new AbortController();
    this.generationAbortController = genController;

    let projectId = "";
    let jobId = "";

    try {
      const health = await this.raceWithAbort(this.checkSystemHealth(), genController.signal);
      if (genController.signal.aborted || runId !== this.generationSeq) throw new Error("Generation cancelled");
      if (!health.healthy) throw new Error(`Pre-flight checks failed: ${health.errors.join(" | ") || "Services offline"}`);
      const sceneCount = payload.sceneCount || 4;
      onTelemetry({ jobId: "init", projectId: "init", step: "scrape_brand", stepTitle: "Pre-Flight & Brand Intake", progress: 5, message: "Initiating Gemini intake...", timestamp: Date.now(), totalScenes: sceneCount });

      const intakeRes = await fetch("/api/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        signal: genController.signal,
        body: JSON.stringify({ url: payload.brandUrl, prompt: payload.promptDescription, artStyle: payload.artStyle, cameraMotion: payload.cameraMotion, aspectRatio: payload.aspectRatio || "16:9", numScenes: sceneCount }),
      });
      if (!intakeRes.ok) throw new Error(`Intake failed (${intakeRes.status}): ${await intakeRes.text()}`);
      const rawIntake: unknown = await intakeRes.json();
      const intakeData = isRecord(rawIntake) ? rawIntake : {};
      const intakeNested = isRecord(intakeData.data) ? intakeData.data : undefined;
      const createdProject = isRecord(intakeNested?.project)
        ? intakeNested.project
        : (isRecord(intakeData.project) ? intakeData.project : undefined);
      const createdId = createdProject ? extractStringField(createdProject, "id") : undefined;
      if (!createdId) throw new Error(extractStringField(intakeData, "error") || "Failed to create project.");
      projectId = createdId;

      const parsedScenes = createdProject && Array.isArray(createdProject.scenes) ? createdProject.scenes.length : sceneCount;
      onTelemetry({ jobId: "intake", projectId, step: "prompt_synthesis", stepTitle: "Google Gemini 3.8 Flash Narrative Script", progress: 15, message: `Synthesized ${parsedScenes} scenes. Starting Render Orchestrator...`, timestamp: Date.now(), totalScenes: sceneCount });

      const renderRes = await fetch(`/api/render/${encodeURIComponent(projectId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        signal: genController.signal,
        body: JSON.stringify({ mode: "production", aspectRatio: payload.aspectRatio || "16:9" }),
      });
      if (!renderRes.ok) throw new Error(`Render start failed (${renderRes.status}): ${await renderRes.text()}`);
      const rawRender: unknown = await renderRes.json();
      const renderData = isRecord(rawRender) ? rawRender : {};
      const renderNested = isRecord(renderData.data) ? renderData.data : undefined;
      const resolvedJobId = (renderNested ? extractStringField(renderNested, "jobId") : undefined) || extractStringField(renderData, "jobId");
      if (!resolvedJobId) throw new Error(extractStringField(renderData, "error") || "Failed to start Render Orchestrator.");
      jobId = resolvedJobId;
      if (genController.signal.aborted || runId !== this.generationSeq) throw new Error("Generation cancelled");
    } catch (err: unknown) {
      if (this.generationAbortController === genController) {
        this.generationAbortController = null;
      }
      if (isAbortError(err) || genController.signal.aborted || runId !== this.generationSeq) {
        throw new Error("Generation cancelled");
      }
      throw err;
    }

    return new Promise<StudioProject>((resolve, reject) => {
      if (runId !== StudioClient.generationSeq || genController.signal.aborted) {
        reject(new Error("Generation cancelled"));
        return;
      }
      StudioClient.activeTelemetryReject = reject;
      const cleanup = subscribeToTelemetry(jobId, projectId, {
        onTelemetry: (ev) => {
          if (runId !== StudioClient.generationSeq) return;
          onTelemetry(ev);
        },
        onComplete: (p) => {
          if (runId !== StudioClient.generationSeq) return;
          StudioClient.activeTelemetryCleanup = null;
          StudioClient.activeTelemetryReject = null;
          if (StudioClient.generationAbortController === genController) StudioClient.generationAbortController = null;
          resolve(p);
        },
        onError: (err) => {
          if (runId !== StudioClient.generationSeq) return;
          StudioClient.activeTelemetryCleanup = null;
          StudioClient.activeTelemetryReject = null;
          if (StudioClient.generationAbortController === genController) StudioClient.generationAbortController = null;
          reject(err);
        },
      });
      if (runId !== StudioClient.generationSeq || genController.signal.aborted) {
        try { cleanup(); } catch {}
        if (StudioClient.activeTelemetryReject === reject) StudioClient.activeTelemetryReject = null;
        reject(new Error("Generation cancelled"));
        return;
      }
      StudioClient.activeTelemetryCleanup = cleanup;
    });
  }

  public static async startCustomImageGenerationPipeline(
    payload: {
      projectId?: string;
      images: Array<{ url: string; title?: string }>;
      aspectRatio?: "16:9" | "9:16";
      cameraMotion?: CameraMotion;
      onProjectRegistered?: (projectId: string) => void;
    },
    onTelemetry: (event: GenerationTelemetryEvent) => void
  ): Promise<StudioProject> {
    this.cancelActiveGeneration();
    const runId = ++this.generationSeq;
    const genController = new AbortController();
    this.generationAbortController = genController;

    let projectId = "";
    let jobId = "";

    try {
      const health = await this.raceWithAbort(this.checkSystemHealth(), genController.signal);
      if (genController.signal.aborted || runId !== this.generationSeq) throw new Error("Generation cancelled");
      if (!health.healthy) throw new Error("Required rendering services are offline.");
      const imageCount = payload.images.length;
      if (imageCount < 2 || imageCount > 6) throw new Error("Between 2 and 6 images are required.");
      if (payload.images.some((img) => !img.url || img.url.startsWith("blob:"))) {
        throw new Error("All images must finish uploading before starting generation.");
      }

      const aspectRatio = payload.aspectRatio || "16:9";
      const scenesPayload = payload.images.map((img, idx) => ({
        order: idx,
        title: img.title || `Frame ${idx + 1}`,
        prompt: `Continuous camera motion through Scene ${idx + 1}`,
        stillPosterUrl: img.url,
        videoDesktopUrl: "",
        videoMobileUrl: "",
        connectorVideoUrl: "",
        cameraMovement: payload.cameraMotion || "forward-dive",
        duration: 4.0,
        diveScrollPx: 1200,
        lingerFactor: 0.3,
      }));

      const projectPayload = {
        title: `OrbitFlow (${imageCount} Connected Frames)`,
        description: "Custom image sequence upload.",
        artStyle: "minimalist-apple",
        cameraMotion: payload.cameraMotion || "forward-dive",
        aspectRatio,
        creationMode: "custom-images",
        scenes: scenesPayload,
      };

      const existingId =
        payload.projectId && payload.projectId.startsWith("proj_") ? payload.projectId : "";
      const projectRes = await fetch(existingId ? `/api/projects/${encodeURIComponent(existingId)}` : "/api/projects", {
        method: existingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        signal: genController.signal,
        body: JSON.stringify(projectPayload),
      });
      if (!projectRes.ok) throw new Error(`Failed to register project: ${await projectRes.text()}`);
      const rawProject: unknown = await projectRes.json();
      const projectData = isRecord(rawProject) ? rawProject : {};
      const nestedData = isRecord(projectData.data) ? projectData.data : undefined;
      const nestedProj = isRecord(projectData.project) ? projectData.project : undefined;
      const resolvedProjId = existingId || (nestedData ? extractStringField(nestedData, "id") : undefined) || (nestedProj ? extractStringField(nestedProj, "id") : undefined) || "";
      if (!resolvedProjId) throw new Error(extractStringField(projectData, "error") || "Failed to register project ID.");
      projectId = resolvedProjId;
      if (genController.signal.aborted || runId !== this.generationSeq) throw new Error("Generation cancelled");
      payload.onProjectRegistered?.(projectId);

      const renderRes = await fetch(`/api/render/${encodeURIComponent(projectId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        signal: genController.signal,
        body: JSON.stringify({
          mode: "production",
          aspectRatio,
          creationMode: "custom-images",
          sceneCount: imageCount,
          forceRegenerate: true,
        }),
      });
      if (!renderRes.ok) {
        const rawErr: unknown = await renderRes.json().catch(() => ({}));
        const errJson = isRecord(rawErr) ? rawErr : {};
        const details = isRecord(errJson.details) ? errJson.details : undefined;
        const requiredCredits = details?.requiredCreditsUsd;
        const expectedCost = ((Math.max(1, imageCount - 1)) * 3.49).toFixed(2);
        if (errJson.error === "INSUFFICIENT_CREDITS") {
          const reqLabel = typeof requiredCredits === "number" || typeof requiredCredits === "string" ? requiredCredits : expectedCost;
          throw new Error(`Insufficient balance: requires $${reqLabel}.`);
        }
        throw new Error(extractStringField(errJson, "message") || `Failed to start render (${renderRes.status})`);
      }
      const rawRender: unknown = await renderRes.json();
      const renderData = isRecord(rawRender) ? rawRender : {};
      const renderNested = isRecord(renderData.data) ? renderData.data : undefined;
      const resolvedJobId = (renderNested ? extractStringField(renderNested, "jobId") : undefined) || extractStringField(renderData, "jobId");
      if (!resolvedJobId) throw new Error(extractStringField(renderData, "error") || "Failed to obtain render job ID.");
      jobId = resolvedJobId;
      if (genController.signal.aborted || runId !== this.generationSeq) throw new Error("Generation cancelled");
    } catch (err: unknown) {
      if (this.generationAbortController === genController) {
        this.generationAbortController = null;
      }
      if (isAbortError(err) || genController.signal.aborted || runId !== this.generationSeq) {
        throw new Error("Generation cancelled");
      }
      throw err;
    }

    return new Promise<StudioProject>((resolve, reject) => {
      if (runId !== StudioClient.generationSeq || genController.signal.aborted) {
        reject(new Error("Generation cancelled"));
        return;
      }
      StudioClient.activeTelemetryReject = reject;
      const cleanup = subscribeToTelemetry(jobId, projectId, {
        onTelemetry: (ev) => {
          if (runId !== StudioClient.generationSeq) return;
          onTelemetry(ev);
        },
        onComplete: (p) => {
          if (runId !== StudioClient.generationSeq) return;
          StudioClient.activeTelemetryCleanup = null;
          StudioClient.activeTelemetryReject = null;
          if (StudioClient.generationAbortController === genController) StudioClient.generationAbortController = null;
          resolve(p);
        },
        onError: (err) => {
          if (runId !== StudioClient.generationSeq) return;
          StudioClient.activeTelemetryCleanup = null;
          StudioClient.activeTelemetryReject = null;
          if (StudioClient.generationAbortController === genController) StudioClient.generationAbortController = null;
          reject(err);
        },
      });
      if (runId !== StudioClient.generationSeq || genController.signal.aborted) {
        try { cleanup(); } catch {}
        if (StudioClient.activeTelemetryReject === reject) StudioClient.activeTelemetryReject = null;
        reject(new Error("Generation cancelled"));
        return;
      }
      StudioClient.activeTelemetryCleanup = cleanup;
    });
  }
}
