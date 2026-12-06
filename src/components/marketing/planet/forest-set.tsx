"use client";

import { Billboard, Sparkles } from "@react-three/drei";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Flock, FLOCKS } from "./creatures";
import { glowGeometry, glowPointsMaterial, linear, radialTexture } from "./glow";
import { crumple, hash, overDomControl, paperMaterial } from "./paper";
import { FOREST_C } from "./sky-dome";
import { stage } from "./state";
import { band, ramp, smoothstep } from "./story";

/**
 * Chapter III "The whispering forest" and Chapter IV "First light". A second
 * giant book lies open; its pages grow a forest as the camera arrives, and the
 * camera walks down the gutter between them (How it works, Courses). Then the
 * sun rises and the camera lifts above the canopy (Boards, Pricing, FAQ), and
 * the whole forest turns out to live inside the book.
 */
export type ForestBudget = { trees: number; grass: number; fireflies: number; leaves: number; butterflies: number; seeds: number };

const PAGE_W = 15;
const PAGE_D = 22;

/** Shared, per-frame uniforms for wind-blown vegetation. uPush is the cursor on the ground (forest space). */
const wind = {
  uTime: { value: 0 },
  uPush: { value: new THREE.Vector3(999, 0, 999) },
  uGrow: { value: 0 },
};

/** Arrival progress: the forest grows out of the pages as the camera flies in. */
const growAt = (s: number) => ramp(s, 3.35, 3.95);

export function ForestSet({ budget, interactive }: { budget: ForestBudget; interactive: boolean }) {
  const camera = useThree((s) => s.camera);
  const tmp = useMemo(() => ({ plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -FOREST_C.y), hit: new THREE.Vector3() }), []);
  const trees = useMemo(() => layoutTrees(budget.trees), [budget.trees]);

  useFrame((state) => {
    wind.uTime.value = stage.frozen ? 0 : performance.now() / 1000;
    wind.uGrow.value = stage.frozen ? (stage.story > 3.5 ? 1 : 0) : growAt(stage.story);
    if (interactive) {
      state.raycaster.setFromCamera(state.pointer, camera);
      if (state.raycaster.ray.intersectPlane(tmp.plane, tmp.hit)) wind.uPush.value.copy(tmp.hit).sub(FOREST_C);
    }
  });

  return (
    <group position={FOREST_C}>
      <ForestBook />
      <PathStones />
      <Grass count={budget.grass} />
      {trees.map((t, i) => (
        <PaperTree key={i} spot={t} index={i} />
      ))}
      <Flowers />
      <Deer />
      <Butterflies count={budget.butterflies} interactive={interactive} />
      <Fireflies count={budget.fireflies} interactive={interactive} />
      <FallingLeaves count={budget.leaves} trees={trees} />
      <Wisps interactive={interactive} />
      <LightShafts />
      <SkyLights />
      <DawnSeeds count={budget.seeds} />
      <group position={[0, 7.5, 0]} scale={3.2}>
        <DawnOnly>
          <Flock def={FLOCKS[0]} index={0} />
        </DawnOnly>
      </group>
      <Sparkles count={60} scale={[26, 6, 20]} position={[0, 2.5, 0]} size={3} speed={0.3} opacity={0.8} color="#ffe9a8" />
    </group>
  );
}

function DawnOnly({ children }: { children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    if (ref.current) ref.current.visible = band(stage.story, 5.5, 7.3, 0.2) > 0.01 || stage.warm;
  });
  return <group ref={ref}>{children}</group>;
}

// ---------- The open book: two pages, covers and a spine trough ----------

function pageTexture(side: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f8efdc";
  g.fillRect(0, 0, 512, 512);
  // A watercolour meadow painted over the middle of the page...
  const wash = g.createRadialGradient(side > 0 ? 200 : 312, 256, 30, side > 0 ? 200 : 312, 256, 300);
  wash.addColorStop(0, "rgba(96,180,120,0.95)");
  wash.addColorStop(0.7, "rgba(120,196,140,0.75)");
  wash.addColorStop(1, "rgba(120,196,140,0)");
  g.fillStyle = wash;
  g.fillRect(0, 0, 512, 512);
  // ...with lines of printed story still showing at the outer margin.
  g.fillStyle = "rgba(27,35,64,0.18)";
  const x0 = side > 0 ? 410 : 26;
  for (let y = 40; y < 480; y += 16) g.fillRect(x0, y, 60 + ((y * 13) % 18), 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function ForestBook() {
  const mats = useMemo(() => [-1, 1].map((s) => new THREE.MeshStandardMaterial({ map: pageTexture(s), roughness: 0.95 })), []);
  useEffect(() => () => mats.forEach((m) => {
    m.map?.dispose();
    m.dispose();
  }), [mats]);
  return (
    <>
      {[-1, 1].map((side, i) => (
        <group key={side} rotation={[0, 0, side * 0.025]}>
          <mesh material={mats[i]} rotation={[-Math.PI / 2, 0, 0]} position={[side * (PAGE_W / 2 + 0.15), 0, 0]}>
            <planeGeometry args={[PAGE_W, PAGE_D]} />
          </mesh>
          <mesh material={paperMaterial("#efe3c8")} position={[side * (PAGE_W / 2 + 0.15), -0.35, 0]}>
            <boxGeometry args={[PAGE_W, 0.68, PAGE_D]} />
          </mesh>
          <mesh material={paperMaterial("#2f6b4f")} position={[side * (PAGE_W / 2 + 0.25), -0.78, 0]}>
            <boxGeometry args={[PAGE_W + 0.5, 0.18, PAGE_D + 0.8]} />
          </mesh>
        </group>
      ))}
      <mesh material={paperMaterial("#24563f")} rotation={[Math.PI / 2, 0, 0]} position={[0, -0.75, 0]}>
        <cylinderGeometry args={[0.5, 0.5, PAGE_D + 0.8, 10, 1, false, 0, Math.PI]} />
      </mesh>
    </>
  );
}

function PathStones() {
  const stones = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        x: Math.sin(i * 0.9) * 0.45,
        z: 10.5 - i * 1.15,
        r: 0.32 + hash(i * 2.2) * 0.14,
        rot: hash(i * 4.4) * 3,
      })),
    [],
  );
  const geo = useMemo(() => crumple(new THREE.CylinderGeometry(1, 1, 0.08, 7), 0.04, 80), []);
  return (
    <>
      {stones.map((s, i) => (
        <mesh key={i} geometry={geo} material={paperMaterial(i % 2 ? "#e9dcc3" : "#dccdb0")} position={[s.x, 0.03, s.z]} scale={[s.r, 1, s.r * 0.8]} rotation={[0, s.rot, 0]} />
      ))}
    </>
  );
}

