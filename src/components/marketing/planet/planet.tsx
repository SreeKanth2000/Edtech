"use client";

import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { crumple, edgeMaterial, edges, hash, overDomControl, PAPER, paperMaterial, upTo } from "./paper";
import { backOut, coverRise, introProgress, stage } from "./state";
import { ramp } from "./story";

export const PLANET_RADIUS = 1.6;

/** Smooth-ish noise on the sphere from a few rotated sine waves (no dependencies). */
function terrain(d: THREE.Vector3): number {
  return (
    Math.sin(d.x * 3.1 + d.y * 1.7) * 0.5 +
    Math.sin(d.y * 4.3 - d.z * 2.2 + 1.3) * 0.3 +
    Math.sin(d.z * 5.7 + d.x * 2.9 + 2.1) * 0.2
  );
}

/** Planet surface radius in a (unit) direction; matches the heights in buildPlanet. */
function surfaceRadius(d: THREE.Vector3): number {
  const h = terrain(d);
  return h < -0.12 ? PLANET_RADIUS * 0.975 : PLANET_RADIUS * (1 + Math.max(h, 0) * 0.07);
}

const SEA = new THREE.Color("#69b4ff");
const SEA_DEEP = new THREE.Color("#4b98f5");
const GRASS = new THREE.Color("#5fd6a5");
const GRASS_DARK = new THREE.Color("#47c191");
const FIELD = new THREE.Color("#ffd25e");
const SAND = new THREE.Color("#ffe7b3");

/** Low-poly icosphere painted in soft bands: seas, grass, and a few yellow paper fields. */
function buildPlanet() {
  const geo = new THREE.IcosahedronGeometry(PLANET_RADIUS, 3); // already non-indexed
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();

  // Raise land, flatten seas: same direction → same height, so faces stay joined.
  const heights: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    heights.push(terrain(v));
    v.multiplyScalar(surfaceRadius(v));
    pos.setXYZ(i, v.x, v.y, v.z);
  }

  // One colour per face (flat, papery).
  const land: THREE.Vector3[] = [];
  for (let f = 0; f < pos.count; f += 3) {
    const h = (heights[f] + heights[f + 1] + heights[f + 2]) / 3;
    const centre = new THREE.Vector3()
      .fromBufferAttribute(pos, f)
      .add(v.fromBufferAttribute(pos, f + 1))
      .add(new THREE.Vector3().fromBufferAttribute(pos, f + 2))
      .divideScalar(3);
    const n = hash(f * 0.37);
    let c: THREE.Color;
    if (h < -0.12) c = n > 0.5 ? SEA : SEA_DEEP;
    else if (h < -0.02) c = SAND;
    else if (Math.sin(centre.x * 6 + centre.z * 4) > 0.82) c = FIELD;
    else {
      c = n > 0.45 ? GRASS : GRASS_DARK;
      if (h > 0.05) land.push(centre.clone());
    }
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (f + k) * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return { geo, land };
}

// ---------- Trees: pines, round trees and poplars that grow in and sway ----------

const trunkGeo = new THREE.CylinderGeometry(0.015, 0.02, 0.07, 5);
const pineLow = crumple(new THREE.ConeGeometry(0.075, 0.13, 6), 0.02, 3);
const pineTop = crumple(new THREE.ConeGeometry(0.052, 0.11, 6), 0.02, 4);
const roundGeo = crumple(new THREE.IcosahedronGeometry(0.075, 0), 0.04, 5);
const poplarGeo = crumple(new THREE.IcosahedronGeometry(0.055, 0).scale(1, 2.2, 1), 0.03, 6);
const TREE_COLORS = [
  ["#2fa57a", "#3fbf8a"],
  ["#7fe0b8", "#5fd6a5", "#ffb35c", "#ff9fb1"],
  ["#4fcf98", "#3fbf8a"],
];

