"use client";

import { useEffect, useRef, useState } from "react";

import { useEffectsLevel } from "@/components/effects/effects-level";
import { useActiveVisibility } from "@/components/effects/use-visibility";
import { cn } from "@/lib/utils";

import { LIQUID_LOGO_FRAGMENT, LIQUID_LOGO_PARAMS, LIQUID_LOGO_VERTEX } from "./liquid-logo-shader";
import { LogoMark, starMaskSvg } from "./logo-mark";

type Mode = "loop" | "hover";

// Brand gradient for the star: light lapis → porcelain, so the star stays light on the lapis tile
// exactly like the static mark (shape and identity are preserved; only the surface becomes liquid).
const BRAND_DARK = [0.55, 0.65, 0.95]; // ≈ #8ca6f2
const BRAND_LIGHT = [0.97, 0.98, 1.0];

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "shader compile failed");
  return shader;
}

function loadMask(size: number): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      canvas.getContext("2d")!.drawImage(img, 0, 0, size, size);
      resolve(canvas);
    };
    img.onerror = reject;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(starMaskSvg(size))}`;
  });
}

/**
 * The brand mark with a liquid-metal star (shader ported from collidingScopes/liquid-logo, MIT).
 * mode="loop": animates while visible (level "full"); mode="hover": animates only on hover/focus.
 * Falls back to the static SVG for level "static", reduced motion, or any WebGL failure.
 */
export function LiquidLogo({ size, mode = "loop", className }: { size: number; mode?: Mode; className?: string }) {
  const level = useEffectsLevel();
  const wrapRef = useRef<HTMLSpanElement>(null);
  const hostRef = useRef<HTMLSpanElement>(null);
  const visible = useActiveVisibility(wrapRef);
  const [hovered, setHovered] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const drawRef = useRef<((t: number) => void) | null>(null);
  const enabled = level !== "static" && !failed;

  // Create GL resources once; release them on unmount.
  useEffect(() => {
    if (!enabled) return;
    // A fresh canvas per run: after WEBGL_lose_context the old canvas can never get a working context again
    // (matters for React StrictMode double-invocation and size changes).
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.setAttribute("data-glass-ignore", "");
    canvas.className = "absolute inset-0 size-full transition-opacity";
    canvas.style.opacity = "0";
    hostRef.current?.appendChild(canvas);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.round(size * dpr);
    canvas.width = canvas.height = px;
    const gl = canvas.getContext("webgl", { premultipliedAlpha: false, alpha: true, antialias: false });
    if (!gl) {
      canvas.remove(); // `ready` stays false, so the static SVG star remains visible
      return;
    }
    let disposed = false;
    let program: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;
    let texture: WebGLTexture | null = null;
    const shaders: WebGLShader[] = [];

    try {
      shaders.push(compile(gl, gl.VERTEX_SHADER, LIQUID_LOGO_VERTEX), compile(gl, gl.FRAGMENT_SHADER, LIQUID_LOGO_FRAGMENT));
      program = gl.createProgram()!;
      shaders.forEach((s) => gl.attachShader(program!, s));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("link failed");
    } catch {
      canvas.remove(); // shader failed: keep the static SVG star
      return;
    }
    gl.useProgram(program);
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const pos = gl.getAttribLocation(program, "aVertexPosition");
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);

    const u = (name: string) => gl.getUniformLocation(program!, name);
    const p = LIQUID_LOGO_PARAMS;
    gl.viewport(0, 0, px, px);
    gl.uniform2f(u("u_resolution"), px, px);
    gl.uniform1f(u("u_speed"), p.speed);
    gl.uniform1f(u("u_iterations"), p.iterations);
    gl.uniform1f(u("u_scale"), p.scale);
    gl.uniform1f(u("u_dotFactor"), p.dotFactor);
    gl.uniform1f(u("u_dotMultiplier"), p.dotMultiplier);
    gl.uniform1f(u("u_vOffset"), p.vOffset);
    gl.uniform1f(u("u_intensityFactor"), p.intensityFactor);
    gl.uniform1f(u("u_expFactor"), p.expFactor);
    gl.uniform1f(u("u_noiseIntensity"), p.noiseIntensity);
    gl.uniform3f(u("u_colorFactors"), ...p.colorFactors);
    gl.uniform1f(u("u_colorShift"), p.colorShift);
    gl.uniform1f(u("u_logoOpacity"), 1);
    gl.uniform1f(u("u_logoScale"), 1);
    gl.uniform1f(u("u_logoAspectRatio"), 1);
    gl.uniform1f(u("u_logoInteractStrength"), p.logoInteractStrength);
    gl.uniform1i(u("u_logoBlendMode"), 0);
    gl.uniform3f(u("u_brandDark"), BRAND_DARK[0], BRAND_DARK[1], BRAND_DARK[2]);
    gl.uniform3f(u("u_brandLight"), BRAND_LIGHT[0], BRAND_LIGHT[1], BRAND_LIGHT[2]);
    gl.uniform1f(u("u_keepOriginal"), 0.12);
    const timeLoc = u("u_time");

    loadMask(px)
      .then((mask) => {
        if (disposed) return;
        texture = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
        gl.uniform1i(u("u_logoTexture"), 0);
        drawRef.current = (t: number) => {
          gl.uniform1f(timeLoc, t / 1000);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        };
        drawRef.current(4000); // first frame immediately
        canvas.style.opacity = "1";
        setReady(true);
      })
      .catch(() => setFailed(true));

    const onLost = (e: Event) => {
      e.preventDefault();
      setFailed(true);
    };
    canvas.addEventListener("webglcontextlost", onLost);

    return () => {
      disposed = true;
      drawRef.current = null;
      canvas.removeEventListener("webglcontextlost", onLost);
      if (texture) gl.deleteTexture(texture);
      if (buffer) gl.deleteBuffer(buffer);
      shaders.forEach((s) => gl.deleteShader(s));
      if (program) gl.deleteProgram(program);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    };
  }, [enabled, size]);

  // Animation loop: only when allowed, visible and (for hover mode) hovered.
  const animate = enabled && ready && level === "full" && visible && (mode === "loop" || hovered);
  useEffect(() => {
    if (!animate) return;
    let raf = 0;
    const start = performance.now() - 4000;
    const tick = (now: number) => {
      drawRef.current?.(now - start);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [animate]);

  return (
    <span
      ref={wrapRef}
      className={cn("relative inline-block shrink-0", className)}
      style={{ width: size, height: size }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
    >
      <LogoMark className="absolute inset-0 size-full" hideStar={enabled && ready} />
      <span ref={hostRef} className="absolute inset-0" aria-hidden />
    </span>
  );
}