// ---------- Grass: thousands of blades swaying in the wind and parting for the cursor ----------

function bladeGeometry(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(0.07, 0.5, 1, 4).translate(0, 0.25, 0);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) * (1 - pos.getY(i) / 0.5) * 1.0);
  g.computeVertexNormals();
  return g;
}

function windMaterial(base: THREE.MeshStandardMaterial, kind: "grass" | "leaves"): THREE.MeshStandardMaterial {
  base.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind.uTime;
    shader.uniforms.uPush = wind.uPush;
    shader.uniforms.uGrow = wind.uGrow;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime; uniform vec3 uPush; uniform float uGrow; varying float vH;")
      .replace(
        "#include <project_vertex>",
        kind === "grass"
          ? /* glsl */ `
            vH = clamp(position.y / 0.5, 0.0, 1.0);
            vec3 grown = transformed; grown.y *= uGrow;
            vec4 wp = instanceMatrix * vec4(grown, 1.0);
            vec3 ip = instanceMatrix[3].xyz;
            float k = vH * vH;
            vec2 gust = vec2(sin(uTime * 1.7 + ip.x * 0.35 + ip.z * 0.22), cos(uTime * 1.3 + ip.z * 0.3 + ip.x * 0.1)) * 0.13;
            vec2 away = ip.xz - uPush.xz; float d = length(away);
            vec2 push = d < 1.9 ? normalize(away + 1e-4) * (1.9 - d) * 0.3 : vec2(0.0);
            wp.xz += (gust + push) * k;
            wp.y -= length(push) * k * 0.25;
            vec4 mvPosition = modelViewMatrix * wp;
            gl_Position = projectionMatrix * mvPosition;`
          : /* glsl */ `
            vH = 1.0;
            vec4 wp = instanceMatrix * vec4(transformed, 1.0);
            vec3 ip = instanceMatrix[3].xyz;
            wp.xyz += vec3(sin(uTime * 1.3 + ip.x * 0.7 + ip.z * 0.5), sin(uTime * 2.1 + ip.y) * 0.4, cos(uTime * 1.1 + ip.z * 0.6)) * 0.05 * ip.y;
            vec4 mvPosition = modelViewMatrix * wp;
            gl_Position = projectionMatrix * mvPosition;`,
      );
    if (kind === "grass") {
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vH;")
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= mix(0.42, 1.12, vH);");
    } else {
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vH;");
    }
  };
  return base;
}

const GRASS_COLORS = ["#5cbf7f", "#4aaf6e", "#7fd394", "#3f9e63", "#9ad9a0"].map((h) => new THREE.Color(h));

function Grass({ count }: { count: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(bladeGeometry, []);
  const mat = useMemo(() => windMaterial(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), "grass"), []);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1;
      // Denser near the path, thinning toward the outer edges of the pages.
      const x = side * (0.9 + Math.pow(hash(i * 1.31), 1.5) * (PAGE_W - 1.2));
      const z = (hash(i * 2.71) - 0.5) * (PAGE_D - 0.8);
      o.position.set(x, 0, z);
      o.rotation.set(0, hash(i * 3.9) * Math.PI, (hash(i * 5.3) - 0.5) * 0.3);
      const s = 0.6 + hash(i * 7.7) * 0.9;
      o.scale.set(s, s * (0.8 + hash(i * 9.1) * 0.7), s);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, GRASS_COLORS[i % GRASS_COLORS.length]);
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [count]);
  useEffect(() => () => {
    geo.dispose();
    mat.dispose();
  }, [geo, mat]);
  return <instancedMesh ref={ref} args={[geo, mat, count]} frustumCulled={false} />;
}

// ---------- Trees: branching trunks with leaf clusters, popping up from the pages ----------

type TreeSpot = { x: number; z: number; h: number; seed: number; autumn: boolean };

function layoutTrees(count: number): TreeSpot[] {
  const spots: TreeSpot[] = [];
  for (let i = 0; spots.length < count && i < count * 20; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (3 + hash(i * 3.1) * 10.5);
    const z = -10 + hash(i * 5.9) * 20;
    if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 3.1)) continue;
    spots.push({ x, z, h: 3.6 + hash(i * 7.3) * 3, seed: i + 1, autumn: hash(i * 8.9) > 0.72 });
  }
  return spots;
}

