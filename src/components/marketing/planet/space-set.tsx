"use client";

import { Billboard, Html, Sparkles } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { SUBJECTS } from "../subjects-data";
import { OrbitLine } from "./cosmos";
import { crumple, hash, overDomControl } from "./paper";
import { HOME_ORBIT, SPACE_C, SPACE_K } from "./sky-dome";
import { stage } from "./state";
import { ramp } from "./story";

/** World positions of the subject planets this frame (the camera leans toward the focused one). */
export const planetPositions: THREE.Vector3[] = SUBJECTS.map(() => SPACE_C.clone());

// ---------- Procedural planet surfaces (equirectangular canvas textures, no downloads) ----------

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v),
    w,
  );
}
function fbm3(x: number, y: number, z: number, oct = 4): number {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) {
    v += a * noise3(x * f, y * f, z * f);
    f *= 2.07;
    a *= 0.5;
  }
  return v;
}

type Style = "bands" | "earth" | "storm" | "desert" | "crystal" | "tech";
type RGB = [number, number, number];
const rgb = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Made once per visit: the same style and seed always give the same surface.
const textureCache = new Map<string, THREE.CanvasTexture>();

/**
 * 128 × 64 is plenty for a planet this size on screen (with linear filtering), and a quarter of the
 * work of 256 × 128, which froze slower phones for most of a second.
 */