function Tree({ kind, shade }: { kind: number; shade: number }) {
  const colors = TREE_COLORS[kind];
  const leaf = paperMaterial(colors[shade % colors.length]);
  return (
    <>
      <mesh geometry={trunkGeo} material={paperMaterial(PAPER.wood)} position={[0, 0.03, 0]} />
      {kind === 0 && (
        <>
          <mesh geometry={pineLow} material={leaf} position={[0, 0.11, 0]} />
          <mesh geometry={pineTop} material={leaf} position={[0, 0.19, 0]} />
        </>
      )}
      {kind === 1 && <mesh geometry={roundGeo} material={leaf} position={[0, 0.12, 0]} />}
      {kind === 2 && <mesh geometry={poplarGeo} material={leaf} position={[0, 0.15, 0]} />}
    </>
  );
}

/** Spread-out tree spots on high ground, kept clear of the school. */
function pickTreeSpots(land: THREE.Vector3[], school: THREE.Vector3, count: number) {
  const order = land.map((d, i) => ({ d, k: hash(i * 7.1) })).sort((a, b) => a.k - b.k);
  const picked: THREE.Vector3[] = [];
  for (const { d } of order) {
    if (picked.length >= count) break;
    const n = d.clone().normalize();
    if (n.distanceTo(school) < 0.32) continue;
    if (picked.some((p) => p.distanceTo(n) < 0.2)) continue;
    picked.push(n);
  }
  return picked;
}

// ---------- Critters that walk and hop around the planet ----------

type CritterKind = "bunny" | "fox" | "sheep";
type CritterDef = { kind: CritterKind; axis: [number, number, number]; speed: number; phase: number };
const CRITTERS: CritterDef[] = [
  { kind: "bunny", axis: [0.3, 1, 0.2], speed: 0.2, phase: 0.6 },
  { kind: "fox", axis: [1, 0.25, -0.3], speed: 0.14, phase: 2.1 },
  { kind: "sheep", axis: [0.1, -0.35, 1], speed: 0.07, phase: 1.2 },
  { kind: "bunny", axis: [-0.4, 0.6, 0.7], speed: 0.23, phase: 4.2 },
];