function buildTree(spot: TreeSpot) {
  const parts: THREE.BufferGeometry[] = [];
  const leaves: { p: THREE.Vector3; s: number }[] = [];
  let r = spot.seed * 17.3;
  const rand = () => hash((r += 1.618));
  const up = new THREE.Vector3(0, 1, 0);
  const branch = (start: THREE.Vector3, dir: THREE.Vector3, len: number, radius: number, depth: number) => {
    const geo = new THREE.CylinderGeometry(radius * 0.68, radius, len, 6, 1).translate(0, len / 2, 0);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir));
    geo.translate(start.x, start.y, start.z);
    parts.push(geo);
    const end = start.clone().addScaledVector(dir, len);
    if (depth === 0 || len < 0.3) {
      leaves.push({ p: end, s: 0.55 + rand() * 0.45 });
      return;
    }
    if (depth === 1) leaves.push({ p: end.clone(), s: 0.45 + rand() * 0.3 });
    const kids = 2 + (rand() > 0.55 ? 1 : 0);
    for (let k = 0; k < kids; k++) {
      const axis = new THREE.Vector3(rand() - 0.5, 0, rand() - 0.5).normalize();
      const nd = dir.clone().applyAxisAngle(axis, 0.45 + rand() * 0.45);
      nd.y += 0.25;
      nd.normalize();
      branch(end, nd, len * (0.66 + rand() * 0.12), radius * 0.6, depth - 1);
    }
  };
  branch(new THREE.Vector3(), new THREE.Vector3((rand() - 0.5) * 0.15, 1, (rand() - 0.5) * 0.15).normalize(), spot.h * 0.42, 0.11 * spot.h * 0.4, 3);
  const wood = crumple(mergeGeometries(parts), 0.004, spot.seed);
  parts.forEach((p) => p.dispose());
  return { wood, leaves };
}

const leafGeo = crumple(new THREE.IcosahedronGeometry(1, 1), 0.06, 81);
const LEAF_GREENS = ["#3fae72", "#58c487", "#2f9563", "#7fd39a"].map((h) => new THREE.Color(h));
const LEAF_AUTUMN = ["#ffb35c", "#ff9a5c", "#ffd25e", "#ff8a7e"].map((h) => new THREE.Color(h));
const leafMat = windMaterial(new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }), "leaves");

function PaperTree({ spot, index }: { spot: TreeSpot; index: number }) {
  const group = useRef<THREE.Group>(null);
  const leavesRef = useRef<THREE.InstancedMesh>(null);
  const { wood, leaves } = useMemo(() => buildTree(spot), [spot]);
  useEffect(() => {
    const m = leavesRef.current;
    if (!m) return;
    const o = new THREE.Object3D();
    const palette = spot.autumn ? LEAF_AUTUMN : LEAF_GREENS;
    leaves.forEach((l, i) => {
      o.position.copy(l.p);
      o.rotation.set(hash(i + spot.seed) * 3, hash(i * 2 + spot.seed) * 3, 0);
      o.scale.set(l.s, l.s * 0.82, l.s);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, palette[i % palette.length]);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [leaves, spot]);
  useEffect(() => () => wood.dispose(), [wood]);

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    // Pop-up: each tree hinges up off the page, a beat after its neighbour.
    const p = stage.frozen ? (stage.story > 3.5 ? 1 : 0) : ramp(stage.story, 3.4 + (index % 8) * 0.035, 3.75 + (index % 8) * 0.035);
    g.rotation.x = -(1 - p) * (Math.PI / 2) * (spot.z > 0 ? -1 : 1);
    g.scale.setScalar(0.2 + 0.8 * p);
    g.visible = p > 0.001;
    if (!stage.frozen) g.rotation.z = Math.sin(performance.now() / 1000 * 0.9 + index) * 0.012;
  });

  return (
    <group position={[spot.x, 0, spot.z]}>
      <group ref={group}>
        <mesh geometry={wood} material={paperMaterial("#9a6b45")} />
        <instancedMesh ref={leavesRef} args={[leafGeo, leafMat, leaves.length]} />
      </group>
    </group>
  );
}

// ---------- Flowers that open as the camera walks past ----------

const FLOWER_COLORS = ["#ff9fb1", "#ffd25e", "#ffffff", "#c9a7ff", "#ff8a7e", "#9fd0ff"].map((h) => new THREE.Color(h));
const PETALS = 6;
const FLOWER_COUNT = 30;

function Flowers() {
  const camera = useThree((s) => s.camera);
  const petals = useRef<THREE.InstancedMesh>(null);
  const flowers = useMemo(
    () =>
      Array.from({ length: FLOWER_COUNT }, (_, i) => {
        const side = i % 2 ? 1 : -1;
        return { x: side * (1.3 + hash(i * 2.3) * 2.6), z: -10 + (i / FLOWER_COUNT) * 20 + hash(i * 1.7), h: 0.35 + hash(i * 3.1) * 0.35, color: FLOWER_COLORS[i % FLOWER_COLORS.length] };
      }),
    [],
  );
  const petalGeo = useMemo(() => new THREE.CircleGeometry(0.11, 8).scale(0.55, 1, 1).translate(0, 0.1, 0), []);
  const petalMat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }), []);
  const stemRef = useRef<THREE.InstancedMesh>(null);
  const centreRef = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    const st = stemRef.current;
    const ce = centreRef.current;
    const pe = petals.current;
    if (!st || !ce || !pe) return;
    flowers.forEach((f, i) => {
      o.position.set(f.x, f.h / 2, f.z);
      o.rotation.set(0, 0, 0);
      o.scale.set(1, f.h, 1);
      o.updateMatrix();
      st.setMatrixAt(i, o.matrix);
      o.position.set(f.x, f.h, f.z);
      o.scale.setScalar(1);
      o.updateMatrix();
      ce.setMatrixAt(i, o.matrix);
      for (let k = 0; k < PETALS; k++) pe.setColorAt(i * PETALS + k, f.color);
    });
    st.instanceMatrix.needsUpdate = true;
    ce.instanceMatrix.needsUpdate = true;
    if (pe.instanceColor) pe.instanceColor.needsUpdate = true;
  }, [flowers, o]);
  useEffect(() => () => {
    petalGeo.dispose();
    petalMat.dispose();
  }, [petalGeo, petalMat]);

  useFrame(() => {
    const pe = petals.current;
    if (!pe) return;
    const camZ = camera.position.z - FOREST_C.z;
    const t = performance.now() / 1000;
    const dawn = ramp(stage.story, 5.3, 6);
    const grow = wind.uGrow.value;
    flowers.forEach((f, i) => {
      // Open as the camera comes within a few steps; all open at dawn.
      const open = Math.max(smoothstep((f.z + 6.5 - camZ) / 3), dawn);
      const breathe = stage.frozen ? 0 : Math.sin(t * 1.5 + i) * 0.05;
      const tilt = 0.2 + open * 1.15 + breathe;
      for (let k = 0; k < PETALS; k++) {
        o.position.set(f.x, f.h * grow, f.z);
        o.rotation.set(0, (k / PETALS) * Math.PI * 2 + i, 0, "YXZ");
        o.rotateX(tilt);
        o.scale.setScalar(grow);
        o.updateMatrix();
        pe.setMatrixAt(i * PETALS + k, o.matrix);
      }
    });
    pe.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh ref={stemRef} args={[undefined, paperMaterial("#3f9e63"), FLOWER_COUNT]}>
        <cylinderGeometry args={[0.012, 0.016, 1, 4]} />
      </instancedMesh>
      <instancedMesh ref={centreRef} args={[undefined, paperMaterial("#ffc83d"), FLOWER_COUNT]}>
        <icosahedronGeometry args={[0.045, 0]} />
      </instancedMesh>
      <instancedMesh ref={petals} args={[petalGeo, petalMat, FLOWER_COUNT * PETALS]} frustumCulled={false} />
    </>
  );
}

