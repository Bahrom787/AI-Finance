"use client";

import "@/vendor/liquid-glass/glass.css";

import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/utils";

import { useEffectsLevel } from "./effects-level";
import { sanitizeForSnapshot } from "./snapshot-sanitizer";

/** Minimal shape of the vendored Container we rely on (see src/vendor/liquid-glass). */
interface GlassContainer {
  element: HTMLDivElement;
  canvas: HTMLCanvasElement | null;
  gl: WebGLRenderingContext | null;
  gl_refs: Record<string, unknown>;
  _onScroll?: () => void;
  updateSizeFromDOM(): void;
}
interface GlassModule {
  Container: {
    new (options: { borderRadius?: number; type?: "rounded" | "circle" | "pill"; tintOpacity?: number }): GlassContainer;
    instances: GlassContainer[];
    waitingForSnapshot: GlassContainer[];
    pageSnapshot: HTMLCanvasElement | null;
    onclone?: (doc: Document) => void;
  };
}

let modulePromise: Promise<GlassModule> | null = null;
function loadGlass(): Promise<GlassModule> {
  // html2canvas + the vendored library are fetched only when a glass surface mounts.
  modulePromise ??= (import("@/vendor/liquid-glass/liquid-glass.js") as unknown as Promise<GlassModule>).then((mod) => {
    mod.Container.onclone = sanitizeForSnapshot; // see snapshot-sanitizer.ts
    return mod;
  });
  return modulePromise;
}

/** Teardown the library does not provide: detach listeners, free the WebGL context, unregister. */
function destroy(mod: GlassModule, c: GlassContainer) {
  if (c._onScroll) window.removeEventListener("scroll", c._onScroll);
  c.gl_refs = {}; // render() early-returns when gl_refs.gl is missing
  c.gl?.getExtension("WEBGL_lose_context")?.loseContext();
  c.element.remove();
  mod.Container.instances = mod.Container.instances.filter((i) => i !== c);
  mod.Container.waitingForSnapshot = mod.Container.waitingForSnapshot.filter((i) => i !== c);
}

/**
 * Liquid glass surface (github.com/dashersw/liquid-glass-js) around React children.
 *
 * The library refracts ONE html2canvas snapshot of the page, so use this only above content that
 * does not change while visible. The snapshot is re-taken on resize and theme change.
 * Children are real React nodes (portal) — keyboard and screen-reader behaviour is preserved.
 */
export function LiquidGlass({
  children,
  borderRadius = 28,
  type = "rounded",
  tintOpacity = 0.12,
  className,
  delayMs = 250,
}: {
  children: React.ReactNode;
  borderRadius?: number;
  type?: "rounded" | "pill";
  tintOpacity?: number;
  className?: string;
  delayMs?: number;
}) {
  const level = useEffectsLevel();
  const { resolvedTheme } = useTheme();
  const hostRef = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [generation, setGeneration] = useState(0);
  const instanceRef = useRef<GlassContainer | null>(null);
  const enabled = level !== "static";

  // Re-create (and re-snapshot) after resizes, debounced.
  useEffect(() => {
    if (!enabled) return;
    let t: ReturnType<typeof setTimeout>;
    const onResize = () => {
      clearTimeout(t);
      t = setTimeout(() => setGeneration((g) => g + 1), 400);
    };
    window.addEventListener("resize", onResize);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", onResize);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !hostRef.current) return;
    let cancelled = false;
    let instance: GlassContainer | null = null;
    let mod: GlassModule | null = null;
    // Let fonts and layout settle so the snapshot matches what is on screen.
    const timer = setTimeout(async () => {
      try {
        await document.fonts?.ready;
        mod = await loadGlass();
        if (cancelled || !hostRef.current) return;
        mod.Container.pageSnapshot = null; // force a fresh snapshot for this layout/theme
        instance = new mod.Container({ borderRadius, type, tintOpacity });
        instance.element.classList.add("sf-liquid-glass");
        instanceRef.current = instance;
        hostRef.current.appendChild(instance.element);
        setTarget(instance.element);
        requestAnimationFrame(() => instance?.updateSizeFromDOM());
      } catch {
        setTarget(null); // fallback stays visible
      }
    }, delayMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (mod && instance) destroy(mod, instance);
      instanceRef.current = null;
      setTarget(null);
    };
  }, [enabled, borderRadius, type, tintOpacity, resolvedTheme, generation, delayMs]);

  // Resize the glass canvas when the content changes size.
  useEffect(() => {
    if (!target) return;
    const ro = new ResizeObserver(() => instanceRef.current?.updateSizeFromDOM());
    ro.observe(target);
    return () => ro.disconnect();
  }, [target]);

  const fallback = (
    <div className={cn("glass rounded-[28px] border border-white/30 p-[10px] shadow-[0_20px_45px_-18px_rgb(8_16_40/0.45)]", className)} style={{ borderRadius }}>
      {children}
    </div>
  );

  if (!enabled) return fallback;
  return (
    <div ref={hostRef} className={cn("relative", className)}>
      {target ? createPortal(children, target) : fallback}
    </div>
  );
}
