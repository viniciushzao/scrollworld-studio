"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { StudioProject, CameraMotion } from "@/lib/types/studio";
import { StudioClient, AutosaveStatus } from "@/lib/api/studio-client";
import { isProjectReadyForPlayback, getPlayableProjectScenes } from "@/lib/api/studio-storage";
import { useTranslation, interpolateTranslation } from "@/lib/i18n/context";
import { PhotoSequenceWorkspace, PhotoSequenceItem } from "./PhotoSequenceWorkspace";
import { DualPreview } from "./DualPreview";
import { TimelineControls } from "./TimelineControls";
import { ExportModal } from "./ExportModal";
import { StudioHeaderBar } from "./StudioHeaderBar";
import { StudioWorldsHub } from "./StudioWorldsHub";
import { analyticsTracker } from "@/lib/analytics/tracker";

const DRAFT_STORAGE_KEYS = ["orbitflow_studio_draft_photos", "scrollworld_studio_draft_photos", "orbitflow_studio_draft_settings", "scrollworld_studio_draft_settings"];

function clearEphemeralDraftStorage(): void {
  if (typeof window === "undefined") return;
  for (const key of DRAFT_STORAGE_KEYS) {
    try { sessionStorage.removeItem(key); localStorage.removeItem(key); } catch {}
  }
}

function revokeDraftBlobUrls(items: PhotoSequenceItem[]): void {
  if (typeof URL === "undefined" || typeof URL.revokeObjectURL !== "function") return;
  for (const item of items) {
    if (item.localPreviewUrl?.startsWith("blob:")) URL.revokeObjectURL(item.localPreviewUrl);
    if (item.url?.startsWith("blob:")) URL.revokeObjectURL(item.url);
  }
}