// ---------- Deer: walk a loop, stop to graze, walk on ----------

const deerParts = {
  body: crumple(new THREE.IcosahedronGeometry(1, 1).scale(0.3, 0.28, 0.6), 0.03, 82),
  neck: new THREE.CylinderGeometry(0.075, 0.1, 0.5, 6).translate(0, 0.25, 0),
  head: crumple(new THREE.IcosahedronGeometry(1, 0).scale(0.12, 0.12, 0.24), 0.03, 83),
  ear: new THREE.ConeGeometry(0.05, 0.16, 4),
  leg: new THREE.CylinderGeometry(0.035, 0.028, 0.85, 5).translate(0, -0.425, 0),
  antler: new THREE.CylinderGeometry(0.012, 0.018, 0.3, 4).translate(0, 0.15, 0),
  tail: new THREE.ConeGeometry(0.05, 0.14, 4),
};

function Deer() {
  return (
    <>
      <OneDeer cx={-7.5} cz={1} rx={2.6} rz={5.5} speed={0.07} phase={0} antlers />
      <OneDeer cx={7} cz={-3} rx={2.2} rz={4.5} speed={0.06} phase={2.6} />
    </>
  );
}

function OneDeer({ cx, cz, rx, rz, speed, phase, antlers = false }: { cx: number; cz: number; rx: number; rz: number; speed: number; phase: number; antlers?: boolean }) {
  const root = useRef<THREE.Group>(null);
  const neck = useRef<THREE.Group>(null);
  const legs = useRef<(THREE.Group | null)[]>([]);
  const walk = useRef({ a: phase, graze: 0, nextStop: 6 + phase * 2, stopUntil: 0 });

  useFrame((_, delta) => {
    const g = root.current;
    const n = neck.current;
    if (!g || !n) return;
    const dt = Math.min(delta, 0.05);
    const t = performance.now() / 1000;
    const w = walk.current;
    const moving = !stage.frozen && t > w.stopUntil;
    if (!stage.frozen && t > w.nextStop) {
      w.stopUntil = t + 4 + hash(t) * 2;
      w.nextStop = w.stopUntil + 8 + hash(t * 3) * 6;
    }
    if (moving) w.a += dt * speed * Math.PI * 2 * 0.25;
    w.graze += ((moving ? 0 : 1) - w.graze) * (1 - Math.exp(-dt * 2.5));
    const x = cx + Math.cos(w.a) * rx;
    const z = cz + Math.sin(w.a) * rz;
    g.position.set(x, 0.86, z);
    g.rotation.y = Math.atan2(-Math.sin(w.a) * rx, Math.cos(w.a) * rz);
    g.scale.setScalar(wind.uGrow.value);
    n.rotation.x = -0.55 + w.graze * 1.75 + (moving ? Math.sin(t * 5) * 0.05 : Math.sin(t * 2) * 0.04);
    const stride = moving ? Math.sin(t * 5.5) * 0.45 : 0;
    legs.current.forEach((l, i) => {
      if (l) l.rotation.x = (i === 0 || i === 3 ? 1 : -1) * stride;
    });
  });

  const fur = paperMaterial("#c98b5a");
  const dark = paperMaterial("#5a3a26");
  const white = paperMaterial("#fff6ea");
  return (
    <group ref={root}>
      <mesh geometry={deerParts.body} material={fur} />
      <mesh geometry={deerParts.tail} material={white} position={[0, 0.12, -0.6]} rotation={[-2.4, 0, 0]} />
      {[
        [-0.14, 0.4],
        [0.14, 0.4],
        [-0.14, -0.4],
        [0.14, -0.4],
      ].map(([lx, lz], i) => (
        <group key={i} ref={(l) => { legs.current[i] = l; }} position={[lx, 0, lz]}>
          <mesh geometry={deerParts.leg} material={fur} />
        </group>
      ))}
      <group ref={neck} position={[0, 0.12, 0.48]}>
        <mesh geometry={deerParts.neck} material={fur} />
        <group position={[0, 0.5, 0.08]}>
          <mesh geometry={deerParts.head} material={fur} position={[0, 0, 0.1]} />
          <mesh material={dark} position={[0, -0.02, 0.33]}>
            <sphereGeometry args={[0.035, 6, 5]} />
          </mesh>
          <mesh geometry={deerParts.ear} material={fur} position={[-0.1, 0.1, 0]} rotation={[0, 0, 0.9]} />
          <mesh geometry={deerParts.ear} material={fur} position={[0.1, 0.1, 0]} rotation={[0, 0, -0.9]} />
          {antlers &&
            [-1, 1].map((s) => (
              <group key={s} position={[s * 0.06, 0.1, 0]} rotation={[0, 0, -s * 0.35]}>
                <mesh geometry={deerParts.antler} material={dark} />
                <mesh geometry={deerParts.antler} material={dark} position={[0, 0.18, 0]} rotation={[0, 0, -s * 0.6]} scale={0.6} />
                <mesh geometry={deerParts.antler} material={dark} position={[0, 0.25, 0]} rotation={[0.5, 0, s * 0.3]} scale={0.55} />
              </group>
            ))}
        </group>
      </group>
    </group>
  );
}