const ico = (r: number, seed: number, detail = 0) => crumple(new THREE.IcosahedronGeometry(r, detail), 0.03, seed);
const critterGeo = {
  bunnyBody: ico(0.06, 31).scale(1, 0.9, 1.25),
  bunnyHead: ico(0.042, 32),
  ear: new THREE.BoxGeometry(0.018, 0.075, 0.01),
  tail: ico(0.022, 33),
  foxBody: ico(0.06, 34).scale(0.85, 0.8, 1.5),
  snout: crumple(new THREE.ConeGeometry(0.045, 0.11, 5).rotateX(Math.PI / 2), 0.02, 35),
  foxEar: new THREE.ConeGeometry(0.018, 0.05, 4),
  foxTail: crumple(new THREE.ConeGeometry(0.035, 0.15, 5), 0.02, 36),
  fluff: ico(0.075, 37, 1),
  sheepHead: ico(0.036, 38),
  leg: new THREE.CylinderGeometry(0.008, 0.008, 0.05, 4),
};
const LEGS: [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

/** A critter model facing +Z with its feet at y = 0. */
function CritterModel({ kind }: { kind: CritterKind }) {
  const g = critterGeo;
  const ink = paperMaterial(PAPER.ink);
  if (kind === "bunny") {
    const fur = paperMaterial(PAPER.white);
    return (
      <>
        <mesh geometry={g.bunnyBody} material={fur} position={[0, 0.06, 0]} />
        <mesh geometry={g.bunnyHead} material={fur} position={[0, 0.11, 0.065]} />
        <mesh geometry={g.ear} material={fur} position={[-0.018, 0.17, 0.055]} rotation={[0, 0, 0.18]} />
        <mesh geometry={g.ear} material={paperMaterial(PAPER.coral)} position={[0.018, 0.17, 0.055]} rotation={[0, 0, -0.18]} />
        <mesh geometry={g.tail} material={fur} position={[0, 0.07, -0.075]} />
      </>
    );
  }
  if (kind === "fox") {
    const fur = paperMaterial("#ff9a5c");
    return (
      <>
        <mesh geometry={g.foxBody} material={fur} position={[0, 0.07, 0]} />
        <mesh geometry={g.snout} material={fur} position={[0, 0.1, 0.11]} />
        <mesh geometry={g.foxEar} material={ink} position={[-0.022, 0.15, 0.08]} />
        <mesh geometry={g.foxEar} material={ink} position={[0.022, 0.15, 0.08]} />
        <mesh geometry={g.foxTail} material={fur} position={[0, 0.09, -0.12]} rotation={[-Math.PI / 2 - 0.6, 0, 0]} />
        {LEGS.map(([x, z]) => (
          <mesh key={`${x}${z}`} geometry={g.leg} material={ink} position={[x * 0.025, 0.025, z * 0.05]} />
        ))}
      </>
    );
  }
  return (
    <>
      <mesh geometry={g.fluff} material={paperMaterial("#ffffff")} position={[0, 0.09, 0]} />
      <mesh geometry={g.sheepHead} material={ink} position={[0, 0.1, 0.08]} />
      {LEGS.map(([x, z]) => (
        <mesh key={`${x}${z}`} geometry={g.leg} material={ink} position={[x * 0.03, 0.025, z * 0.035]} />
      ))}
    </>
  );
}

/** Walks a great circle around the planet; bunnies hop, the others trot. */
function Critter({ def, index }: { def: CritterDef; index: number }) {
  const ref = useRef<THREE.Group>(null);
  const f = useMemo(() => {
    const axis = new THREE.Vector3(...def.axis).normalize();
    const b0 = new THREE.Vector3(0, 1, 0).cross(axis);
    if (b0.lengthSq() < 0.01) b0.set(1, 0, 0);
    b0.normalize();
    const b1 = new THREE.Vector3().crossVectors(axis, b0);
    return { axis, b0, b1, dir: new THREE.Vector3(), fwd: new THREE.Vector3(), side: new THREE.Vector3(), m: new THREE.Matrix4() };
  }, [def]);

  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const t = performance.now() / 1000;
    const moving = stage.frozen ? 0 : 1;
    const a = def.phase + t * def.speed * moving;
    f.dir.copy(f.b0).multiplyScalar(Math.cos(a)).addScaledVector(f.b1, Math.sin(a));
    f.fwd.crossVectors(f.axis, f.dir);
    f.side.crossVectors(f.dir, f.fwd);
    f.m.makeBasis(f.side, f.dir, f.fwd);
    g.quaternion.setFromRotationMatrix(f.m);
    const bunny = def.kind === "bunny";
    const hop = moving * (bunny ? Math.abs(Math.sin(t * 6 + index)) * 0.07 : Math.abs(Math.sin(t * 9 + index)) * 0.012);
    g.position.copy(f.dir).multiplyScalar(surfaceRadius(f.dir) + 0.005 + hop);
    if (bunny) g.rotateX(-Math.cos(t * 6 + index) * 0.25 * moving);
    g.scale.setScalar(1.25 * backOut(introProgress(0.9 + index * 0.1, 0.5)) + 0.0001);
  });

  return (
    <group ref={ref}>
      <CritterModel kind={def.kind} />
    </group>
  );
}

