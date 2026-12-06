"use client";

import { Html } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { crumple, edgeMaterial, edges, overDomControl, PAPER, paperMaterial } from "./paper";
import { OrbitLine } from "./cosmos";
import { stopWeight } from "./journey-props";
import { backOut, introProgress, stage } from "./state";

type Part = { geo: THREE.BufferGeometry; color: string; position?: [number, number, number]; rotation?: [number, number, number] };

/** Turn a list of geometries into crumpled paper parts with crease lines. */
function PaperModel({ parts }: { parts: Part[] }) {
  const built = useMemo(
    () => parts.map((p, i) => ({ ...p, geo: crumple(p.geo, 0.018, i + 1), lines: edges(crumple(p.geo.clone(), 0.018, i + 1)) })),
    [parts],
  );
  return (
    <>
      {built.map((p, i) => (
        <group key={i} position={p.position} rotation={p.rotation}>
          <mesh geometry={p.geo} material={paperMaterial(p.color)} />
          <lineSegments geometry={p.lines} material={edgeMaterial} />
        </group>
      ))}
    </>
  );
}

// ---------- The six objects, built from simple shapes ----------

const book = (): Part[] => [
  { geo: new THREE.BoxGeometry(0.42, 0.035, 0.56), color: PAPER.coral, position: [-0.2, 0.02, 0], rotation: [0, 0, 0.32] },
  { geo: new THREE.BoxGeometry(0.42, 0.035, 0.56), color: PAPER.coral, position: [0.2, 0.02, 0], rotation: [0, 0, -0.32] },
  { geo: new THREE.BoxGeometry(0.38, 0.05, 0.5), color: PAPER.white, position: [-0.18, 0.07, 0], rotation: [0, 0, 0.26] },
  { geo: new THREE.BoxGeometry(0.38, 0.05, 0.5), color: PAPER.white, position: [0.18, 0.07, 0], rotation: [0, 0, -0.26] },
];

const atom = (): Part[] => [
  { geo: new THREE.IcosahedronGeometry(0.12, 0), color: PAPER.coral },
  { geo: new THREE.TorusGeometry(0.36, 0.028, 4, 14), color: PAPER.blue, rotation: [Math.PI / 2, 0, 0] },
  { geo: new THREE.TorusGeometry(0.36, 0.028, 4, 14), color: PAPER.mint, rotation: [Math.PI / 2, Math.PI / 3, 0] },
  { geo: new THREE.TorusGeometry(0.36, 0.028, 4, 14), color: PAPER.yellow, rotation: [Math.PI / 2, -Math.PI / 3, 0] },
  { geo: new THREE.IcosahedronGeometry(0.045, 0), color: PAPER.deepBlue, position: [0.36, 0, 0] },
];

const globe = (): Part[] => [
  { geo: new THREE.IcosahedronGeometry(0.28, 1), color: PAPER.blue },
  { geo: new THREE.IcosahedronGeometry(0.12, 0), color: PAPER.mint, position: [0.12, 0.12, 0.18] },
  { geo: new THREE.IcosahedronGeometry(0.1, 0), color: PAPER.mint, position: [-0.17, -0.05, 0.16] },
  { geo: new THREE.TorusGeometry(0.36, 0.02, 4, 16, Math.PI * 1.2), color: PAPER.yellow, rotation: [0, 0, 0.4] },
  { geo: new THREE.CylinderGeometry(0.05, 0.13, 0.08, 6), color: PAPER.wood, position: [0, -0.42, 0] },
];

const pencil = (): Part[] => [
  { geo: new THREE.CylinderGeometry(0.065, 0.065, 0.62, 6), color: PAPER.yellow },
  { geo: new THREE.ConeGeometry(0.065, 0.16, 6), color: PAPER.wood, position: [0, 0.39, 0] },
  { geo: new THREE.ConeGeometry(0.022, 0.05, 6), color: PAPER.ink, position: [0, 0.455, 0] },
  { geo: new THREE.CylinderGeometry(0.066, 0.066, 0.08, 6), color: PAPER.coral, position: [0, -0.35, 0] },
];

const abacus = (): Part[] => {
  const parts: Part[] = [
    { geo: new THREE.BoxGeometry(0.6, 0.05, 0.05), color: PAPER.wood, position: [0, 0.26, 0] },
    { geo: new THREE.BoxGeometry(0.6, 0.05, 0.05), color: PAPER.wood, position: [0, -0.26, 0] },
    { geo: new THREE.BoxGeometry(0.05, 0.57, 0.05), color: PAPER.wood, position: [-0.3, 0, 0] },
    { geo: new THREE.BoxGeometry(0.05, 0.57, 0.05), color: PAPER.wood, position: [0.3, 0, 0] },
  ];
  const colors = [PAPER.coral, PAPER.blue, PAPER.mint];
  [-0.13, 0, 0.13].forEach((y, row) => {
    parts.push({ geo: new THREE.CylinderGeometry(0.008, 0.008, 0.56, 4), color: PAPER.ink, position: [0, y, 0], rotation: [0, 0, Math.PI / 2] });
    for (let b = 0; b < 4; b++) {
      parts.push({ geo: new THREE.IcosahedronGeometry(0.045, 0), color: colors[row], position: [-0.2 + b * 0.085 + (row === 1 ? 0.12 : 0), y, 0] });
    }
  });
  return parts;
};

