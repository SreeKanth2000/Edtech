"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { crumple, edgeMaterial, edges, PAPER, paperMaterial, upTo } from "./paper";
import { PLANET_RADIUS } from "./planet";
import { backOut, smooth, stage } from "./state";

/** How "present" journey stop i (1, 2, 3) is at the current camera position, 0..1. */
export function stopWeight(i: number): number {
  return smooth(1 - Math.abs(stage.journey - i) * 1.4);
}

/** Paper-craft scene changes at each journey stop (homepage spec §4). Lives in the planet's non-spinning group. */
export function JourneyProps() {
  return (
    <>
      <AlphabetBlocks />
      <PaperBridge />
      <PaperRocket />
    </>
  );
}

// ---------- Stop 1: paper blocks A B C 1 2 3 unfold out of the surface and bounce ----------

const BLOCKS = [
  { ch: "A", color: PAPER.coral },
  { ch: "B", color: PAPER.yellow },
  { ch: "C", color: PAPER.mint },
  { ch: "1", color: PAPER.blue },
  { ch: "2", color: PAPER.coral },
  { ch: "3", color: PAPER.yellow },
];
const STOP1_DIR = new THREE.Vector3(-0.5, 0.05, 0.86).normalize();
const STOP1_CAMERA = new THREE.Vector3(-3.4, -0.5, 6.8);