function planetTexture(style: Style, seed: number): THREE.CanvasTexture {
  const key = `${style}:${seed}`;
  const hit = textureCache.get(key);
  if (hit) return hit;
  const W = 128, H = 64;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const img = g.createImageData(W, H);
  const P = {
    bands: [rgb("#1d3f9e"), rgb("#4f8dff"), rgb("#bcd6ff")],
    earth: [rgb("#1f6fd1"), rgb("#3fbf8a"), rgb("#f2e1a8")],
    storm: [rgb("#b8473f"), rgb("#ff8a6e"), rgb("#ffe0c4")],
    desert: [rgb("#a8741c"), rgb("#ffc83d"), rgb("#fff0c2")],
    crystal: [rgb("#4b2a8f"), rgb("#9a6dff"), rgb("#e4d6ff")],
    tech: [rgb("#062a38"), rgb("#0f6b80"), rgb("#7ff0ff")],
  }[style];
  for (let y = 0; y < H; y++) {
    const lat = (y / (H - 1) - 0.5) * Math.PI;
    for (let x = 0; x < W; x++) {
      const lon = (x / W) * Math.PI * 2;
      const dx = Math.cos(lat) * Math.cos(lon), dy = Math.sin(lat), dz = Math.cos(lat) * Math.sin(lon);
      const n = fbm3(dx * 2.2 + seed, dy * 2.2, dz * 2.2);
      let col: RGB;
      if (style === "bands" || style === "storm") {
        const b = 0.5 + 0.5 * Math.sin(dy * 13 + n * 4.5);
        col = b < 0.5 ? mix(P[0], P[1], b * 2) : mix(P[1], P[2], (b - 0.5) * 2);
        if (style === "storm") {
          const spot = Math.hypot(lon - 3.6, (lat + 0.32) * 2.2);
          if (spot < 0.42) col = mix(rgb("#ff5a4a"), col, Math.pow(spot / 0.42, 2));
        }
      } else if (style === "earth") {
        const land = n > 0.53;
        col = land ? mix(P[1], P[2], Math.min(1, (n - 0.53) * 4)) : mix(P[0], rgb("#69b4ff"), n);
        if (Math.abs(dy) > 0.86) col = mix(col, [255, 255, 255], 0.85);
      } else if (style === "desert") {
        col = mix(P[0], P[2], n);
        const crater = fbm3(dx * 9 + 4, dy * 9, dz * 9, 2);
        if (crater > 0.68) col = mix(col, P[0], 0.6);
      } else if (style === "crystal") {
        col = mix(P[0], P[2], Math.pow(n, 1.3));
      } else {
        const grid = Math.abs(Math.sin(lon * 9)) < 0.05 || Math.abs(Math.sin(lat * 9)) < 0.05;
        col = grid ? P[2] : mix(P[0], P[1], n);
      }
      const k = (y * W + x) * 4;
      img.data[k] = col[0];
      img.data[k + 1] = col[1];
      img.data[k + 2] = col[2];
      img.data[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return tex;
}

function ringTexture(colors: string[]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 4;
  const g = c.getContext("2d")!;
  for (let x = 0; x < 256; x++) {
    const n = hash3(x * 0.13, 1, 2);
    g.fillStyle = colors[Math.floor((x / 256) * colors.length)];
    g.globalAlpha = 0.25 + n * 0.6;
    g.fillRect(x, 0, 1, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A ring whose texture runs from the inner to the outer edge. */
function ringGeometry(inner: number, outer: number): THREE.RingGeometry {
  const g = new THREE.RingGeometry(inner, outer, 96, 1);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    uv.setXY(i, (r - inner) / (outer - inner), 0.5);
  }
  return g;
}

function atmosphereMaterial(color: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uPower; varying vec3 vN; varying vec3 vV;
      void main() {
        float f = pow(1.0 - max(dot(vN, vV), 0.0), 2.6);
        gl_FragColor = vec4(uColor, f * 1.3 * uPower);
        #include <colorspace_fragment>
      }`,
  });
}

// ---------- One planet per qualification (IGCSE, AS & A Level, IBDP) ----------

type PlanetDef = { style: Style; size: number; orbit: number; period: number; phase: number; tilt: number; ring?: string[]; moons?: number };
const PLANET_LOOKS: PlanetDef[] = [
  { style: "bands", size: 1.0, orbit: 4.9, period: 70, phase: 0.6, tilt: 0.08, ring: ["#bcd6ff", "#ffffff", "#8fb0ff"] },
  { style: "crystal", size: 0.9, orbit: 10.6, period: 120, phase: 2.6, tilt: 0.12, moons: 2 },
  { style: "storm", size: 1.15, orbit: 14.6, period: 160, phase: 4.6, tilt: 0.1, ring: ["#ffd0c8", "#ff8a7a"] },
];
/** One planet per row in the subjects section (extra rows reuse the looks). */
const PLANETS: PlanetDef[] = SUBJECTS.map((_, i) => PLANET_LOOKS[i % PLANET_LOOKS.length]);

function SubjectPlanet({ def, index, onSelect }: { def: PlanetDef; index: number; onSelect: (slug: string) => void }) {
  const subject = SUBJECTS[index];
  const carrier = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const spring = useRef({ s: 1, v: 0 });
  const { tex, mat, atmo, ring, ringTex } = useMemo(() => {
    const tex = planetTexture(def.style, index * 3.7);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: def.style === "crystal" ? 0.4 : 0.85,
      metalness: def.style === "crystal" ? 0.2 : 0,
      flatShading: def.style === "crystal",
      emissive: def.style === "tech" ? new THREE.Color("#22b8cf") : new THREE.Color("#000000"),
      emissiveIntensity: def.style === "tech" ? 0.25 : 0,
    });
    const atmo = atmosphereMaterial(subject.color);
    const ringTex = def.ring ? ringTexture(def.ring) : null;
    const ring = ringTex ? new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, side: THREE.DoubleSide, depthWrite: false }) : null;
    return { tex, mat, atmo, ring, ringTex };
  }, [def, index, subject.color]);
  useEffect(() => () => {
    tex.dispose();
    mat.dispose();
    atmo.dispose();
    ring?.dispose();
    ringTex?.dispose();
  }, [tex, mat, atmo, ring, ringTex]);
  const sphere = useMemo(() => (def.style === "crystal" ? crumple(new THREE.IcosahedronGeometry(1, 2), 0.02, 70) : new THREE.SphereGeometry(1, 48, 32)), [def.style]);
  const ringGeo = useMemo(() => (def.ring ? ringGeometry(1.35, 2.1) : null), [def.ring]);

  useFrame((_, delta) => {
    const c = carrier.current;
    const b = body.current;
    if (!c || !b) return;
    const dt = Math.min(delta, 0.05);
    const t = performance.now() / 1000;
    // Orbits run on their own and are pushed along by scrolling (inner planets faster).
    const a = def.phase + (stage.frozen ? 0 : (t * Math.PI * 2) / def.period) + (stage.story - 2) * (5 / def.orbit);
    c.position.set(Math.cos(a) * def.orbit, 0, Math.sin(a) * def.orbit);
    if (!stage.frozen) b.rotation.y += dt * 0.25;
    c.getWorldPosition(planetPositions[index]);

    const isFocus = stage.focusSubject === index;
    if (isFocus !== focused) setFocused(isFocus);
    const sp = spring.current;
    sp.v += (160 * ((hovered || isFocus ? 1.28 : 1) - sp.s) - 11 * sp.v) * dt;
    sp.s += sp.v * dt;
    // They come up out of the dark as the camera pulls back from the globe.
    const grow = ramp(stage.story, 0.95 + index * 0.05, 1.35 + index * 0.05);
    c.scale.setScalar(sp.s * def.size * grow + 0.0001);
    atmo.uniforms.uPower.value += ((hovered || isFocus ? 2.2 : 1) - atmo.uniforms.uPower.value) * (1 - Math.exp(-dt * 6));
  });

  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (!overDomControl(e)) setHovered(true);
  };

  return (
    <group rotation={[def.tilt, 0, 0]}>
      <OrbitLine radius={def.orbit} color="#9fb2ff" opacity={0.22} delay={0} />
      <group ref={carrier}>
        <group ref={body}>
          <mesh
            geometry={sphere}
            material={mat}
            onPointerOver={over}
            onPointerOut={() => setHovered(false)}
            onClick={(e) => {
              e.stopPropagation();
              if (!overDomControl(e)) onSelect(subject.slug);
            }}
          />
          <mesh geometry={sphere} material={atmo} scale={1.16} />
          {ring && ringGeo && <mesh geometry={ringGeo} material={ring} rotation={[Math.PI / 2 - 0.35, 0, 0.2]} />}
        </group>
        {Array.from({ length: def.moons ?? 0 }, (_, m) => (
          <Moonlet key={m} index={m} />
        ))}
        {(hovered || focused) && (
          <Html center position={[0, 1.9, 0]} style={{ pointerEvents: "none" }} zIndexRange={[20, 10]}>
            <span className="rounded-full bg-[#eef1fb] px-3 py-1 font-display text-sm font-semibold whitespace-nowrap text-[#1b2340] shadow-lg">
              {subject.name} →
            </span>
          </Html>
        )}
      </group>
    </group>
  );
}

const moonletGeo = crumple(new THREE.IcosahedronGeometry(0.18, 1), 0.05, 71);
const moonletMat = new THREE.MeshStandardMaterial({ color: "#d9d4f5", roughness: 0.9, flatShading: true });

function Moonlet({ index }: { index: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (!ref.current) return;
    const a = (stage.frozen ? 0 : performance.now() / 1000) * (0.8 - index * 0.25) + index * 2.4;
    ref.current.position.set(Math.cos(a) * (1.7 + index * 0.5), Math.sin(a * 0.7) * 0.3, Math.sin(a) * (1.7 + index * 0.5));
  });
  return <mesh ref={ref} geometry={moonletGeo} material={moonletMat} />;
}

// ---------- The sun of knowledge: a living surface and a slow corona ----------

const NOISE_GLSL = /* glsl */ `
  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.02; a *= 0.5; } return v; }
`;

function KnowledgeSun() {
  const surface = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec3 vP; varying vec3 vN; varying vec3 vV;
          void main() { vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; varying vec3 vP; varying vec3 vN; varying vec3 vV;
          ${NOISE_GLSL}
          void main() {
            float n = fbm(vP * 1.6 + vec3(uTime * 0.05, -uTime * 0.03, uTime * 0.02));
            float m = fbm(vP * 4.0 - vec3(0.0, uTime * 0.08, 0.0));
            vec3 col = mix(vec3(1.0, 0.45, 0.12), vec3(1.0, 0.86, 0.42), smoothstep(0.35, 0.75, n * 0.7 + m * 0.4));
            float rim = pow(1.0 - max(dot(vN, vV), 0.0), 1.5);
            col += vec3(1.0, 0.7, 0.35) * rim * 0.6;
            gl_FragColor = vec4(col * 1.15, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  const corona = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; varying vec2 vUv;
          ${NOISE_GLSL}
          void main() {
            vec2 p = vUv - 0.5; float r = length(p) * 2.0; float a = atan(p.y, p.x);
            float rays = fbm(vec3(cos(a) * 2.5, sin(a) * 2.5, uTime * 0.12)) ;
            float glow = exp(-max(r - 0.34, 0.0) * 6.0) * (0.55 + rays * 0.9);
            glow += exp(-r * 2.2) * 0.25;
            gl_FragColor = vec4(vec3(1.0, 0.72, 0.36) * glow, glow * smoothstep(1.0, 0.6, r));
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  useEffect(() => () => {
    surface.dispose();
    corona.dispose();
  }, [surface, corona]);
  useFrame(() => {
    const t = stage.frozen ? 0 : performance.now() / 1000;
    surface.uniforms.uTime.value = t;
    corona.uniforms.uTime.value = t;
  });
  return (
    <>
      <pointLight intensity={820} distance={75} decay={2} color="#ffd9a0" />
      <mesh material={surface}>
        <sphereGeometry args={[2.3, 48, 32]} />
      </mesh>
      <Billboard>
        <mesh material={corona}>
          <planeGeometry args={[13, 13]} />
        </mesh>
      </Billboard>
    </>
  );
}

// ---------- Asteroid belt (one instanced mesh) ----------

function AsteroidBelt({ count }: { count: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => crumple(new THREE.DodecahedronGeometry(0.16, 0), 0.08, 72), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#9d93b8", roughness: 0.95, flatShading: true }), []);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const a = hash(i * 1.9) * Math.PI * 2;
      const r = 17 + hash(i * 3.7) * 2.6 + Math.sin(a * 5) * 0.4;
      o.position.set(Math.cos(a) * r, (hash(i * 5.3) - 0.5) * 0.9, Math.sin(a) * r);
      o.rotation.set(hash(i * 2.1) * 6, hash(i * 4.1) * 6, hash(i * 6.1) * 6);
      o.scale.setScalar(0.4 + Math.pow(hash(i * 8.8), 3) * 2.2);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [count]);
  useEffect(() => () => {
    geo.dispose();
    mat.dispose();
  }, [geo, mat]);
  useFrame((_, delta) => {
    if (ref.current && !stage.frozen) ref.current.rotation.y += delta * 0.012;
  });
  return <instancedMesh ref={ref} args={[geo, mat, count]} rotation={[0.05, 0, 0.03]} />;
}

/**
 * Chapter II, "Among the stars": every qualification is a world. Three planets
 * (procedural surfaces, glowing atmospheres, rings, moons) orbit a living
 * sun inside an asteroid belt. Hover or focus a subject row and its planet
 * swells and glows while the camera leans toward it; click a planet to open
 * that qualification's courses.
 */
export function SpaceSet({ asteroids, onSelectSubject }: { asteroids: number; onSelectSubject: (slug: string) => void }) {
  return (
    <group position={SPACE_C} scale={SPACE_K}>
      <KnowledgeSun />
      {/* The globe's own orbit: home is one world among the others. */}
      <OrbitLine radius={HOME_ORBIT} color="#ffd25e" opacity={0.4} delay={0} />
      {PLANETS.map((def, i) => (
        <SubjectPlanet key={i} def={def} index={i} onSelect={onSelectSubject} />
      ))}
      <AsteroidBelt count={asteroids} />
      <Sparkles count={70} scale={[34, 8, 34]} size={3} speed={0.2} opacity={0.7} color="#c9d4ff" />
    </group>
  );
}
