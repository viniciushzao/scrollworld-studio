import { SceneMedia } from "./types";
import { VideoWindowManager } from "./video-window-manager";

export interface ScrubDomLayers {
  posterContainer: HTMLElement;
  videoContainer: HTMLElement;
  overlayContainer: HTMLElement;
}

export function createScrubDomLayers(container: HTMLElement): ScrubDomLayers {
  Object.assign(container.style, {
    position: "relative",
    overflow: "hidden",
    userSelect: "none",
    webkitUserSelect: "none",
    touchAction: "none",
    backgroundColor: "#000000",
  });

  const createLayer = (cls: string, zIndex: string) => {
    const el = document.createElement("div");
    el.className = cls;
    Object.assign(el.style, {
      position: "absolute",
      inset: "0",
      zIndex,
      pointerEvents: "none",
      overflow: "hidden",
    });
    container.appendChild(el);
    return el;
  };

  return {
    posterContainer: createLayer("scrollworld-posters-layer", "1"),
    videoContainer: createLayer("scrollworld-video-pool-layer", "2"),
    overlayContainer: createLayer("scrollworld-overlay-layer", "3"),
  };
}

export function renderPosterElements(
  posterContainer: HTMLElement,
  scenes: SceneMedia[],
  windowManager: VideoWindowManager
): HTMLImageElement[] {
  posterContainer.innerHTML = "";
  const posterImages: HTMLImageElement[] = [];

  scenes.forEach((scene, index) => {
    const poster = windowManager.resolvePosterUrl(index, "still");
    if (!poster) return;

    const img = document.createElement("img");
    img.src = poster;
    img.alt = scene.title || `Scene ${index + 1}`;
    img.dataset.sceneIndex = index.toString();
    img.loading = index === 0 ? "eager" : "lazy";
    Object.assign(img.style, {
      position: "absolute",
      inset: "0",
      width: "100%",
      height: "100%",
      objectFit: "cover",
      objectPosition: "center center",
      opacity: index === 0 ? "1" : "0",
      transition: "opacity 0.22s cubic-bezier(0.16, 1, 0.3, 1)",
      willChange: "opacity",
    });
    posterContainer.appendChild(img);
    posterImages.push(img);
  });

  return posterImages;
}

export function updatePosterBoundaryLock(
  posterImages: HTMLImageElement[],
  currentSceneIndex: number,
  localSceneProgress: number,
  activeScene: SceneMedia | undefined,
  windowManager: VideoWindowManager
): void {
  if (!activeScene) return;

  posterImages.forEach((img, idx) => {
    if (idx === currentSceneIndex) {
      if (localSceneProgress <= 0.02 && activeScene.firstFramePosterUrl) {
        const firstFrameUrl = windowManager.resolveUrl(
          activeScene.firstFramePosterUrl
        );
        if (img.src !== firstFrameUrl) img.src = firstFrameUrl;
      } else if (localSceneProgress >= 0.98 && activeScene.lastFramePosterUrl) {
        const lastFrameUrl = windowManager.resolveUrl(
          activeScene.lastFramePosterUrl
        );
        if (img.src !== lastFrameUrl) img.src = lastFrameUrl;
      }
      img.style.opacity = "1";
    } else {
      img.style.opacity = "0";
    }
  });
}
