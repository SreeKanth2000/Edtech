"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { diveCloud, diveT } from "./camera-rig";
import { sky } from "./sky-dome";
import { stage } from "./state";

/**
 * Chapter II → III: the cloud layer the camera plunges through as it dives
 * into the globe. A full-screen quad (drawn in clip space, over everything)
 * of drifting fbm clouds that swell toward the viewer while they thicken, so
 * it feels like flying into them. At its thickest it hides the hand-over from
 * the globe to the forest. Tinted with the sky of the moment.
 */
export function DiveClouds() {
  const size = useThree((s) => s.size);
  const mesh = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uAmount: { value: 0 },
          uZoom: { value: 0 },
          uTime: { value: 0 },
          uAspect: { value: 1 },
          uLight: { value: new THREE.Color() },
          uShade: { value: new THREE.Color() },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        fog: false,
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uAmount; uniform float uZoom; uniform float uTime; uniform float uAspect;
          uniform vec3 uLight; uniform vec3 uShade;
          varying vec2 vUv;
          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float noise(vec2 p) {
            vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
          }
          float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }
          void main() {
            vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
            // Flying in: the clouds swell outward from the centre as the dive goes on.
            vec2 q = p / (0.6 + uZoom * 2.4) * 3.0;
            float n = fbm(q + vec2(uTime * 0.03, -uTime * 0.02));
            float m = fbm(q * 2.3 - vec2(uTime * 0.05, 0.0) + 3.7);
            float d = n * 0.7 + m * 0.3;
            float a = clamp(uAmount * 1.9 - (1.0 - d) * 1.0 - length(p) * 0.15 * (1.0 - uAmount), 0.0, 1.0);
            vec3 col = mix(uShade, uLight, smoothstep(0.35, 0.8, d));
            gl_FragColor = vec4(col, a);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);

  const white = useMemo(() => new THREE.Color("#ffffff"), []);
  const mid = useMemo(() => new THREE.Color(), []);

  useFrame(() => {
    const amount = diveCloud(stage.story);
    if (mesh.current) mesh.current.visible = amount > 0.002 || stage.warm;
    if (amount <= 0.002) return;
    mid.setRGB(sky.mid[0], sky.mid[1], sky.mid[2], THREE.SRGBColorSpace);
    mat.uniforms.uLight.value.copy(white).lerp(mid, 0.45);
    mat.uniforms.uShade.value.copy(mid).lerp(white, 0.18);
    mat.uniforms.uAmount.value = amount;
    mat.uniforms.uZoom.value = diveT(stage.story);
    mat.uniforms.uTime.value = performance.now() / 1000;
    mat.uniforms.uAspect.value = size.width / Math.max(size.height, 1);
  });

  return (
    <mesh ref={mesh} material={mat} renderOrder={1000} frustumCulled={false}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
}