function planeGeometry(): THREE.BufferGeometry {
  // A folded dart: two wings and a keel.
  const nose = [0, 0, 0.42], left = [-0.32, 0.04, -0.3], right = [0.32, 0.04, -0.3], tail = [0, 0, -0.3], keel = [0, -0.13, -0.3];
  const tris = [nose, left, tail, nose, tail, right, nose, tail, keel];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  return g;
}
const paperPlane = (): Part[] => [{ geo: planeGeometry(), color: PAPER.white }];

export type PaperObjectDef = {
  key: string;
  label: string;
  subject: string;
  build: () => Part[];
  radius: number;
  tilt: [number, number, number];
  period: number;
  phase: number;
  spin: [number, number, number];
};

/** Orbits: radius 2.6–3.4, tilt within ±25°, period 14–24 s. Order = what the medium tier keeps first. */
export const PAPER_OBJECTS: PaperObjectDef[] = [
  { key: "book", label: "IGCSE notes", subject: "cie-igcse-0455", build: book, radius: 2.7, tilt: [0.32, 0, 0.18], period: 18, phase: 0.4, spin: [0.2, 0.5, 0.1] },
  { key: "atom", label: "A Level essays", subject: "cie-al-9708", build: atom, radius: 3.2, tilt: [-0.36, 0, -0.12], period: 22, phase: 2.0, spin: [0.6, 0.4, 0.3] },
  { key: "globe", label: "IB global economy", subject: "ib-dp-econ", build: globe, radius: 2.95, tilt: [0.12, 0, -0.42], period: 16, phase: 3.6, spin: [0, 0.6, 0] },
  { key: "pencil", label: "IGCSE diagrams", subject: "cie-igcse-0455", build: pencil, radius: 3.4, tilt: [-0.2, 0, 0.38], period: 24, phase: 5.0, spin: [0.3, 0.2, 0.5] },
  { key: "abacus", label: "A Level calculations", subject: "cie-al-9708", build: abacus, radius: 2.6, tilt: [0.42, 0, -0.06], period: 14, phase: 1.2, spin: [0.1, 0.45, 0.05] },
  { key: "plane", label: "IB Internal Assessment", subject: "ib-dp-econ", build: paperPlane, radius: 3.05, tilt: [-0.1, 0, 0.28], period: 20, phase: 4.3, spin: [0, 0, 0] },
];

const hitMaterial = new THREE.MeshBasicMaterial({ visible: false });
const hitGeo = new THREE.SphereGeometry(0.5, 8, 8);

/** One object on its tilted orbit: pops in, spins, pauses and grows on hover, opens its subject on click. */
function Orbiter({
  def,
  index,
  onSelect,
  interactive,
}: {
  def: PaperObjectDef;
  index: number;
  onSelect: (subject: string) => void;
  interactive: boolean;
}) {
  const carrier = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const angle = useRef(def.phase);
  const scale = useRef(0);
  const [hovered, setHovered] = useState(false);
  const parts = useMemo(() => def.build(), [def]);

  useFrame((_, delta) => {
    if (!carrier.current || !body.current) return;
    if (!stage.frozen && !hovered) angle.current += (delta * Math.PI * 2) / def.period;
    const a = angle.current;
    carrier.current.position.set(Math.cos(a) * def.radius, 0, Math.sin(a) * def.radius);
    if (!stage.frozen) {
      body.current.rotation.x += delta * def.spin[0];
      body.current.rotation.y += delta * def.spin[1];
      body.current.rotation.z += delta * def.spin[2];
    }
    if (def.key === "plane") body.current.rotation.set(0, -a, Math.sin(a * 2) * 0.25); // fly along the orbit
    // Pops out from behind the planet, 0.08 s apart, after the planet's own intro.
    // Stop 2 of the journey (AS & A Level): the atom and globe grow larger.
    const grow = def.key === "atom" || def.key === "globe" ? 1 + 0.7 * stopWeight(2) : 1;
    const target = backOut(introProgress(0.5 + index * 0.08, 0.6)) * (hovered ? 1.15 : 1) * grow;
    scale.current += (target - scale.current) * Math.min(1, delta * 12);
    carrier.current.scale.setScalar(scale.current);
  });

  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (overDomControl(e)) return; // the page's own buttons win
    setHovered(true);
  };
  const out = () => setHovered(false);

  return (
    <group rotation={def.tilt}>
      <OrbitLine radius={def.radius} />
      <group ref={carrier}>
        <group ref={body}>
          <PaperModel parts={parts} />
        </group>
        {interactive && (
          <mesh
            geometry={hitGeo}
            material={hitMaterial}
            onPointerOver={over}
            onPointerOut={out}
            onClick={(e) => {
              e.stopPropagation();
              if (overDomControl(e)) return;
              onSelect(def.subject);
            }}
          />
        )}
        {hovered && (
          <Html center position={[0, 0.62, 0]} style={{ pointerEvents: "none" }} zIndexRange={[20, 10]}>
            <span className="rounded-full bg-ink px-3 py-1 font-display text-sm font-semibold whitespace-nowrap text-white shadow-lg">
              {def.label} →
            </span>
          </Html>
        )}
      </group>
    </group>
  );
}

export function PaperObjects({ count, onSelect, interactive }: { count: number; onSelect: (s: string) => void; interactive: boolean }) {
  return (
    <>
      {PAPER_OBJECTS.slice(0, count).map((def, i) => (
        <Orbiter key={def.key} def={def} index={i} onSelect={onSelect} interactive={interactive} />
      ))}
    </>
  );
}
