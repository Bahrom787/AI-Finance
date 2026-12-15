"use client";

import { ShaderGradient, ShaderGradientCanvas } from "@shadergradient/react";

import type { BackdropPalette } from "./shader-backdrop";

/** Heavy part of ShaderBackdrop, loaded via next/dynamic. Props follow the ShaderGradient README. */
export default function ShaderBackdropCanvas({ palette, animate, distance }: { palette: BackdropPalette; animate: boolean; distance: number }) {
  return (
    <ShaderGradientCanvas
      style={{ position: "absolute", inset: 0 }}
      pixelDensity={1}
      fov={45}
      pointerEvents="none"
      lazyLoad
      rootMargin="200px"
      powerPreference="low-power"
    >
      <ShaderGradient
        type="plane"
        animate={animate ? "on" : "off"}
        uSpeed={0.12}
        uStrength={3.2}
        uDensity={1.2}
        uFrequency={5.5}
        uAmplitude={1}
        cDistance={distance}
        cPolarAngle={90}
        cAzimuthAngle={180}
        positionX={-1.4}
        positionY={0}
        positionZ={0}
        rotationX={0}
        rotationY={10}
        rotationZ={50}
        color1={palette.color1}
        color2={palette.color2}
        color3={palette.color3}
        brightness={1.1}
        lightType="3d"
        envPreset="city"
        reflection={0.1}
        grain="off"
      />
    </ShaderGradientCanvas>
  );
}
