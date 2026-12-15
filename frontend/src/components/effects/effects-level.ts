"use client";

import { useSyncExternalStore } from "react";

/**
 * Decides how heavy visual effects may be on this device.
 *
 *   full   — WebGL backgrounds animate, liquid glass and liquid logo enabled
 *   lite   — effects render, but static/paused (no continuous animation)
 *   static — no WebGL at all; CSS fallbacks only
 *
 * The user can override "auto" in Settings → Visual effects. Reduced motion always caps at "lite".
 */
export type EffectsLevel = "full" | "lite" | "static";
export type EffectsPreference = "auto" | EffectsLevel;

const STORAGE_KEY = "sf.effects";
const listeners = new Set<() => void>();

export function readPreference(): EffectsPreference {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    if (value === "full" || value === "lite" || value === "static" || value === "auto") return value;
  } catch {
    /* storage unavailable */
  }
  return "auto";
}

export function setEffectsPreference(value: EffectsPreference): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch {
    /* ignore */
  }
  cached = null;
  listeners.forEach((l) => l());
}

let webglSupport: boolean | null = null;
export function supportsWebGL(): boolean {
  if (webglSupport !== null) return webglSupport;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    webglSupport = Boolean(gl);
    // Free the probe context immediately: browsers cap live WebGL contexts per page.
    (gl as WebGLRenderingContext | null)?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webglSupport = false;
  }
  return webglSupport;
}

interface NavigatorHints {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
}

export function detectAutoLevel(): EffectsLevel {
  if (!supportsWebGL()) return "static";
  const nav = navigator as Navigator & NavigatorHints;
  if (nav.connection?.saveData) return "static";
  const weakCpu = (navigator.hardwareConcurrency ?? 8) <= 4;
  const lowMemory = (nav.deviceMemory ?? 8) <= 4;
  const smallScreen = window.matchMedia("(max-width: 767px)").matches;
  if (weakCpu && lowMemory) return "static";
  if (weakCpu || lowMemory || smallScreen) return "lite";
  return "full";
}

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

let cached: EffectsLevel | null = null;
function compute(): EffectsLevel {
  if (cached) return cached;
  const pref = readPreference();
  let level: EffectsLevel = pref === "auto" ? detectAutoLevel() : pref;
  if (level === "full" && reducedMotion()) level = "lite";
  cached = level;
  return level;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  const onChange = () => {
    cached = null;
    cb();
  };
  mq.addEventListener("change", onChange);
  return () => {
    listeners.delete(cb);
    mq.removeEventListener("change", onChange);
  };
}

/** Current effects level; "static" during SSR so the server never renders WebGL. */
export function useEffectsLevel(): EffectsLevel {
  return useSyncExternalStore(subscribe, compute, () => "static");
}

export function useEffectsPreference(): EffectsPreference {
  return useSyncExternalStore(subscribe, readPreference, () => "auto");
}