// ---------- Butterflies: organic wandering flight, startled by the cursor ----------

function wingTexture(a: string, b: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, a);
  grad.addColorStop(1, b);
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(0, 64);
  g.bezierCurveTo(30, -10, 128, 0, 120, 52);
  g.bezierCurveTo(124, 70, 90, 72, 70, 66);
  g.bezierCurveTo(110, 90, 100, 128, 60, 120);
  g.bezierCurveTo(30, 116, 10, 90, 0, 64);
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.85)";
  [
    [86, 36, 9],
    [62, 96, 6],
    [104, 46, 5],
  ].forEach(([x, y, r]) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  });
  g.strokeStyle = "rgba(27,35,64,0.55)";
  g.lineWidth = 3;
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const WING_PAIRS: [string, string][] = [
  ["#ff9a5c", "#ffd25e"],
  ["#6fa8ff", "#c9a7ff"],
  ["#ff8ab3", "#ffd2e4"],
  ["#3dd6a3", "#b5f5dd"],
];

function Butterflies({ count, interactive }: { count: number; interactive: boolean }) {
  const camera = useThree((s) => s.camera);
  const groups = useRef<(THREE.Group | null)[]>([]);
  const wings = useRef<(THREE.Mesh | null)[]>([]);
  const mats = useMemo(
    () => WING_PAIRS.map(([a, b]) => new THREE.MeshStandardMaterial({ map: wingTexture(a, b), transparent: true, alphaTest: 0.1, side: THREE.DoubleSide, roughness: 0.7 })),
    [],
  );
  const wingGeo = useMemo(() => new THREE.PlaneGeometry(0.34, 0.34).translate(0.17, 0, 0).rotateX(-Math.PI / 2), []);
  const flies = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        home: new THREE.Vector3((hash(i * 2.1) - 0.5) * 8, 1 + hash(i * 3.3) * 1.2, -9 + hash(i * 4.7) * 18),
        off: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        prev: new THREE.Vector3(),
        seed: hash(i * 5.5) * 100,
      })),
    [count],
  );
  const tmp = useMemo(() => ({ ray: new THREE.Ray(), p: new THREE.Vector3(), c: new THREE.Vector3(), d: new THREE.Vector3(), w: new THREE.Vector3() }), []);
  useEffect(() => () => {
    mats.forEach((m) => {
      m.map?.dispose();
      m.dispose();
    });
    wingGeo.dispose();
  }, [mats, wingGeo]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = stage.frozen ? 0 : performance.now() / 1000;
    if (interactive) {
      state.raycaster.setFromCamera(state.pointer, camera);
      // The ray in forest space.
      tmp.ray.copy(state.raycaster.ray);
      tmp.ray.origin.sub(FOREST_C);
    }
    flies.forEach((f, i) => {
      const g = groups.current[i];
      if (!g) return;
      const s = f.seed;
      // Several slow sines in 3D: looping, never-repeating, organic paths.
      tmp.p.set(
        Math.sin(t * 0.37 + s) * 2.4 + Math.sin(t * 0.93 + s * 2) * 0.7,
        Math.sin(t * 0.53 + s * 3) * 0.6 + Math.abs(Math.sin(t * 2.2 + s)) * 0.18,
        Math.cos(t * 0.29 + s * 4) * 2.1 + Math.sin(t * 0.71 + s) * 0.6,
      ).add(f.home);
      // Startled: fly away from the cursor's ray, then drift back (a spring).
      if (interactive) {
        tmp.w.copy(tmp.p).add(f.off);
        tmp.ray.closestPointToPoint(tmp.w, tmp.c);
        tmp.d.subVectors(tmp.w, tmp.c);
        const d = tmp.d.length();
        if (d < 1.4 && d > 1e-4) f.vel.addScaledVector(tmp.d.normalize(), (1.4 - d) * 30 * dt);
      }
      f.vel.addScaledVector(f.off, -6 * dt).multiplyScalar(Math.exp(-2.5 * dt));
      f.off.addScaledVector(f.vel, dt);
      tmp.p.add(f.off);
      g.position.copy(tmp.p);
      tmp.d.subVectors(tmp.p, f.prev);
      if (tmp.d.lengthSq() > 1e-7) g.rotation.set(-tmp.d.y * 3, Math.atan2(tmp.d.x, tmp.d.z), 0, "YXZ");
      f.prev.copy(tmp.p);
      g.scale.setScalar(wind.uGrow.value);
      const flap = stage.frozen ? 0.6 : 0.25 + Math.abs(Math.sin(t * 13 + s)) * 1.05;
      const l = wings.current[i * 2];
      const r = wings.current[i * 2 + 1];
      if (l) l.rotation.z = flap;
      if (r) r.rotation.z = -flap;
    });
  });

  return (
    <>
      {flies.map((_, i) => (
        <group key={i} ref={(g) => { groups.current[i] = g; }}>
          <mesh material={paperMaterial("#3a2c4a")} rotation={[Math.PI / 2, 0, 0]}>
            <capsuleGeometry args={[0.018, 0.12, 2, 5]} />
          </mesh>
          <mesh ref={(m) => { wings.current[i * 2] = m; }} geometry={wingGeo} material={mats[i % mats.length]} scale={[-1, 1, 1]} />
          <mesh ref={(m) => { wings.current[i * 2 + 1] = m; }} geometry={wingGeo} material={mats[i % mats.length]} />
        </group>
      ))}
    </>
  );
}