export default function StudioPage() {
  const { dict } = useTranslation();
  const [projects, setProjects] = useState<StudioProject[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState<boolean>(true);
  const [activeProject, setActiveProject] = useState<StudioProject | null>(null);
  const [viewMode, setViewMode] = useState<"hub" | "create" | "preview">("hub");
  const [viewportMode, setViewportMode] = useState<"desktop" | "mobile">("desktop");

  const [draftPhotos, setDraftPhotos] = useState<PhotoSequenceItem[]>([]);
  const [draftAspectRatio, setDraftAspectRatio] = useState<"16:9" | "9:16">("16:9");
  const [draftCameraMotion, setDraftCameraMotion] = useState<CameraMotion>("forward-dive");

  const [selectedSceneIndex, setSelectedSceneIndex] = useState<number>(0);
  const [globalProgress, setGlobalProgress] = useState<number>(0);
  const [workspaceSessionKey, setWorkspaceSessionKey] = useState<number>(0);
  const lastProgressUpdateRef = useRef<number>(0);
  const lastProgressValRef = useRef<number>(0);
  const draftPhotosRef = useRef<PhotoSequenceItem[]>([]);
  draftPhotosRef.current = draftPhotos;
  const activeProjectRef = useRef<StudioProject | null>(null);
  activeProjectRef.current = activeProject;
  const projectsRef = useRef<StudioProject[]>([]);
  projectsRef.current = projects;
  const viewModeRef = useRef<"hub" | "create" | "preview">("hub");
  viewModeRef.current = viewMode;
  const generationEpochRef = useRef<number>(0);
  const userNavigatedRef = useRef<boolean>(false);
  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>("idle");
  const [userCredits, setUserCredits] = useState<number | null>(null);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const studioStartTimeRef = useRef<number>(Date.now());
  const isMountedRef = useRef<boolean>(true);
  const frameLabelRef = useRef<string>(dict.photoCard.frameLabel);
  frameLabelRef.current = dict.photoCard.frameLabel;

  const handleThrottledProgress = useCallback((p: number, idx: number) => {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (now - lastProgressUpdateRef.current >= 16 || Math.abs(p - lastProgressValRef.current) > 0.008) {
      lastProgressUpdateRef.current = now;
      lastProgressValRef.current = p;
      setGlobalProgress(p);
    }
    setSelectedSceneIndex((prev) => (prev !== idx ? idx : prev));
  }, []);

  const refreshCredits = () => {
    StudioClient.getUserCredits()
      .then((res) => { if (isMountedRef.current) setUserCredits(res.balanceUsd); })
      .catch(() => { if (isMountedRef.current) setUserCredits(0.0); });
  };

  const syncProjectToDraft = (proj: StudioProject, force: boolean = false) => {
    const mapped: PhotoSequenceItem[] = (proj.scenes || [])
      .map((s, idx) => ({ id: s.id || `photo_${Date.now()}_${idx}`, url: s.stillPosterUrl || s.stillUrl || "", title: s.title || interpolateTranslation(frameLabelRef.current, { index: idx + 1 }) }))
      .filter((item) => Boolean(item.url));
    if (force) { revokeDraftBlobUrls(draftPhotosRef.current); setDraftPhotos(mapped); }
    else if (mapped.length > 0) setDraftPhotos((curr) => (curr.length > 0 ? curr : mapped));
    if (proj.settings?.aspectRatio) setDraftAspectRatio(proj.settings.aspectRatio);
    if (proj.cameraMotion) setDraftCameraMotion(proj.cameraMotion);
  };

  useEffect(() => {
    isMountedRef.current = true;
    clearEphemeralDraftStorage();
    const handleUnloadOrLeave = () => { clearEphemeralDraftStorage(); revokeDraftBlobUrls(draftPhotosRef.current); };

    const applyUrlState = (userProjects: StudioProject[]) => {
      if (typeof window === "undefined") return;
      const urlParams = new URLSearchParams(window.location.search);
      const projectIdParam = urlParams.get("projectId");
      const isNewParam = urlParams.get("new") === "1";
      const target = projectIdParam ? userProjects.find((p) => p.id === projectIdParam) : undefined;

      generationEpochRef.current += 1;
      setSelectedSceneIndex(0);
      setGlobalProgress(0);
      lastProgressValRef.current = 0;
      setIsExportModalOpen(false);
      if (target) {
        setActiveProject(target);
        setViewportMode(target.settings?.aspectRatio === "9:16" ? "mobile" : "desktop");
        setViewMode(isProjectReadyForPlayback(target) ? "preview" : "create");
        syncProjectToDraft(target, true);
        setWorkspaceSessionKey((k) => k + 1);
      } else if (isNewParam) {
        revokeDraftBlobUrls(draftPhotosRef.current);
        setActiveProject(null);
        setDraftPhotos([]);
        setViewMode("create");
        setWorkspaceSessionKey((k) => k + 1);
      } else {
        setActiveProject(null);
        setViewMode("hub");
      }
    };

    const handlePopState = () => { if (isMountedRef.current) applyUrlState(projectsRef.current); };
    if (typeof window !== "undefined") {
      window.addEventListener("beforeunload", handleUnloadOrLeave);
      window.addEventListener("pagehide", handleUnloadOrLeave);
      window.addEventListener("popstate", handlePopState);
    }

    const unsubAutosave = StudioClient.onAutosaveStatus((status) => { if (isMountedRef.current) setAutosaveStatus(status); });
    refreshCredits();
    setIsLoadingProjects(true);

    StudioClient.fetchProjects()
      .then((remoteList) => {
        if (!isMountedRef.current) return;
        const userProjects = remoteList.filter((p) => !p.id.startsWith("sample-") && !p.id.startsWith("demo-") && p.id !== "samsung-s26-ultra");
        setProjects(userProjects);
        if (!userNavigatedRef.current) applyUrlState(userProjects);
      })
      .catch(() => {})
      .finally(() => { if (isMountedRef.current) setIsLoadingProjects(false); });

    return () => {
      isMountedRef.current = false;
      generationEpochRef.current += 1;
      unsubAutosave();
      if (typeof window !== "undefined") {
        window.removeEventListener("beforeunload", handleUnloadOrLeave);
        window.removeEventListener("pagehide", handleUnloadOrLeave);
        window.removeEventListener("popstate", handlePopState);
      }
      clearEphemeralDraftStorage();
      revokeDraftBlobUrls(draftPhotosRef.current);
    };
  }, []);

  const handleOpenHub = () => {
    userNavigatedRef.current = true;
    generationEpochRef.current += 1;
    StudioClient.cancelActiveGeneration();
    setIsExportModalOpen(false);
    setActiveProject(null);
    setViewMode("hub");
    if (typeof window !== "undefined" && window.history?.pushState) window.history.pushState(null, "", "/studio");
  };

  const handleSelectProject = (proj: StudioProject) => {
    userNavigatedRef.current = true;
    generationEpochRef.current += 1;
    StudioClient.cancelActiveGeneration();
    setIsExportModalOpen(false);
    setActiveProject(proj);
    setSelectedSceneIndex(0);
    setGlobalProgress(0);
    lastProgressValRef.current = 0;
    setViewportMode(proj.settings?.aspectRatio === "9:16" ? "mobile" : "desktop");
    syncProjectToDraft(proj, true);
    setWorkspaceSessionKey((k) => k + 1);
    setViewMode(isProjectReadyForPlayback(proj) ? "preview" : "create");
    if (typeof window !== "undefined" && window.history?.pushState) window.history.pushState(null, "", `/studio?projectId=${proj.id}`);
  };

  const handleStartNewWorld = () => {
    userNavigatedRef.current = true;
    generationEpochRef.current += 1;
    StudioClient.cancelActiveGeneration();
    studioStartTimeRef.current = Date.now();
    setIsExportModalOpen(false);
    clearEphemeralDraftStorage();
    revokeDraftBlobUrls(draftPhotosRef.current);
    setDraftPhotos([]);
    setDraftAspectRatio("16:9");
    setDraftCameraMotion("forward-dive");
    setActiveProject(null);
    setWorkspaceSessionKey((k) => k + 1);
    setViewMode("create");
    if (typeof window !== "undefined" && window.history?.pushState) window.history.pushState(null, "", "/studio?new=1");
  };

  const handleEditPhotos = () => {
    if (activeProject) syncProjectToDraft(activeProject, false);
    setWorkspaceSessionKey((k) => k + 1);
    setViewMode("create");
  };

  const handleDeleteProject = async (id: string) => {
    try {
      const ok = await StudioClient.deleteProject(id);
      if (ok && isMountedRef.current) {
        setProjects((prev) => prev.filter((p) => p.id !== id));
        if (activeProjectRef.current?.id === id) handleOpenHub();
      }
    } catch (err) {
      console.error("[StudioPage] Failed to delete project:", err);
    }
  };

  const handleGenerationComplete = (newProject: StudioProject) => {
    const ttfrMs = Date.now() - studioStartTimeRef.current;
    analyticsTracker.trackTimeToFirstRender({
      projectId: newProject.id, ttfrMs, ttfrSeconds: Number((ttfrMs / 1000).toFixed(2)),
      pipelineMode: "custom_images", sceneCount: newProject.scenes.length,
      startedAt: new Date(studioStartTimeRef.current).toISOString(), renderedAt: new Date().toISOString(),
    });
    generationEpochRef.current += 1;
    setProjects((prev) => [newProject, ...prev.filter((p) => p.id !== newProject.id)]);
    setActiveProject(newProject);
    setSelectedSceneIndex(0);
    setGlobalProgress(0);
    lastProgressValRef.current = 0;
    setViewportMode(newProject.settings?.aspectRatio === "9:16" ? "mobile" : "desktop");
    syncProjectToDraft(newProject, true);
    setViewMode(isProjectReadyForPlayback(newProject) ? "preview" : "create");
    if (typeof window !== "undefined" && window.history?.pushState) window.history.pushState(null, "", `/studio?projectId=${newProject.id}`);
    refreshCredits();
  };

  const stripProjectVideos = (p: StudioProject, status: StudioProject["status"]): StudioProject => ({
    ...p,
    status,
    scenes: p.scenes.map((s) => ({
      ...s, videoDesktopUrl: "", videoMobileUrl: "", connectorVideoUrl: undefined,
      videoHdDesktopUrl: undefined, videoHdMobileUrl: undefined, videoUrl: undefined, clipDesktop: undefined, clipMobile: undefined,
    })),
  });

  const handleProjectRegistered = (regId: string) => {
    if (!isMountedRef.current || viewModeRef.current !== "create") return;
    const captureEpoch = generationEpochRef.current;
    studioStartTimeRef.current = Date.now();
    setProjects((prev) => prev.map((p) => (p.id === regId ? stripProjectVideos(p, "generating") : p)));
    setActiveProject((prev) => (prev && prev.id === regId ? stripProjectVideos(prev, "generating") : prev));
    StudioClient.fetchProjectById(regId).then((fetched) => {
      if (!isMountedRef.current || captureEpoch !== generationEpochRef.current || viewModeRef.current !== "create" || !fetched) return;
      const clean = stripProjectVideos(fetched, "generating");
      setProjects((prev) => {
        const existing = prev.find((p) => p.id === regId);
        if (existing && (existing.status === "ready" || existing.status === "error")) return prev;
        return [clean, ...prev.filter((p) => p.id !== regId)];
      });
      setActiveProject((prev) => {
        if (prev && prev.id === regId && (prev.status === "ready" || prev.status === "error")) return prev;
        return !prev || prev.id === regId ? clean : prev;
      });
    }).catch(() => {});
  };

  const handleGenerationFailed = (failedId?: string) => {
    if (!failedId) return;
    setProjects((prev) => prev.map((p) => (p.id === failedId ? stripProjectVideos(p, "error") : p)));
    setActiveProject((prev) => (prev && prev.id === failedId ? stripProjectVideos(prev, "error") : prev));
    refreshCredits();
  };

  const handleExportConflict = useCallback((conflictId: string) => {
    StudioClient.fetchProjectById(conflictId).then((fresh) => {
      if (!isMountedRef.current || !fresh) return;
      setProjects((prev) => prev.map((p) => (p.id === conflictId ? fresh : p)));
      setActiveProject((prev) => {
        if (!prev || prev.id !== conflictId) return prev;
        if (!isProjectReadyForPlayback(fresh)) setViewMode("create");
        return fresh;
      });
      if (activeProjectRef.current?.id === conflictId && !isProjectReadyForPlayback(fresh)) setIsExportModalOpen(false);
    }).catch(() => {});
  }, []);

  const isProjectReady = useMemo(() => isProjectReadyForPlayback(activeProject), [activeProject]);
  const playableScenes = useMemo(() => getPlayableProjectScenes(activeProject), [activeProject]);

  return (
    <div className="flex flex-col h-[calc(100dvh-3.5rem)] bg-[#fbfbfd] text-[#1d1d1f] dark:bg-[#08080a] dark:text-white overflow-hidden select-none transition-colors duration-200">
      <StudioHeaderBar
        projects={projects} activeProject={activeProject} autosaveStatus={autosaveStatus} userCredits={userCredits}
        isProjectReady={isProjectReady} viewMode={viewMode} viewportMode={viewportMode}
        onViewportModeChange={setViewportMode} onOpenHub={handleOpenHub} onSelectProject={handleSelectProject}
        onStartNewWorld={handleStartNewWorld} onOpenExportModal={() => setIsExportModalOpen(true)}
        onToggleViewMode={() => (viewMode === "preview" ? handleEditPhotos() : setViewMode("preview"))}
        onExportConflict={handleExportConflict}
      />
      <div className="flex-1 overflow-y-auto">
        {viewMode === "hub" ? (
          <StudioWorldsHub
            projects={projects} userCredits={userCredits} isLoading={isLoadingProjects}
            onSelectProject={handleSelectProject} onStartNewWorld={handleStartNewWorld}
            onDeleteProject={handleDeleteProject} onExportConflict={handleExportConflict}
          />
        ) : viewMode === "create" || !isProjectReady ? (
          <PhotoSequenceWorkspace
            key={workspaceSessionKey} projectId={activeProject?.id} photos={draftPhotos} onPhotosChange={setDraftPhotos}
            aspectRatio={draftAspectRatio} onAspectRatioChange={setDraftAspectRatio}
            cameraMotion={draftCameraMotion} onCameraMotionChange={setDraftCameraMotion}
            userCredits={userCredits ?? 0} creditsLoaded={userCredits !== null} onCreditsRefresh={refreshCredits}
            onProjectRegistered={handleProjectRegistered} onGenerationFailed={handleGenerationFailed}
            onGenerationComplete={handleGenerationComplete} onOpenTopUp={() => { window.location.href = "/dashboard"; }}
          />
        ) : activeProject && (
          <div className="flex flex-col h-full overflow-hidden">
            <div className="flex-1 relative overflow-hidden">
              <DualPreview
                key={activeProject.id} scenes={playableScenes} settings={activeProject.settings} creationMode={activeProject.creationMode}
                viewportMode={viewportMode} onViewportModeChange={setViewportMode} activeSceneIndex={selectedSceneIndex}
                activeProgress={globalProgress} onSelectScene={setSelectedSceneIndex} onProgress={handleThrottledProgress}
              />
            </div>
            <TimelineControls
              key={activeProject.id} scenes={playableScenes} activeProgress={globalProgress} activeSceneIndex={selectedSceneIndex}
              onProgressChange={(p) => {
                lastProgressValRef.current = p;
                setGlobalProgress(p);
                const idx = Math.min((playableScenes.length || 1) - 1, Math.floor(p * (playableScenes.length || 1)));
                setSelectedSceneIndex((prev) => (prev !== idx ? idx : prev));
              }}
            />
          </div>
        )}
      </div>
      {isExportModalOpen && activeProject && isProjectReady && viewMode === "preview" && (
        <ExportModal
          project={activeProject} isOpen={isExportModalOpen}
          onClose={() => setIsExportModalOpen(false)} onExportConflict={handleExportConflict}
        />
      )}
    </div>
  );
}
