"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { crumple, edgeMaterial, edges, hash, PAPER, paperMaterial, upTo } from "./paper";
import { backOut, introProgress, stage } from "./state";

export const PLANET_RADIUS = 1.6;

/** Smooth-ish noise on the sphere from a few rotated sine waves (no dependencies). */
function terrain(d: THREE.Vector3): number {
  return (
    Math.sin(d.x * 3.1 + d.y * 1.7) * 0.5 +
    Math.sin(d.y * 4.3 - d.z * 2.2 + 1.3) * 0.3 +
    Math.sin(d.z * 5.7 + d.x * 2.9 + 2.1) * 0.2
  );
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
    const h = terrain(v);
    heights.push(h);
    const r = h < -0.12 ? PLANET_RADIUS * 0.975 : PLANET_RADIUS * (1 + Math.max(h, 0) * 0.07);
    v.multiplyScalar(r);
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
      if (h > 0.05) land.push(centre.clone()); // on the actual ground, not the unit sphere
    }
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (f + k) * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return { geo, land };
}

const treeGeo = crumple(new THREE.ConeGeometry(0.06, 0.17, 5), 0.02, 3);
const trunkGeo = new THREE.CylinderGeometry(0.015, 0.02, 0.06, 5);

/** The planet. Children sit in its floating but non-spinning group (journey props). */
export function Planet({ children }: { children?: React.ReactNode }) {
  const spin = useRef<THREE.Group>(null);
  const root = useRef<THREE.Group>(null);
  const { geo, land } = useMemo(buildPlanet, []);
  const planetMat = useMemo(
    () => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.88 }),
    [],
  );

  // A dozen trees on high ground, plus the school on a spot facing the camera.
  const trees = useMemo(() => land.filter((_, i) => hash(i * 7.1) > 0.82).slice(0, 14), [land]);
  const school = useMemo(
    () => land.reduce((best, d) => (d.z + d.y * 0.6 > best.z + best.y * 0.6 ? d : best), land[0]).clone().normalize(),
    [land],
  );

  useFrame((_, delta) => {
    if (!spin.current || !root.current) return;
    // Intro: scale 0.6 → 1 with a spin (back.out), then slow self-rotation and a gentle float.
    const p = introProgress(0, 1.1);
    const e = backOut(p);
    root.current.scale.setScalar(0.6 + 0.4 * e);
    if (!stage.frozen) spin.current.rotation.y += delta * 0.05;
    root.current.rotation.y = (1 - e) * -Math.PI;
    root.current.position.y = stage.frozen ? 0 : Math.sin((performance.now() / 1000) * ((Math.PI * 2) / 6)) * 0.08;
  });

  return (
    <group ref={root}>
      <group ref={spin}>
        <mesh geometry={geo} material={planetMat} />
        {trees.map((d, i) => (
          <group key={i} position={d.clone().multiplyScalar(0.985)} quaternion={upTo(d)}>
            <mesh geometry={trunkGeo} material={paperMaterial(PAPER.wood)} position={[0, 0.02, 0]} />
            <mesh geometry={treeGeo} material={paperMaterial(i % 3 ? "#3fbf8a" : "#7fe0b8")} position={[0, 0.1, 0]} />
          </group>
        ))}
        <School dir={school} />
      </group>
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
