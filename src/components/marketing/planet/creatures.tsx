"use client";

import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { crumple, hash, overDomControl, PAPER, paperMaterial } from "./paper";
import { backOut, introProgress, smooth, stage } from "./state";

/** Life in the sky: flocks of paper birds, a friendly sky whale, and puffy paper clouds. */
export function Creatures({ flocks, interactive }: { flocks: number; interactive: boolean }) {
  return (
    <>
      {FLOCKS.slice(0, flocks).map((f, i) => (
        <Flock key={i} def={f} index={i} />
      ))}
      <SkyWhale interactive={interactive} />
      <Clouds interactive={interactive} />
    </>
  );
}

// ---------- Birds: V-shaped flocks that flap and glide around the planet ----------

export const FLOCKS = [
  { r: 2.9, y: 1.1, speed: 0.3, phase: 0.3, tilt: [0.22, 0, -0.12] as [number, number, number], size: 5, color: PAPER.coral },
  { r: 3.35, y: -0.3, speed: -0.24, phase: 2.6, tilt: [-0.18, 0, 0.28] as [number, number, number], size: 5, color: PAPER.blue },
];

const birdBody = crumple(new THREE.ConeGeometry(0.028, 0.13, 4).rotateX(Math.PI / 2), 0.02, 61);
const wingGeo = (() => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.04, 0, 0, -0.04, 0.17, 0, -0.035], 3));
  g.computeVertexNormals();
  return g;
})();

export function Flock({ def, index }: { def: (typeof FLOCKS)[number]; index: number }) {
  const birds = useRef<(THREE.Group | null)[]>([]);
  const wings = useRef<(THREE.Group | null)[]>([]);

  useFrame(() => {
    const t = performance.now() / 1000;
    const moving = stage.frozen ? 0 : 1;
    const base = def.phase + t * def.speed * moving;
    const dir = Math.sign(def.speed);
    const appear = backOut(introProgress(1.3 + index * 0.3, 0.7));
    for (let k = 0; k < def.size; k++) {
      const b = birds.current[k];
      if (!b) continue;
      // V formation: each bird a step behind, alternating wings of the V.
      const rank = Math.ceil(k / 2);
      const side = k % 2 ? 1 : -1;
      const a = base - dir * rank * 0.075;
      const r = def.r + side * rank * 0.11;
      const y = def.y + rank * 0.03 + Math.sin(t * 2 + k) * 0.04 * moving;
      b.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      b.rotation.set(0, Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir), -dir * 0.25);
      b.scale.setScalar(1.3 * appear + 0.0001);
      // Flap for a while, then glide.
      const amp = moving * (0.12 + 0.55 * smooth(0.5 + Math.sin(t * 0.8 + k * 0.7) * 0.8));
      const flap = Math.sin(t * 11 + k * 0.9) * amp;
      const wl = wings.current[k * 2];
      const wr = wings.current[k * 2 + 1];
      if (wl) wl.rotation.z = flap;
      if (wr) wr.rotation.z = -flap;
    }
  });

  return (
    <group rotation={def.tilt}>
      {Array.from({ length: def.size }, (_, k) => (
        <group key={k} ref={(g) => { birds.current[k] = g; }}>
          <mesh geometry={birdBody} material={paperMaterial(def.color)} />
          <group ref={(g) => { wings.current[k * 2] = g; }}>
            <mesh geometry={wingGeo} material={paperMaterial(PAPER.white)} scale={[-1, 1, 1]} />
          </group>
          <group ref={(g) => { wings.current[k * 2 + 1] = g; }}>
            <mesh geometry={wingGeo} material={paperMaterial(PAPER.white)} />
          </group>
        </group>
      ))}
    </group>
  );
}

// ---------- The sky whale: swims a wide loop; click it for a spout and a barrel roll ----------

