"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { introProgress, stage } from "./state";
import { mixPalette, newPalette, PALETTES, skyAt, smoothstep, type Palette } from "./story";

/**
 * Where each chapter's world sits. The solar system is built around the
 * globe: the globe (at the origin) is its home planet, on an orbit of its own
 * between the subject planets, so Chapter II is a slow pull back from the
 * globe until the whole system is in view. The forest is far away.
 */
export const SPACE_K = 2; // the system's scale (it was designed at 1; the globe needs it bigger)
export const HOME_ORBIT = 8.5; // the globe's orbit, in system units
// Off to the camera's left at the end of Chapter I: the sun drifts into view as the camera pulls back.
const HOME_ANGLE = THREE.MathUtils.degToRad(40);
export const SPACE_C = new THREE.Vector3(-Math.cos(HOME_ANGLE), 0, Math.sin(HOME_ANGLE)).multiplyScalar(HOME_ORBIT * SPACE_K);
export const FOREST_C = new THREE.Vector3(36, -30, -48);

/** The sky this frame (read by lights, stars and anything that tints with the time of day). */
export const sky: Palette = newPalette();
const story = newPalette();

const srgb = (c: [number, number, number], out: THREE.Color) => out.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);

/** Grows the sky from the scroll position each frame; the first-visit entrance starts at a warm dawn. */
function updateSky() {
  skyAt(stage.story, story, stage.frozen);
  const entrance = stage.story < 1 ? 1 - smoothstep(introProgress(0, 1.8)) : 0;
  mixPalette(story, PALETTES.dawn, entrance, sky);
}

/**
 * A sky dome that follows the camera: the palette's three-stop gradient, plus
 * a soft nebula band on night skies (value-noise fbm, no textures). Drawn first
 * and never written to depth, so it is always the backdrop.
 */
export function SkyDome() {
  const camera = useThree((s) => s.camera);
  const mesh = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTop: { value: new THREE.Color() },
          uMid: { value: new THREE.Color() },
          uBottom: { value: new THREE.Color() },
          uNebula: { value: 0 },
          uTime: { value: 0 },
        },
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBottom;
          uniform float uNebula; uniform float uTime;
          varying vec3 vDir;
          float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
          float noise(vec3 p) {
            vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                       mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
          }
          float fbm(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
          void main() {
            vec3 d = normalize(vDir);
            float h = d.y;
            vec3 col = h > 0.0 ? mix(uMid, uTop, smoothstep(0.0, 0.55, h)) : mix(uMid, uBottom, smoothstep(0.0, 0.45, -h));
            if (uNebula > 0.001) {
              // A tilted band, like the Milky Way, with two colour layers.
              float bandW = exp(-pow(dot(d, normalize(vec3(0.35, 1.0, 0.25))), 2.0) * 7.0);
              float n = fbm(d * 3.2 + vec3(0.0, uTime * 0.004, 0.0));
              float m = fbm(d * 6.5 - 3.1);
              vec3 neb = mix(vec3(0.42, 0.22, 0.62), vec3(0.12, 0.55, 0.66), m) * pow(n, 2.4) * 1.6;
              neb += vec3(0.95, 0.55, 0.75) * pow(max(n - 0.55, 0.0) * 2.2, 3.0);
              col += neb * bandW * uNebula;
            }
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);

  useFrame(() => {
    updateSky();
    srgb(sky.top, mat.uniforms.uTop.value);
    srgb(sky.mid, mat.uniforms.uMid.value);
    srgb(sky.bottom, mat.uniforms.uBottom.value);
    mat.uniforms.uNebula.value = sky.nebula;
    mat.uniforms.uTime.value = stage.frozen ? 0 : performance.now() / 1000;
    mesh.current?.position.copy(camera.position);
  });

  return (
    <mesh ref={mesh} material={mat} renderOrder={-1000} frustumCulled={false}>
      <sphereGeometry args={[180, 32, 16]} />
    </mesh>
  );
}

/** Key, fill and ambient light, plus fog, all graded with the time of day. */
export function StoryLights() {
  const scene = useThree((s) => s.scene);
  const ambient = useRef<THREE.AmbientLight>(null);
  const key = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.DirectionalLight>(null);
  const fog = useMemo(() => new THREE.Fog("#ffffff", 400, 800), []);

  useEffect(() => {
    scene.fog = fog;
    return () => {
      scene.fog = null;
    };
  }, [scene, fog]);

  useFrame(() => {
    if (!ambient.current || !key.current || !fill.current) return;
    srgb(sky.ambientColor, ambient.current.color);
    ambient.current.intensity = sky.ambient;
    srgb(sky.keyColor, key.current.color);
    key.current.intensity = sky.key;
    fill.current.intensity = 0.9 * (0.4 + 0.6 * (1 - sky.stars));
    srgb(sky.mid, fog.color);
    fog.near = THREE.MathUtils.lerp(400, 7, sky.fog);
    fog.far = THREE.MathUtils.lerp(800, 42, sky.fog);
  });

  return (
    <>
      <ambientLight ref={ambient} intensity={0.55} />
      <directionalLight ref={key} position={[-5, 6, 5]} intensity={2.2} color="#fff1d6" />
      <directionalLight ref={fill} position={[6, 1, 2]} intensity={0.9} color="#cfe3ff" />
    </>
  );
}