// ---------- Fireflies: blinking glows that gather toward the cursor ----------

function Fireflies({ count, interactive }: { count: number; interactive: boolean }) {
  const camera = useThree((s) => s.camera);
  const dpr = useThree((s) => s.viewport.dpr);
  const ref = useRef<THREE.Points>(null);
  const { geo, mat, homes } = useMemo(() => {
    const geo = glowGeometry(count);
    const color = geo.attributes.aColor as THREE.BufferAttribute;
    const size = geo.attributes.aSize as THREE.BufferAttribute;
    const tints = [linear("#e8ff8a"), linear("#ffd56b"), linear("#b5ffcf")];
    const homes = Array.from({ length: count }, (_, i) => {
      const c = tints[i % tints.length];
      color.setXYZ(i, c[0], c[1], c[2]);
      size.setX(i, 0.7 + hash(i * 3.3) * 0.8);
      return new THREE.Vector3((hash(i * 1.3) - 0.5) * 22, 0.3 + hash(i * 2.7) * 3.6, (hash(i * 4.1) - 0.5) * 21);
    });
    return { geo, mat: glowPointsMaterial({ size: 0.22 }), homes };
  }, [count]);
  const tmp = useMemo(() => ({ ray: new THREE.Ray(), p: new THREE.Vector3(), c: new THREE.Vector3() }), []);
  useEffect(() => () => {
    geo.dispose();
    mat.dispose();
  }, [geo, mat]);

  useFrame((state) => {
    const pts = ref.current;
    if (!pts) return;
    const strength = band(stage.story, 3.5, 5.3, 0.4);
    pts.visible = strength > 0.01 || stage.warm;
    if (!pts.visible) return;
    mat.uniforms.uOpacity.value = strength;
    mat.uniforms.uScale.value = 400 * dpr;
    const t = stage.frozen ? 0 : performance.now() / 1000;
    if (interactive) {
      state.raycaster.setFromCamera(state.pointer, camera);
      tmp.ray.copy(state.raycaster.ray);
      tmp.ray.origin.sub(FOREST_C);
    }
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const alpha = geo.attributes.aAlpha as THREE.BufferAttribute;
    homes.forEach((h, i) => {
      tmp.p.set(h.x + Math.sin(t * 0.4 + i) * 0.8, h.y + Math.sin(t * 0.7 + i * 1.7) * 0.35, h.z + Math.cos(t * 0.33 + i * 0.9) * 0.8);
      if (interactive) {
        // Within reach of the cursor's ray, drift toward it (the swarm gathers round).
        tmp.ray.closestPointToPoint(tmp.p, tmp.c);
        const d = tmp.c.distanceTo(tmp.p);
        if (d < 3.2) tmp.p.lerp(tmp.c, (1 - d / 3.2) * 0.55);
      }
      pos.setXYZ(i, tmp.p.x, tmp.p.y, tmp.p.z);
      const blink = Math.max(0, Math.sin(t * (0.9 + hash(i) * 1.4) + i * 2.3));
      alpha.setX(i, stage.frozen ? 0.8 : 0.15 + Math.pow(blink, 3) * 0.85);
    });
    pos.needsUpdate = true;
    alpha.needsUpdate = true;
  });

  return <points ref={ref} geometry={geo} material={mat} frustumCulled={false} />;
}

// ---------- Falling leaves: gravity, air drag, flutter and wind ----------

const leafShape = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, -0.1);
  s.quadraticCurveTo(0.08, -0.02, 0, 0.11);
  s.quadraticCurveTo(-0.08, -0.02, 0, -0.1);
  return new THREE.ShapeGeometry(s, 4);
})();

function FallingLeaves({ count, trees }: { count: number; trees: TreeSpot[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 }), []);
  const leaves = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        p: new THREE.Vector3(),
        v: new THREE.Vector3(),
        r: new THREE.Euler(),
        rest: 0,
        seed: hash(i * 7.3) * 50,
        ready: false,
      })),
    [count],
  );
  const o = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    for (let i = 0; i < count; i++) m.setColorAt(i, LEAF_AUTUMN[i % LEAF_AUTUMN.length]);
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [count]);
  useEffect(() => () => mat.dispose(), [mat]);

  const spawn = (l: (typeof leaves)[number], i: number, t: number, anywhere: boolean) => {
    const tree = trees[Math.floor(hash(i * 3.1 + t) * trees.length)] ?? { x: 0, z: 0, h: 4 };
    l.p.set(tree.x + (hash(i + t) - 0.5) * 2.4, tree.h * (0.75 + hash(i * 2 + t) * 0.25), tree.z + (hash(i * 3 + t) - 0.5) * 2.4);
    if (anywhere) l.p.y *= hash(i * 5.1);
    l.v.set(0, 0, 0);
    l.rest = 0;
    l.ready = true;
  };

  useFrame((_, delta) => {
    const m = ref.current;
    if (!m) return;
    const dt = Math.min(delta, 0.05);
    const t = performance.now() / 1000;
    const on = wind.uGrow.value > 0.9;
    leaves.forEach((l, i) => {
      if (!l.ready) spawn(l, i, t, true);
      if (on && !stage.frozen) {
        if (l.rest > 0) {
          l.rest -= dt;
          if (l.rest <= 0) spawn(l, i, t, false);
        } else {
          // Gravity, a breeze with gusts, and a side-to-side flutter that drag keeps gentle.
          const gust = 0.35 + Math.sin(t * 0.6) * 0.25;
          l.v.x += (gust + Math.sin(t * 3.1 + l.seed) * 1.7) * dt;
          l.v.z += Math.cos(t * 2.3 + l.seed) * 0.9 * dt;
          l.v.y -= 1.3 * dt;
          l.v.multiplyScalar(Math.exp(-2.4 * dt));
          l.p.addScaledVector(l.v, dt);
          l.r.x += (2.2 + Math.sin(t + l.seed)) * dt;
          l.r.z += Math.cos(t * 1.7 + l.seed) * 2 * dt;
          if (l.p.y < 0.03) {
            l.p.y = 0.03;
            l.r.set(-Math.PI / 2, l.r.y, l.seed);
            l.rest = 4 + hash(i + t) * 3;
          }
        }
      }
      o.position.copy(l.p);
      o.rotation.copy(l.r);
      o.scale.setScalar((on ? 1.6 : 0.0001) * Math.min(1, l.rest > 0 ? l.rest : 1));
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={ref} args={[leafShape, mat, count]} frustumCulled={false} />;
}

// ---------- Wisps: little glowing forest spirits with trails; click one and it dances away ----------

const TRAIL = 22;

function Wisps({ interactive }: { interactive: boolean }) {
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <Wisp key={i} index={i} interactive={interactive} />
      ))}
    </>
  );
}