/** The planet. Children sit in its floating but non-spinning group (journey props). */
export function Planet({
  children,
  trees: treeCount = 20,
  critters = 3,
  draggable = false,
}: {
  children?: React.ReactNode;
  trees?: number;
  critters?: number;
  /** Mouse users can grab the planet and fling it round (spring physics). */
  draggable?: boolean;
}) {
  const spin = useRef<THREE.Group>(null);
  const root = useRef<THREE.Group>(null);
  const treeRefs = useRef<(THREE.Group | null)[]>([]);
  const { geo, land } = useMemo(buildPlanet, []);
  const planetMat = useMemo(
    () => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.88 }),
    [],
  );

  // The school on a spot facing the camera; trees spread over the rest of the land.
  const school = useMemo(
    () => land.reduce((best, d) => (d.z + d.y * 0.6 > best.z + best.y * 0.6 ? d : best), land[0]).clone().normalize(),
    [land],
  );
  const trees = useMemo(
    () =>
      pickTreeSpots(land, school, treeCount).map((d, i) => ({
        d,
        kind: Math.floor(hash(i * 3.3) * 3),
        shade: Math.floor(hash(i * 5.9) * 4),
      })),
    [land, school, treeCount],
  );

  // Drag physics: angular velocity with friction back to a slow idle spin;
  // tilt and squash are damped springs, so a fling ends in a little wobble.
  const phys = useRef({ dragging: false, x: 0, y: 0, vel: 0.05, tilt: 0, tiltVel: 0, squash: 1, squashVel: 0, moved: 0 });
  const [hover, setHover] = useState(false);
  const [dragged, setDragged] = useState(false);
  // The custom cursor (cursor.tsx) shows "Spin" over the planet; the floating hint is for when it is off.
  const cursorHint = typeof document !== "undefined" && document.documentElement.classList.contains("has-custom-cursor");
  useEffect(() => {
    const html = document.documentElement;
    if (hover) html.dataset.cursorHint = "Spin";
    else delete html.dataset.cursorHint;
    return () => {
      delete html.dataset.cursorHint;
    };
  }, [hover]);

  useEffect(() => {
    if (!draggable) return;
    const move = (e: PointerEvent) => {
      const p = phys.current;
      if (!p.dragging || !spin.current) return;
      const dx = (e.clientX - p.x) / window.innerWidth;
      const dy = (e.clientY - p.y) / window.innerHeight;
      p.x = e.clientX;
      p.y = e.clientY;
      spin.current.rotation.y += dx * 7;
      p.vel = THREE.MathUtils.lerp(p.vel, dx * 7 * 60, 0.5);
      p.tilt = THREE.MathUtils.clamp(p.tilt + dy * 3, -0.45, 0.45);
      p.moved += Math.abs(dx) + Math.abs(dy);
    };
    const up = () => {
      const p = phys.current;
      if (!p.dragging) return;
      p.dragging = false;
      document.body.style.userSelect = "";
      if (p.moved > 0.02) setDragged(true);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      document.body.style.userSelect = "";
    };
  }, [draggable]);

  useFrame((_, delta) => {
    if (!spin.current || !root.current) return;
    const dt = Math.min(delta, 0.05);
    const p = phys.current;
    const t = performance.now() / 1000;

    if (!stage.frozen && !p.dragging) {
      p.vel += (0.05 - p.vel) * (1 - Math.exp(-dt * 1.1));
      spin.current.rotation.y += p.vel * dt;
      p.tiltVel += (-30 * p.tilt - 4 * p.tiltVel) * dt;
      p.tilt += p.tiltVel * dt;
    }
    spin.current.rotation.x = p.tilt;
    p.squashVel += (180 * ((p.dragging ? 0.95 : 1) - p.squash) - 9 * p.squashVel) * dt;
    p.squash += p.squashVel * dt;

    // Intro: scale 0.6 → 1 with a spin (back.out), then a gentle float.
    const e = backOut(introProgress(0, 1.1));
    // It rises out of the book once the cover is opened, and sinks back in at the finale.
    const up = coverRise();
    const rise = 1 - up;
    const sink = ramp(stage.story, 7.55, 8.2);
    root.current.scale.setScalar((0.6 + 0.4 * e) * p.squash * (0.15 + 0.85 * backOut(up, 1.2)) * (1 - sink * 0.9) + 0.0001);
    root.current.rotation.y = (1 - e) * -Math.PI + sink * Math.PI - rise * 1.6;
    stage.planetY = stage.frozen ? 0 : Math.sin(t * ((Math.PI * 2) / 6)) * 0.08;
    root.current.position.y = stage.planetY - rise * 2.2 - sink * 2.3;
    root.current.visible = sink < 0.995 && up > 0.01;

    trees.forEach((_, i) => {
      const g = treeRefs.current[i];
      if (!g) return;
      g.scale.setScalar(backOut(introProgress(0.4 + i * 0.025, 0.5)) + 0.0001);
      if (stage.frozen) return;
      g.rotation.z = Math.sin(t * 1.7 + i * 1.3) * 0.07;
      g.rotation.x = Math.sin(t * 1.3 + i) * 0.04;
    });
  });

  return (
    <group ref={root}>
      <group ref={spin}>
        <mesh
          geometry={geo}
          material={planetMat}
          onPointerOver={
            draggable
              ? (e) => {
                  e.stopPropagation();
                  if (!overDomControl(e)) setHover(true);
                }
              : undefined
          }
          onPointerOut={draggable ? () => setHover(false) : undefined}
          onPointerDown={
            draggable
              ? (e) => {
                  if (overDomControl(e)) return;
                  e.stopPropagation();
                  const p = phys.current;
                  p.dragging = true;
                  p.moved = 0;
                  p.x = e.nativeEvent.clientX;
                  p.y = e.nativeEvent.clientY;
                  p.vel = 0;
                  document.body.style.userSelect = "none";
                }
              : undefined
          }
        />
        {trees.map(({ d, kind, shade }, i) => (
          <group key={i} position={d.clone().multiplyScalar(surfaceRadius(d) - 0.01)} quaternion={upTo(d)}>
            <group ref={(g) => { treeRefs.current[i] = g; }}>
              <Tree kind={kind} shade={shade} />
            </group>
          </group>
        ))}
        {CRITTERS.slice(0, critters).map((def, i) => (
          <Critter key={i} def={def} index={i} />
        ))}
        <School dir={school} />
      </group>
      {draggable && hover && !dragged && !cursorHint && (
        <Html center position={[0, PLANET_RADIUS + 0.45, 0]} style={{ pointerEvents: "none" }} zIndexRange={[20, 10]}>
          <span className="rounded-full bg-ink px-3 py-1 font-display text-sm font-semibold whitespace-nowrap text-white shadow-lg">
            Drag to spin ↻
          </span>
        </Html>
      )}
      {children}
    </group>
  );
}

