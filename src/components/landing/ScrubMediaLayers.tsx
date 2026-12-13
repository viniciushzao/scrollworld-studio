"use client";

import React, { useEffect, useState } from "react";

interface ScrubMediaLayersProps {
  posterSrc: string;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  hdVideoRef?: React.RefObject<HTMLVideoElement | null>;
  isVideoLoaded: boolean;
  isHdReady?: boolean;
  hasVideoError?: boolean;
  mediaClassName?: string;
  posterFetchPriority?: "high" | "low" | "auto";
  onHdTransitionSettled?: () => void;
}

/**
 * Renders the instantaneous first-paint poster behind dual-stage scroll-scrubbed videos.
 * Keeps underlying layers at full opacity during crossfade (prevents alpha darken flash),
 * then promotes the background-loaded HD master cleanly onto `z-[2]`.
 */
export function ScrubMediaLayers({
  posterSrc,
  videoRef,
  hdVideoRef,
  isVideoLoaded,
  isHdReady = false,
  hasVideoError = false,
  mediaClassName = "object-cover object-center",
  posterFetchPriority = "high",
  onHdTransitionSettled,
}: ScrubMediaLayersProps) {
  const [isPosterSettled, setIsPosterSettled] = useState(false);
  const [hasHdOverlaySrc, setHasHdOverlaySrc] = useState(false);
  const showVideo = isVideoLoaded && !hasVideoError;
  const showHdVideo = Boolean(hdVideoRef) && isHdReady && !hasVideoError && hasHdOverlaySrc;

  useEffect(() => {
    setHasHdOverlaySrc(Boolean(hdVideoRef?.current?.getAttribute("src")));
  }, [hdVideoRef, isHdReady]);

  useEffect(() => {
    if (!showVideo) {
      setIsPosterSettled(false);
      return;
    }

    // Fallback ensures poster hides even when prefers-reduced-motion skips transitions
    const fallbackTimer = setTimeout(() => {
      setIsPosterSettled(true);
    }, 340);

    return () => clearTimeout(fallbackTimer);
  }, [showVideo]);

  useEffect(() => {
    if (!showHdVideo || !onHdTransitionSettled) return;
    const fallbackTimer = setTimeout(() => {
      onHdTransitionSettled();
    }, 340);
    return () => clearTimeout(fallbackTimer);
  }, [showHdVideo, onHdTransitionSettled]);

  return (
    <>
      <img
        src={posterSrc}
        alt=""
        width={1920}
        height={1080}
        loading={posterFetchPriority === "high" ? "eager" : "lazy"}
        decoding="async"
        aria-hidden="true"
        fetchPriority={posterFetchPriority}
        className={`absolute inset-0 w-full h-full ${mediaClassName} pointer-events-none select-none ${
          isPosterSettled && showVideo ? "opacity-0 invisible" : "opacity-100"
        }`}
      />
      <video
        ref={videoRef}
        data-scrub-layer="transient"
        muted
        playsInline
        preload="auto"
        crossOrigin="anonymous"
        aria-hidden="true"
        onTransitionEnd={(e) => {
          if (e.propertyName === "opacity" && showVideo) {
            setIsPosterSettled(true);
          }
        }}
        className={`absolute inset-0 z-[1] w-full h-full ${mediaClassName} pointer-events-none transition-opacity duration-300 ${
          showVideo ? "opacity-100" : "opacity-0"
        }`}
      />
      {hdVideoRef ? (
        <video
          ref={hdVideoRef}
          data-scrub-layer="hd"
          muted
          playsInline
          preload="auto"
          crossOrigin="anonymous"
          aria-hidden="true"
          onTransitionEnd={(e) => {
            if (e.propertyName === "opacity" && showHdVideo) {
              onHdTransitionSettled?.();
            }
          }}
          className={`absolute inset-0 z-[2] w-full h-full ${mediaClassName} pointer-events-none transition-opacity duration-300 ${
            showHdVideo ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : null}
    </>
  );
}
