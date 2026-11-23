"use client";

import React, { useId } from "react";
import { cn } from "@/lib/utils";

export interface OrbitFlowIconProps {
  className?: string;
  size?: number;
  variant?: "color" | "monochrome";
  surface?: "none" | "squircle";
}

export function OrbitFlowIcon({
  className,
  size = 32,
  variant = "color",
  surface = "none",
}: OrbitFlowIconProps) {
  const uid = useId().replace(/:/g, "");
  const blueRingId = `of-blue-${uid}`;
  const blueHighlightId = `of-cyan-edge-${uid}`;
  const titaniumRingId = `of-titanium-${uid}`;
  const playGlowId = `of-play-${uid}`;
  const isMono = variant === "monochrome";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn("shrink-0 select-none", className)}
    >
      <defs>
        <linearGradient id={blueRingId} x1="12%" y1="88%" x2="88%" y2="12%">
          <stop offset="0%" stopColor="#0f4c9c" />
          <stop offset="45%" stopColor="#2997ff" />
          <stop offset="100%" stopColor="#00f3ff" />
        </linearGradient>
        <linearGradient id={blueHighlightId} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#2997ff" />
          <stop offset="100%" stopColor="#00f3ff" />
        </linearGradient>
        <linearGradient id={titaniumRingId} x1="15%" y1="15%" x2="85%" y2="85%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="48%" stopColor="#e2e2e8" />
          <stop offset="100%" stopColor="#7c8594" />
        </linearGradient>
        <filter id={playGlowId} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="2.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {surface === "squircle" && (
        <rect
          x="2"
          y="2"
          width="96"
          height="96"
          rx="22"
          fill="#000000"
          stroke={isMono ? "rgba(255,255,255,0.22)" : "rgba(41,151,255,0.32)"}
          strokeWidth="2"
        />
      )}

      {isMono ? (
        <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          {/* Outer tilted orbit */}
          <ellipse
            cx="50"
            cy="50"
            rx="38"
            ry="20"
            transform="rotate(-42 50 50)"
            strokeWidth="5.5"
          />
          {/* Crossed inner orbit */}
          <ellipse
            cx="50"
            cy="50"
            rx="34"
            ry="15"
            transform="rotate(34 50 50)"
            strokeWidth="4"
          />
          {/* Core play symbol */}
          <path
            d="M44 40.5L61.5 50L44 59.5Z"
            fill="currentColor"
            stroke="none"
          />
        </g>
      ) : (
        <g>
          {/* Back half of metallic titanium orbit */}
          <ellipse
            cx="50"
            cy="50"
            rx="34"
            ry="15.5"
            transform="rotate(34 50 50)"
            stroke={`url(#${titaniumRingId})`}
            strokeWidth="5.5"
            opacity="0.9"
          />

          {/* Primary Deep Blue -> Neon Cyan orbital ring */}
          <ellipse
            cx="50"
            cy="50"
            rx="38"
            ry="20.5"
            transform="rotate(-42 50 50)"
            stroke={`url(#${blueRingId})`}
            strokeWidth="8"
          />

          {/* Specular rim on primary orbital ring */}
          <ellipse
            cx="50"
            cy="50"
            rx="38"
            ry="20.5"
            transform="rotate(-42 50 50)"
            stroke={`url(#${blueHighlightId})`}
            strokeWidth="2"
            opacity="0.65"
          />

          {/* Interlocking foreground arc of titanium ring */}
          <path
            d="M21 31C32 23 56 31 74 49"
            stroke={`url(#${titaniumRingId})`}
            strokeWidth="5"
            strokeLinecap="round"
            opacity="0.96"
          />

          {/* Central glowing Neon Cyan play triangle */}
          <path
            d="M44 40L62 50L44 60Z"
            fill="#00f3ff"
            filter={`url(#${playGlowId})`}
          />
        </g>
      )}
    </svg>
  );
}

export interface OrbitFlowLogoProps {
  variant?: "horizontal" | "compact" | "isolated" | "monochrome";
  layout?: "inline" | "stacked";
  size?: "sm" | "md" | "lg" | "xl";
  showTagline?: boolean;
  tagline?: string;
  className?: string;
  iconClassName?: string;
}

const SIZE_MAP: Record<
  NonNullable<OrbitFlowLogoProps["size"]>,
  { icon: number; brandText: string; studioBadge: string; taglineText: string }
> = {
  sm: {
    icon: 28,
    brandText: "text-sm sm:text-[15px]",
    studioBadge: "text-[9px] sm:text-[10px]",
    taglineText: "text-[9px]",
  },
  md: {
    icon: 32,
    brandText: "text-[15px] sm:text-base",
    studioBadge: "text-[10px]",
    taglineText: "text-[10px]",
  },
  lg: {
    icon: 44,
    brandText: "text-xl sm:text-2xl",
    studioBadge: "text-xs sm:text-sm",
    taglineText: "text-[11px]",
  },
  xl: {
    icon: 56,
    brandText: "text-2xl sm:text-3xl",
    studioBadge: "text-sm sm:text-base",
    taglineText: "text-xs",
  },
};

export function OrbitFlowLogo({
  variant = "compact",
  layout = "inline",
  size = "md",
  showTagline = false,
  tagline = "60 FPS NATIVE • FREE-ROAMING CAMERA",
  className,
  iconClassName,
}: OrbitFlowLogoProps) {
  const metrics = SIZE_MAP[size];

  if (variant === "isolated" || variant === "monochrome") {
    return (
      <OrbitFlowIcon
        size={metrics.icon}
        variant={variant === "monochrome" ? "monochrome" : "color"}
        surface="squircle"
        className={cn(className, iconClassName)}
      />
    );
  }

  return (
    <div className={cn("inline-flex items-center gap-2.5", className)}>
      <OrbitFlowIcon
        size={metrics.icon}
        variant="color"
        surface="none"
        className={cn(
          "transition-transform duration-200 group-hover:scale-105",
          iconClassName
        )}
      />
      <div className="flex flex-col">
        <div
          className={cn(
            "flex items-center",
            layout === "stacked" ? "flex-col items-start gap-0" : "gap-1.5 sm:gap-2"
          )}
        >
          <span
            className={cn(
              "font-bold tracking-tight text-[#09090b] dark:text-white leading-none",
              metrics.brandText
            )}
          >
            OrbitFlow
          </span>
          {variant === "horizontal" ? (
            <span
              className={cn(
                "font-semibold tracking-[0.22em] uppercase leading-none text-[#0077b6] dark:text-[#00f3ff] dark:drop-shadow-[0_0_10px_rgba(0,243,255,0.45)]",
                metrics.studioBadge
              )}
            >
              STUDIO
            </span>
          ) : (
            <span
              className={cn(
                "font-mono font-semibold tracking-[0.16em] uppercase px-1.5 py-0.5 rounded-full leading-none",
                "text-[#0077b6] bg-[#0071e3]/10 border border-[#0071e3]/25",
                "dark:text-[#00f3ff] dark:bg-[#00f3ff]/10 dark:border-[#00f3ff]/35",
                metrics.studioBadge
              )}
            >
              STUDIO
            </span>
          )}
        </div>
        {showTagline && (
          <span
            className={cn(
              "mt-1 font-mono tracking-[0.14em] uppercase text-[#6e6e73] dark:text-[#e2e2e8]/75 leading-none",
              metrics.taglineText
            )}
          >
            {tagline}
          </span>
        )}
      </div>
    </div>
  );
}