const whaleBody = crumple(new THREE.SphereGeometry(1, 10, 7).scale(0.3, 0.25, 0.72), 0.02, 62);
const whaleBelly = crumple(new THREE.SphereGeometry(1, 10, 6).scale(0.24, 0.13, 0.6), 0.02, 63);
const tailStalk = crumple(new THREE.ConeGeometry(0.13, 0.4, 6).rotateX(-Math.PI / 2), 0.02, 64);
const fluke = crumple(new THREE.BoxGeometry(0.3, 0.025, 0.14), 0.03, 65);
const fin = crumple(new THREE.BoxGeometry(0.22, 0.02, 0.1), 0.03, 66);
const dropGeo = new THREE.IcosahedronGeometry(0.035, 0);
const DROPS = 14;

function SkyWhale({ interactive }: { interactive: boolean }) {
  const whale = useRef<THREE.Group>(null);
  const tail = useRef<THREE.Group>(null);
  const fins = useRef<(THREE.Group | null)[]>([]);
  const drops = useRef<(THREE.Mesh | null)[]>([]);
  const fx = useRef({ rollAt: -10, spoutAt: -10, nextSpout: 6 });
  const sim = useMemo(() => Array.from({ length: DROPS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3() })), []);
  const tmp = useMemo(() => ({ top: new THREE.Vector3() }), []);

  const spout = (t: number) => {
    const w = whale.current;
    if (!w) return;
    fx.current.spoutAt = t;
    w.localToWorld(tmp.top.set(0, 0.26, 0.25));
    w.parent?.worldToLocal(tmp.top);
    sim.forEach((d, i) => {
      d.p.copy(tmp.top);
      d.v.set((hash(i * 3.1 + t) - 0.5) * 0.9, 1.5 + hash(i * 5.3 + t) * 0.8, (hash(i * 7.9 + t) - 0.5) * 0.9);
    });
  };

  useFrame((_, delta) => {
    const w = whale.current;
    if (!w || !tail.current) return;
    const dt = Math.min(delta, 0.05);
    const t = performance.now() / 1000;
    const moving = stage.frozen ? 0 : 1;
    const a = -1.2 + t * 0.1 * moving; // frozen (reduced motion): up behind the planet
    const rx = 3.1;
    const rz = 4.3;
    const dy = Math.cos(a * 2) * 0.35 * 2;
    w.position.set(1.1 + Math.cos(a) * rx, 1.9 + Math.sin(a * 2) * 0.35, Math.sin(a) * rz - 0.4);
    const tx = -Math.sin(a) * rx;
    const tz = Math.cos(a) * rz;
    const roll = smooth((t - fx.current.rollAt) / 1.1) * Math.PI * 2;
    w.rotation.set(-Math.atan2(dy, Math.hypot(tx, tz)), Math.atan2(tx, tz), Math.sin(a * 2) * 0.15 + roll, "YXZ");
    w.scale.setScalar(backOut(introProgress(1.6, 0.8)) + 0.0001);

    tail.current.rotation.x = Math.sin(t * 2.2) * 0.35 * moving;
    fins.current.forEach((f, i) => {
      if (f) f.rotation.z = (i ? -1 : 1) * (0.5 + Math.sin(t * 2.2 + 0.6) * 0.25 * moving);
    });

    // Spout on its own every so often; droplets fly up and fall under gravity.
    if (moving && t > fx.current.nextSpout) {
      fx.current.nextSpout = t + 8 + hash(t) * 5;
      spout(t);
    }
    const since = t - fx.current.spoutAt;
    sim.forEach((d, i) => {
      const m = drops.current[i];
      if (!m) return;
      if (since > 1.3) {
        m.visible = false;
        return;
      }
      m.visible = true;
      d.v.y -= 3.4 * dt;
      d.p.addScaledVector(d.v, dt);
      m.position.copy(d.p);
      m.scale.setScalar(1 - smooth(since / 1.3));
    });
  });

  const poke = (e: ThreeEvent<MouseEvent>) => {
    if (overDomControl(e)) return;
    e.stopPropagation();
    const t = performance.now() / 1000;
    if (t - fx.current.rollAt < 1.1) return;
    fx.current.rollAt = t;
    spout(t);
  };

  const blue = paperMaterial("#7d95ff");
  return (
    <>
      <group ref={whale} onClick={interactive ? poke : undefined}>
        <mesh geometry={whaleBody} material={blue} />
        <mesh geometry={whaleBelly} material={paperMaterial(PAPER.white)} position={[0, -0.1, 0.05]} />
        {[-1, 1].map((s) => (
          <group key={s}>
            <mesh material={paperMaterial(PAPER.ink)} position={[s * 0.2, 0.03, 0.44]}>
              <sphereGeometry args={[0.03, 6, 5]} />
            </mesh>
            <mesh material={paperMaterial(PAPER.coral)} position={[s * 0.21, -0.06, 0.38]} rotation={[0, s * 0.9, 0]}>
              <circleGeometry args={[0.045, 8]} />
            </mesh>
            <group ref={(g) => { fins.current[s < 0 ? 0 : 1] = g; }} position={[s * 0.26, -0.1, 0.18]}>
              <mesh geometry={fin} material={blue} position={[s * 0.1, 0, 0]} />
            </group>
          </group>
        ))}
        <group ref={tail} position={[0, 0.02, -0.62]}>
          <mesh geometry={tailStalk} material={blue} position={[0, 0, -0.12]} />
          <mesh geometry={fluke} material={blue} position={[-0.14, 0, -0.34]} rotation={[0, 0.4, 0]} />
          <mesh geometry={fluke} material={blue} position={[0.14, 0, -0.34]} rotation={[0, -0.4, 0]} />
        </group>
      </group>
      {sim.map((_, i) => (
        <mesh key={i} ref={(m) => { drops.current[i] = m; }} geometry={dropGeo} material={paperMaterial(i % 3 ? "#bfe0ff" : PAPER.white)} visible={false} />
      ))}
    </>
  );
}