function letterTexture(ch: string, color: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = color;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "rgba(27,35,64,0.25)";
  g.lineWidth = 6;
  g.strokeRect(3, 3, 122, 122);
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-fredoka").trim() || "sans-serif";
  g.font = `600 88px ${family}, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = PAPER.ink;
  g.fillText(ch, 64, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const blockGeo = crumple(new THREE.BoxGeometry(0.24, 0.24, 0.24), 0.02, 9);
const blockEdges = edges(blockGeo);

function AlphabetBlocks() {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const blocks = useMemo(() => {
    const side = new THREE.Vector3().crossVectors(STOP1_DIR, new THREE.Vector3(0, 1, 0)).normalize();
    return BLOCKS.map((b, i) => {
      // Two loose rows across the front-left of the planet.
      const row = i < 3 ? 0 : 1;
      const col = 1 - (i % 3); // the side vector points to the camera's left
      const dir = STOP1_DIR.clone()
        .addScaledVector(side, col * 0.2 + row * 0.08)
        .add(new THREE.Vector3(0, row ? -0.2 : 0.06, 0))
        .normalize();
      const pos = dir.clone().multiplyScalar(PLANET_RADIUS * 1.04 + 0.12);
      return { ...b, dir, pos };
    });
  }, []);
  const materials = useMemo(
    () => blocks.map((b) => {
      const side = paperMaterial(b.color);
      const face = new THREE.MeshStandardMaterial({ map: letterTexture(b.ch, b.color), flatShading: true, roughness: 0.9 });
      return [side, side, side, side, face, side];
    }),
    [blocks],
  );
  useEffect(() => () => materials.forEach((m) => (m[4] as THREE.MeshStandardMaterial).map?.dispose()), [materials]);

  useFrame(() => {
    const w = stopWeight(1);
    const t = performance.now() / 1000;
    blocks.forEach((b, i) => {
      const g = refs.current[i];
      if (!g) return;
      const p = backOut(w * 1.5 - i * 0.08);
      g.visible = p > 0.001;
      g.scale.setScalar(Math.max(p, 0.0001));
      // Unfold up out of the surface, then a little bounce.
      const bounce = stage.frozen ? 0 : Math.abs(Math.sin(t * 3 + i * 0.9)) * 0.06 * w;
      g.position.copy(b.dir).multiplyScalar(PLANET_RADIUS * 1.03 + 0.12 * p + bounce);
      g.lookAt(STOP1_CAMERA);
      g.rotateX((1 - Math.min(p, 1)) * -Math.PI / 2);
    });
  });

  return (
    <>
      {blocks.map((b, i) => (
        <group key={b.ch + i} ref={(g) => { refs.current[i] = g; }} visible={false}>
          <mesh geometry={blockGeo} material={materials[i]} />
          <lineSegments geometry={blockEdges} material={edgeMaterial} />
        </group>
      ))}
    </>
  );
}

// ---------- Stop 2: a paper bridge unfolds between two hills ----------

const STOP2_DIR = new THREE.Vector3(0.7, 0.32, 0.64).normalize();
const hillGeo = crumple(new THREE.ConeGeometry(0.38, 0.52, 6), 0.02, 11);
const plankGeo = crumple(new THREE.BoxGeometry(0.1, 0.03, 0.22), 0.02, 12);
const PLANKS = 9;

function PaperBridge() {
  const hills = useRef<(THREE.Group | null)[]>([]);
  const planks = useRef<(THREE.Mesh | null)[]>([]);
  const layout = useMemo(() => {
    const side = new THREE.Vector3().crossVectors(STOP2_DIR, new THREE.Vector3(0, 1, 0)).normalize();
    const a = STOP2_DIR.clone().addScaledVector(side, -0.34).normalize();
    const b = STOP2_DIR.clone().addScaledVector(side, 0.34).normalize();
    const hillPos = [a, b].map((d) => d.clone().multiplyScalar(PLANET_RADIUS * 1.02));
    const topA = a.clone().multiplyScalar(PLANET_RADIUS * 1.02 + 0.48);
    const topB = b.clone().multiplyScalar(PLANET_RADIUS * 1.02 + 0.48);
    const mid = STOP2_DIR.clone().multiplyScalar(PLANET_RADIUS * 1.02 + 0.72);
    const curve = new THREE.QuadraticBezierCurve3(topA, mid, topB);
    const plankPos = Array.from({ length: PLANKS }, (_, k) => curve.getPoint((k + 0.5) / PLANKS));
    const tangent = (k: number) => curve.getTangent((k + 0.5) / PLANKS);
    return { dirs: [a, b], hillPos, plankPos, tangent };
  }, []);

  useFrame(() => {
    const w = stopWeight(2);
    hills.current.forEach((h, i) => {
      if (!h) return;
      const p = backOut(w * 1.4 - i * 0.1);
      h.visible = p > 0.001;
      h.scale.set(1, Math.max(p, 0.0001), 1);
    });
    planks.current.forEach((m, k) => {
      if (!m) return;
      // Planks unfold one after another from the left hill.
      const p = backOut(w * 2 - 0.5 - k * 0.09);
      m.visible = p > 0.001;
      m.scale.setScalar(Math.max(p, 0.0001));
      m.position.copy(layout.plankPos[k]);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), layout.tangent(k));
      m.rotateX((1 - Math.min(p, 1)) * Math.PI * 0.5);
    });
  });

  return (
    <>
      {layout.hillPos.map((pos, i) => (
        <group key={i} ref={(g) => { hills.current[i] = g; }} position={pos} quaternion={upTo(layout.dirs[i])} visible={false}>
          <mesh geometry={hillGeo} material={paperMaterial(i ? "#47c191" : "#5fd6a5")} position={[0, 0.25, 0]} />
        </group>
      ))}
      {layout.plankPos.map((_, k) => (
        <mesh key={k} ref={(m) => { planks.current[k] = m; }} geometry={plankGeo} material={paperMaterial(k % 2 ? PAPER.wood : "#e8b57a")} visible={false} />
      ))}
    </>
  );
}

// ---------- Stop 3: a paper rocket unfolds, launches and loops around the planet ----------

const STOP3_DIR = new THREE.Vector3(0.1, 0.55, 0.83).normalize();

function PaperRocket() {
  const rocket = useRef<THREE.Group>(null);
  const flame = useRef<THREE.Mesh>(null);
  const loop = useRef(0); // extra loop angle once fully launched (time-based)
  const parts = useMemo(() => {
    const body = crumple(new THREE.CylinderGeometry(0.09, 0.11, 0.42, 7), 0.02, 21);
    const nose = crumple(new THREE.ConeGeometry(0.09, 0.2, 7), 0.02, 22);
    const fin = crumple(new THREE.BoxGeometry(0.02, 0.14, 0.12), 0.02, 23);
    return { body, nose, fin, bodyEdges: edges(body), noseEdges: edges(nose) };
  }, []);
  const perp = useMemo(() => new THREE.Vector3().crossVectors(STOP3_DIR, new THREE.Vector3(1, 0, 0)).normalize(), []);
  const tmp = useMemo(() => ({ pos: new THREE.Vector3(), next: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) }), []);

  const pointAt = (angle: number, r: number, out: THREE.Vector3) =>
    out.copy(STOP3_DIR).multiplyScalar(Math.cos(angle) * r).addScaledVector(perp, Math.sin(angle) * r);

  useFrame((_, delta) => {
    const g = rocket.current;
    if (!g || !flame.current) return;
    const j = stage.journey;
    const unfold = backOut(smooth((j - 2.15) / 0.35));
    g.visible = unfold > 0.001;
    if (!g.visible) {
      loop.current = 0;
      return;
    }
    g.scale.setScalar(Math.max(unfold, 0.0001));

    // Launch is driven by scroll through the last stop; once there, it keeps looping.
    const launch = smooth((j - 2.5) / 0.48);
    if (j > 2.97 && !stage.frozen) loop.current += delta * 0.9;
    const angle = launch * Math.PI * 1.6 + loop.current;
    const r = PLANET_RADIUS + 0.22 + 0.95 * smooth(launch * 2.5);
    pointAt(angle, r, tmp.pos);
    g.position.copy(tmp.pos);

    // Point the nose along the path (or straight up off the surface before launch).
    if (launch < 0.02) g.quaternion.setFromUnitVectors(tmp.up, STOP3_DIR);
    else {
      pointAt(angle + 0.05, r + 0.01, tmp.next);
      g.quaternion.setFromUnitVectors(tmp.up, tmp.next.sub(tmp.pos).normalize());
    }
    const lit = launch > 0.02 ? 1 : 0.0001;
    flame.current.scale.set(lit, lit * (0.8 + Math.sin(performance.now() / 45) * 0.25), lit);
  });

  return (
    <group ref={rocket} visible={false}>
      <mesh geometry={parts.body} material={paperMaterial(PAPER.white)} position={[0, 0.21, 0]} />
      <lineSegments geometry={parts.bodyEdges} material={edgeMaterial} position={[0, 0.21, 0]} />
      <mesh geometry={parts.nose} material={paperMaterial(PAPER.coral)} position={[0, 0.52, 0]} />
      <lineSegments geometry={parts.noseEdges} material={edgeMaterial} position={[0, 0.52, 0]} />
      <mesh material={paperMaterial(PAPER.blue)} position={[0, 0.3, 0.1]}>
        <circleGeometry args={[0.04, 8]} />
      </mesh>
      {[0, 1, 2].map((k) => (
        <mesh key={k} geometry={parts.fin} material={paperMaterial(PAPER.yellow)} rotation={[0, (k * Math.PI * 2) / 3, 0]} position={[Math.sin((k * Math.PI * 2) / 3) * 0.11, 0.06, Math.cos((k * Math.PI * 2) / 3) * 0.11]} />
      ))}
      <mesh ref={flame} material={paperMaterial(PAPER.yellow)} position={[0, -0.06, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.07, 0.2, 6]} />
      </mesh>
    </group>
  );
}