function Wisp({ index, interactive }: { index: number; interactive: boolean }) {
  const dpr = useThree((s) => s.viewport.dpr);
  const core = useRef<THREE.Group>(null);
  const halo = useMemo(() => radialTexture("rgba(190,255,240,0.9)", "rgba(120,220,255,0)"), []);
  const state = useRef({ dashAt: -10, dashFrom: new THREE.Vector3(), seed: index * 13.7 + 3, spin: 0 });
  const { geo, mat } = useMemo(() => {
    const geo = glowGeometry(TRAIL);
    const size = geo.attributes.aSize as THREE.BufferAttribute;
    const color = geo.attributes.aColor as THREE.BufferAttribute;
    const c = linear(index % 2 ? "#b8fff0" : "#d7c4ff");
    for (let k = 0; k < TRAIL; k++) {
      size.setX(k, 1 - k / TRAIL);
      color.setXYZ(k, c[0], c[1], c[2]);
    }
    return { geo, mat: glowPointsMaterial({ size: 0.5 }) };
  }, [index]);
  const history = useMemo(() => Array.from({ length: TRAIL }, () => new THREE.Vector3()), []);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => () => {
    halo.dispose();
    geo.dispose();
    mat.dispose();
  }, [halo, geo, mat]);

  useFrame(() => {
    const c = core.current;
    if (!c) return;
    const strength = band(stage.story, 3.5, 5.3, 0.4);
    mat.uniforms.uOpacity.value = strength;
    mat.uniforms.uScale.value = 400 * dpr;
    const t = stage.frozen ? 0 : performance.now() / 1000;
    const st = state.current;
    const s = st.seed;
    tmp.set(Math.sin(t * 0.31 + s) * 6 + Math.sin(t * 0.8 + s) * 1.2, 2.4 + Math.sin(t * 0.6 + s * 2) * 1.1, Math.cos(t * 0.23 + s) * 8);
    // After a click: a quick spiralling dash out and back.
    const since = t - st.dashAt;
    if (since < 1.6) {
      const k = Math.sin((since / 1.6) * Math.PI);
      tmp.x += Math.cos(since * 9) * 1.8 * k;
      tmp.y += Math.sin(since * 9) * 1.8 * k + k * 1.5;
    }
    c.position.copy(tmp);
    c.scale.setScalar(strength * (1 + (since < 1.6 ? Math.sin((since / 1.6) * Math.PI) * 0.8 : 0)));
    for (let k = TRAIL - 1; k > 0; k--) history[k].copy(history[k - 1]);
    history[0].copy(tmp);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    history.forEach((h, k) => pos.setXYZ(k, h.x, h.y, h.z));
    pos.needsUpdate = true;
  });

  const poke = (e: ThreeEvent<MouseEvent>) => {
    if (overDomControl(e)) return;
    e.stopPropagation();
    state.current.dashAt = performance.now() / 1000;
  };

  return (
    <>
      <group ref={core}>
        <mesh onClick={interactive ? poke : undefined}>
          <sphereGeometry args={[0.09, 12, 10]} />
          <meshBasicMaterial color={index % 2 ? "#e8fffa" : "#f1e8ff"} toneMapped={false} />
        </mesh>
        <Billboard>
          <mesh>
            <planeGeometry args={[1.3, 1.3]} />
            <meshBasicMaterial map={halo} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
          </mesh>
        </Billboard>
      </group>
      <points geometry={geo} material={mat} frustumCulled={false} />
    </>
  );
}

// ---------- Light shafts through the trees: moonlight at dusk, gold at dawn ----------

function LightShafts() {
  const camera = useThree((s) => s.camera);
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color() }, uAlpha: { value: 0 }, uTime: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uAlpha; uniform float uTime; varying vec2 vUv;
          void main() {
            float edge = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x);
            float fall = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
            float flicker = 0.8 + 0.2 * sin(uTime * 0.7 + vUv.x * 6.0);
            gl_FragColor = vec4(uColor, edge * fall * flicker * uAlpha);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  const shafts = useMemo(() => [-6, -2.5, 3, 6.5, 9].map((x, i) => ({ x, z: -7 + i * 3.6, tilt: 0.28 + hash(i) * 0.1 })), []);
  const moon = useMemo(() => new THREE.Color("#9fc0ff"), []);
  const gold = useMemo(() => new THREE.Color("#ffcf7a"), []);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame(() => {
    const dusk = band(stage.story, 3.6, 5.2, 0.3);
    const dawn = band(stage.story, 5.7, 7.2, 0.3);
    mat.uniforms.uAlpha.value = dusk * 0.28 + dawn * 0.34;
    mat.uniforms.uColor.value.copy(moon).lerp(gold, dawn / Math.max(dusk + dawn, 1e-3));
    mat.uniforms.uTime.value = stage.frozen ? 0 : performance.now() / 1000;
    refs.current.forEach((m, i) => {
      if (!m) return;
      m.visible = dusk + dawn > 0.01 || stage.warm;
      const s = shafts[i];
      m.rotation.set(0, Math.atan2(camera.position.x - FOREST_C.x - s.x, camera.position.z - FOREST_C.z - s.z), s.tilt, "YXZ");
    });
  });
  return (
    <>
      {shafts.map((s, i) => (
        <mesh key={i} ref={(m) => { refs.current[i] = m; }} material={mat} position={[s.x, 4.5, s.z]}>
          <planeGeometry args={[1.8, 10]} />
        </mesh>
      ))}
    </>
  );
}