// ---------- Paper clouds: drift around slowly, puff up (spring) when the cursor touches them ----------

const puffGeo = crumple(new THREE.IcosahedronGeometry(1, 1), 0.03, 67);
// Angles keep every cloud on the planet's open side or behind it, clear of the headline.
const CLOUDS = [
  { r: 4.4, y: 2.2, a: -1.4, s: 0.55 },
  { r: 4.3, y: -1.2, a: 0.35, s: 0.45 },
  { r: 4.8, y: 0.9, a: -0.6, s: 0.6 },
  { r: 4.2, y: 3.0, a: 0.95, s: 0.4 },
  { r: 4.6, y: -0.4, a: -2.0, s: 0.5 },
];
const PUFFS: [number, number, number, number][] = [
  [0, 0, 0, 0.42],
  [0.42, -0.05, 0.05, 0.32],
  [-0.4, -0.08, 0, 0.3],
  [0.15, 0.2, -0.05, 0.3],
];

function Clouds({ interactive }: { interactive: boolean }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const springs = useRef(CLOUDS.map(() => ({ s: 1, v: 0 })));

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = performance.now() / 1000;
    const appear = smooth(introProgress(1, 1.2));
    CLOUDS.forEach((c, i) => {
      const g = refs.current[i];
      if (!g) return;
      const a = c.a + (stage.frozen ? 0 : Math.sin(t * 0.04 + i * 1.7) * 0.35);
      g.position.set(Math.cos(a) * c.r, c.y + (stage.frozen ? 0 : Math.sin(t * 0.5 + i) * 0.1), Math.sin(a) * c.r - 1);
      const sp = springs.current[i];
      sp.v += (90 * (1 - sp.s) - 5 * sp.v) * dt;
      sp.s += sp.v * dt;
      g.scale.setScalar(c.s * sp.s * appear + 0.0001);
    });
  });

  const puff = (i: number) => (e: ThreeEvent<PointerEvent>) => {
    if (overDomControl(e)) return;
    springs.current[i].v += 3;
  };

  return (
    <>
      {CLOUDS.map((_, i) => (
        <group key={i} ref={(g) => { refs.current[i] = g; }} onPointerOver={interactive ? puff(i) : undefined}>
          {PUFFS.map(([x, y, z, s], k) => (
            <mesh key={k} geometry={puffGeo} material={paperMaterial("#ffffff")} position={[x, y, z]} scale={[s, s * 0.8, s * 0.8]} />
          ))}
        </group>
      ))}
    </>
  );
}
