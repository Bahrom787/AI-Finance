"use client";

import dynamic from "next/dynamic";
import { useTheme } from "next-themes";
import { useRef } from "react";

import { cn } from "@/lib/utils";

import { useEffectsLevel } from "./effects-level";
import { useActiveVisibility } from "./use-visibility";

/** Brand palettes for the gradient (lapis / turquoise / saffron), per theme. */
const PALETTES = {
  light: { color1: "#2346a8", color2: "#0b968f", color3: "#e9a23b", base: "#dfe6f5" },
  dark: { color1: "#14275f", color2: "#0b6f6b", color3: "#8a5a17", base: "#0a1020" },
} as const;

export type BackdropPalette = (typeof PALETTES)[keyof typeof PALETTES];

function StaticGradient({ palette, className }: { palette: BackdropPalette; className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("absolute inset-0", className)}
      style={{
        background: `radial-gradient(120% 90% at 15% 20%, ${palette.color1} 0%, transparent 60%), radial-gradient(90% 80% at 85% 70%, ${palette.color2} 0%, transparent 60%), radial-gradient(70% 60% at 60% 10%, ${palette.color3} 0%, transparent 55%), ${palette.base}`,
      }}
    />
  );
}

// three.js + R3F + shadergradient are only fetched when a backdrop actually renders.
const ShaderCanvas = dynamic(() => import("./shader-backdrop-canvas"), { ssr: false });

/**
 * Animated ShaderGradient background (github.com/ruucm/shadergradient) with brand colours.
 * full   → animated while on screen and the tab is visible
 * lite   → rendered once, not animated
 * static → CSS gradient of the same colours (no WebGL)
 */
/** `distance` is the camera distance: lower = closer, needed for wide/short containers so the plane fills them. */
export function ShaderBackdrop({ className, intensity = 1, distance = 3.6 }: { className?: string; intensity?: number; distance?: number }) {
  const level = useEffectsLevel();
  const { resolvedTheme } = useTheme();
  const palette = PALETTES[resolvedTheme === "dark" ? "dark" : "light"];
  const ref = useRef<HTMLDivElement>(null);
  const visible = useActiveVisibility(ref, "200px");

  return (
    <div ref={ref} aria-hidden data-glass-ignore className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)} style={{ opacity: intensity }}>
      <StaticGradient palette={palette} />
      {level !== "static" && <ShaderCanvas palette={palette} animate={level === "full" && visible} distance={distance} />}
    </div>
  );
}