// ---------- Moon at dusk, then the sun rising at dawn ----------

function SkyLights() {
  const moon = useRef<THREE.Group>(null);
  const sun = useRef<THREE.Group>(null);
  const moonHalo = useMemo(() => radialTexture("rgba(220,230,255,0.55)", "rgba(160,180,255,0)"), []);
  const sunHalo = useMemo(() => radialTexture("rgba(255,214,140,0.85)", "rgba(255,190,120,0)"), []);
  useEffect(() => () => {
    moonHalo.dispose();
    sunHalo.dispose();
  }, [moonHalo, sunHalo]);
  useFrame(() => {
    const s = stage.story;
    if (moon.current) {
      const k = band(s, 3.5, 5.3, 0.4);
      moon.current.visible = k > 0.01 || stage.warm;
      moon.current.scale.setScalar(k);
    }
    if (sun.current) {
      const rise = ramp(s, 5.2, 6.4);
      sun.current.visible = (rise > 0.01 && s < 7.6) || stage.warm;
      sun.current.position.y = -6 + rise * 13;
    }
  });
  return (
    <>
      <group ref={moon} position={[-9, 15, -40]}>
        <Billboard>
          <mesh>
            <circleGeometry args={[2.6, 40]} />
            <meshBasicMaterial color="#f4f1ff" toneMapped={false} fog={false} />
          </mesh>
          {[
            [0.7, 0.5, 0.5],
            [-0.8, -0.4, 0.7],
            [0.2, -1.1, 0.35],
          ].map(([x, y, r], i) => (
            <mesh key={i} position={[x, y, 0.01]}>
              <circleGeometry args={[r, 20]} />
              <meshBasicMaterial color="#dcd6f5" toneMapped={false} fog={false} />
            </mesh>
          ))}
          <mesh position={[0, 0, -0.1]}>
            <planeGeometry args={[16, 16]} />
            <meshBasicMaterial map={moonHalo} transparent depthWrite={false} toneMapped={false} fog={false} />
          </mesh>
        </Billboard>
      </group>
      <group ref={sun} position={[6, -6, -46]}>
        <Billboard>
          <mesh>
            <circleGeometry args={[3.2, 40]} />
            <meshBasicMaterial color="#ffd88a" toneMapped={false} fog={false} />
          </mesh>
          <mesh position={[0, 0, -0.1]}>
            <planeGeometry args={[26, 26]} />
            <meshBasicMaterial map={sunHalo} transparent depthWrite={false} toneMapped={false} fog={false} />
          </mesh>
        </Billboard>
      </group>
    </>
  );
}

// ---------- Dawn: dandelion seeds drifting up on the morning breeze ----------

function DawnSeeds({ count }: { count: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => {
    const parts: THREE.BufferGeometry[] = [new THREE.SphereGeometry(0.02, 5, 4)];
    for (let k = 0; k < 8; k++) {
      parts.push(new THREE.CylinderGeometry(0.003, 0.003, 0.12, 3).translate(0, 0.06, 0).rotateZ(0.55).rotateY((k / 8) * Math.PI * 2));
    }
    return mergeGeometries(parts.map((p) => p.toNonIndexed()));
  }, []);
  const seeds = useMemo(
    () => Array.from({ length: count }, (_, i) => ({ p: new THREE.Vector3((hash(i) - 0.5) * 24, hash(i * 2.2) * 8, (hash(i * 3.3) - 0.5) * 20), v: new THREE.Vector3(), seed: hash(i * 4.4) * 40 })),
    [count],
  );
  const o = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => () => geo.dispose(), [geo]);
  useFrame((_, delta) => {
    const m = ref.current;
    if (!m) return;
    const k = band(stage.story, 5.6, 7.3, 0.3);
    m.visible = k > 0.01 || stage.warm;
    if (!m.visible) return;
    const dt = Math.min(delta, 0.05);
    const t = performance.now() / 1000;
    seeds.forEach((s, i) => {
      if (!stage.frozen) {
        // Buoyant: a slight lift, a steady breeze, little eddies, lots of drag.
        s.v.x += (0.55 + Math.sin(t * 0.5 + s.seed) * 0.4) * dt;
        s.v.y += (0.12 + Math.sin(t * 1.3 + s.seed) * 0.3) * dt;
        s.v.z += Math.cos(t * 0.9 + s.seed) * 0.3 * dt;
        s.v.multiplyScalar(Math.exp(-1.5 * dt));
        s.p.addScaledVector(s.v, dt);
        if (s.p.x > 13 || s.p.y > 10) s.p.set(-13, hash(i + t) * 4, (hash(i * 2 + t) - 0.5) * 20);
      }
      o.position.copy(s.p);
      o.rotation.set(Math.sin(t + s.seed) * 0.4, s.seed, Math.cos(t * 0.8 + s.seed) * 0.4);
      o.scale.setScalar(2.2 * k);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, paperMaterial("#ffffff"), count]} frustumCulled={false} />;
}

/** Used by the scene to show the forest only around its chapters. */
export const FOREST_RANGE = { from: 3.15, to: 7.85 } as const;