const houseGeo = crumple(new THREE.BoxGeometry(0.34, 0.2, 0.24), 0.012, 5);
const roofGeo = crumple(new THREE.ConeGeometry(0.27, 0.16, 4), 0.012, 6);
const houseEdges = edges(houseGeo);
const roofEdges = edges(roofGeo);

/** A tiny paper school: walls, a roof, a door and a flag. */
function School({ dir }: { dir: THREE.Vector3 }) {
  return (
    <group position={dir.clone().multiplyScalar(PLANET_RADIUS * 1.05)} quaternion={upTo(dir)}>
      <mesh geometry={houseGeo} material={paperMaterial(PAPER.white)} position={[0, 0.1, 0]} />
      <lineSegments geometry={houseEdges} material={edgeMaterial} position={[0, 0.1, 0]} />
      <mesh geometry={roofGeo} material={paperMaterial(PAPER.coral)} position={[0, 0.28, 0]} rotation={[0, Math.PI / 4, 0]} />
      <lineSegments geometry={roofEdges} material={edgeMaterial} position={[0, 0.28, 0]} rotation={[0, Math.PI / 4, 0]} />
      <mesh material={paperMaterial(PAPER.deepBlue)} position={[0, 0.06, 0.121]}>
        <planeGeometry args={[0.07, 0.11]} />
      </mesh>
      <mesh material={paperMaterial(PAPER.ink)} position={[0.12, 0.38, 0]}>
        <cylinderGeometry args={[0.006, 0.006, 0.22, 4]} />
      </mesh>
      <mesh material={paperMaterial(PAPER.yellow)} position={[0.165, 0.45, 0]}>
        <planeGeometry args={[0.09, 0.06]} />
      </mesh>
    </group>
  );
}
