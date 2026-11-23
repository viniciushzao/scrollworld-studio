/**
 * Frame Interpolator & Progress Physics for ScrubEngine (ADR-005 & ADR-006)
 * Handles monotonic damping, cubic linger easing, and frame telemetry
 */

export function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), max);
}

export function lerp(a: number, b: number, factor: number): number {
  return a + (b - a) * factor;
}

/**
 * Critically Damped Spring Smoothing (SmoothDamp)
 * Produces gradual bell-shaped acceleration and natural gliding deceleration.
 * Eliminates sudden speed surges and abrupt brake-slam sensations.
 */
export function smoothDamp(
  current: number,
  target: number,
  velocityRef: { val: number },
  smoothTime: number,
  deltaTime: number
): number {
  smoothTime = Math.max(0.0001, smoothTime);
  const omega = 2 / smoothTime;
  const x = omega * deltaTime;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  let change = current - target;
  const originalTo = target;
  target = current - change;
  const temp = (velocityRef.val + omega * change) * deltaTime;
  velocityRef.val = (velocityRef.val - omega * temp) * exp;
  let output = target + (change + temp) * exp;

  if ((originalTo - current > 0) === (output > originalTo)) {
    output = originalTo;
    velocityRef.val = 0;
  }
  return output;
}

/**
 * Cubic linger easing: slows down motion near scene boundaries for Apple-grade presentation
 */
export function applyLingerEase(t: number, lingerFactor: number = 0.35): number {
  const k = clamp(lingerFactor, 0, 0.95);
  return t - (k / (2 * Math.PI)) * Math.sin(2 * Math.PI * t);
}

export interface SceneProgressResult {
  sceneIndex: number;
  localProgress: number;
  rawLocalProgress: number;
}

/**
 * Calculates current active scene and local scene progress from global progress
 */
export function computeSceneProgress(
  globalProgress: number,
  totalScenes: number,
  lingerFactor: number = 0.35
): SceneProgressResult {
  if (totalScenes <= 0) {
    return { sceneIndex: 0, localProgress: 0, rawLocalProgress: 0 };
  }

  const clamped = clamp(globalProgress, 0, 1);
  if (totalScenes === 1) {
    const localProgress = applyLingerEase(clamped, lingerFactor);
    return { sceneIndex: 0, localProgress, rawLocalProgress: clamped };
  }

  if (clamped >= 1) {
    return {
      sceneIndex: totalScenes - 1,
      localProgress: 1,
      rawLocalProgress: 1,
    };
  }

  const scaled = clamped * (totalScenes - 1);
  const sceneIndex = Math.min(Math.floor(scaled), totalScenes - 1);
  const rawLocalProgress = scaled - sceneIndex;
  const localProgress = applyLingerEase(rawLocalProgress, lingerFactor);

  return {
    sceneIndex,
    localProgress,
    rawLocalProgress,
  };
}

export class FpsTracker {
  private frameCount = 0;
  private currentFps = 60;
  private lastFpsUpdate = typeof performance !== "undefined" ? performance.now() : 0;

  public tick(now: number, onFpsUpdate?: (fps: number) => void): number {
    this.frameCount++;
    if (now - this.lastFpsUpdate >= 1000) {
      this.currentFps = Math.round((this.frameCount * 1000) / (now - this.lastFpsUpdate));
      this.frameCount = 0;
      this.lastFpsUpdate = now;
      if (onFpsUpdate) onFpsUpdate(this.currentFps);
    }
    return this.currentFps;
  }

  public get fps(): number {
    return this.currentFps;
  }

  public reset(): void {
    this.frameCount = 0;
    this.currentFps = 60;
    this.lastFpsUpdate = typeof performance !== "undefined" ? performance.now() : 0;
  }
}
