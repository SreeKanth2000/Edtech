"use client";

import { Billboard, Sparkles } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { crumple, hash, overDomControl, PAPER, paperMaterial } from "./paper";
import { backOut, introProgress, smooth, stage } from "./state";

/**
 * The little solar system around the paper planet: a smiling sun (click it
 * for a flare), a moon on its own orbit, a ringed planet far behind, paper
 * stars hanging on threads that swing when the cursor sweeps past, and
 * twinkles in the distance.
 */
export function Cosmos({ stars, extras, interactive }: { stars: number; extras: boolean; interactive: boolean }) {
  return (
    <>
      <Sun interactive={interactive} />
      <Moon />
      {extras && <RingedPlanet />}
      <HangingStars count={stars} interactive={interactive} />
      <Sparkles count={extras ? 60 : 30} scale={[18, 9, 4]} position={[1.5, 1.5, -7]} size={6} speed={0.2} noise={1} opacity={0.8} color="#ffb020" />
    </>
  );
}

// ---------- The sun ----------

const SUN_POS: [number, number, number] = [3.9, 2.5, -6];
const sunGeo = crumple(new THREE.IcosahedronGeometry(0.72, 1), 0.02, 51);
const rayGeo = crumple(new THREE.ConeGeometry(0.1, 0.34, 4), 0.02, 52);
const RAYS = 12;

function haloTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 10, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,210,94,0.7)");
  grad.addColorStop(1, "rgba(255,210,94,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function Sun({ interactive }: { interactive: boolean }) {
  const root = useRef<THREE.Group>(null);
  const rays = useRef<THREE.Group>(null);
  const eyes = useRef<THREE.Group>(null);
  const flare = useRef({ s: 1, v: 0 });
  const halo = useMemo(haloTexture, []);
  const body = useMemo(
    () => new THREE.MeshStandardMaterial({ color: PAPER.yellow, emissive: "#ffb020", emissiveIntensity: 0.55, flatShading: true, roughness: 0.9 }),
    [],
  );
  useEffect(() => () => {
    halo.dispose();
    body.dispose();
  }, [halo, body]);

  useFrame((_, delta) => {
    if (!root.current || !rays.current || !eyes.current) return;
    const dt = Math.min(delta, 0.05);
    const t = performance.now() / 1000;
    root.current.scale.setScalar(backOut(introProgress(0.7, 0.8)) + 0.0001);
    // Rays: a damped spring, kicked by a click (the flare).
    const f = flare.current;
    f.v += (120 * (1 - f.s) - 7 * f.v) * dt;
    f.s += f.v * dt;
    if (stage.frozen) return;
    rays.current.rotation.z += dt * (0.15 + Math.abs(f.v) * 0.2);
    rays.current.children.forEach((r, i) => {
      const pulse = 1 + Math.sin(t * 2 + i * 0.9) * 0.12;
      r.scale.set(1, pulse * f.s, 1);
    });
    // Blink every few seconds.
    const blink = (t % 4.3) < 0.14 ? 0.1 : 1;
    eyes.current.scale.y = blink;
  });

  const poke = (e: ThreeEvent<MouseEvent>) => {
    if (overDomControl(e)) return;
    e.stopPropagation();
    flare.current.v += 9;
  };

  return (
    <group position={SUN_POS}>
      <pointLight intensity={14} distance={22} decay={2} color="#ffcf70" />
      <group ref={root}>
        <mesh geometry={sunGeo} material={body} onClick={interactive ? poke : undefined} />
        <group ref={rays}>
          {Array.from({ length: RAYS }, (_, i) => {
            const a = (i / RAYS) * Math.PI * 2;
            return (
              <group key={i} position={[Math.cos(a) * 0.98, Math.sin(a) * 0.98, 0]} rotation={[0, 0, a - Math.PI / 2]}>
                <mesh geometry={rayGeo} material={paperMaterial(i % 2 ? PAPER.yellow : "#ffb35c")} position={[0, 0.1, 0]} />
              </group>
            );
          })}
        </group>
        <Billboard>
          <mesh position={[0, 0, -0.2]}>
            <planeGeometry args={[3.6, 3.6]} />
            <meshBasicMaterial map={halo} transparent depthWrite={false} toneMapped={false} />
          </mesh>
          <group position={[0, 0.05, 0.74]}>
            <group ref={eyes}>
              <mesh material={paperMaterial(PAPER.ink)} position={[-0.2, 0.08, 0]}>
                <circleGeometry args={[0.06, 10]} />
              </mesh>
              <mesh material={paperMaterial(PAPER.ink)} position={[0.2, 0.08, 0]}>
                <circleGeometry args={[0.06, 10]} />
              </mesh>
            </group>
            <mesh material={paperMaterial(PAPER.ink)} position={[0, -0.08, 0]} rotation={[0, 0, Math.PI]}>
              <torusGeometry args={[0.16, 0.025, 4, 16, Math.PI]} />
            </mesh>
            <mesh material={paperMaterial(PAPER.coral)} position={[-0.34, -0.06, 0]}>
              <circleGeometry args={[0.07, 10]} />
            </mesh>
            <mesh material={paperMaterial(PAPER.coral)} position={[0.34, -0.06, 0]}>
              <circleGeometry args={[0.07, 10]} />
            </mesh>
          </group>
        </Billboard>
      </group>
    </group>
  );
}

// ---------- The moon and a far-off ringed planet ----------

const moonGeo = crumple(new THREE.IcosahedronGeometry(0.2, 1), 0.04, 53);
const craterGeo = new THREE.CircleGeometry(0.045, 7);

/** A dashed orbit line (in the XZ plane of its parent). */
export function OrbitLine({ radius, opacity = 0.16, color = PAPER.ink, delay = 0.6 }: { radius: number; opacity?: number; color?: string; delay?: number }) {
  const line = useMemo(() => {
    const pts = Array.from({ length: 97 }, (_, i) => {
      const a = (i / 96) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius);
    });
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineDashedMaterial({ color, dashSize: 0.08, gapSize: 0.14, transparent: true, opacity: 0 });
    const l = new THREE.Line(geo, mat);
    l.computeLineDistances();
    return l;
  }, [radius, color]);
  useEffect(() => () => {
    line.geometry.dispose();
    (line.material as THREE.Material).dispose();
  }, [line]);
  useFrame(() => {
    (line.material as THREE.LineDashedMaterial).opacity = opacity * smooth(introProgress(delay, 1.2));
  });
  return <primitive object={line} />;
}

function Moon() {
  const carrier = useRef<THREE.Group>(null);
  const angle = useRef(2.2);
  useFrame((_, delta) => {
    if (!carrier.current) return;
    if (!stage.frozen) angle.current += (Math.min(delta, 0.05) * Math.PI * 2) / 30;
    const a = angle.current;
    carrier.current.position.set(Math.cos(a) * 2.35, 0, Math.sin(a) * 2.35);
    carrier.current.rotation.y = -a;
    carrier.current.scale.setScalar(backOut(introProgress(0.8, 0.6)) + 0.0001);
  });
  return (
    <group rotation={[0.85, 0, 0.3]}>
      <OrbitLine radius={2.35} opacity={0.12} />
      <group ref={carrier}>
        <mesh geometry={moonGeo} material={paperMaterial("#efeaff")} />
        {[
          [0.08, 0.06],
          [-0.07, -0.05],
          [0.02, -0.11],
        ].map(([x, y], i) => (
          <mesh key={i} geometry={craterGeo} material={paperMaterial("#d6cff2")} position={[x, y, 0.2]} scale={1 - i * 0.25} />
        ))}
      </group>
    </group>
  );
}

function RingedPlanet() {
  const ref = useRef<THREE.Group>(null);
  const geo = useMemo(() => crumple(new THREE.IcosahedronGeometry(0.5, 1), 0.03, 54), []);
  useFrame((_, delta) => {
    if (!ref.current) return;
    ref.current.scale.setScalar(backOut(introProgress(1, 0.7)) + 0.0001);
    if (!stage.frozen) ref.current.rotation.y += delta * 0.1;
  });
  return (
    <group position={[-2.4, 3.7, -9]} rotation={[0.35, 0, 0.3]}>
      <group ref={ref}>
        <mesh geometry={geo} material={paperMaterial("#ff9f8f")} />
        <mesh material={paperMaterial(PAPER.yellow)} rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.72, 1.05, 32]} />
        </mesh>
        <mesh material={paperMaterial(PAPER.white)} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
          <ringGeometry args={[0.82, 0.88, 32]} />
        </mesh>
      </group>
    </group>
  );
}

// ---------- Paper stars hanging on threads (pendulums the cursor can swing) ----------

function starGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.07 : 0.17;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return crumple(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }).center(), 0.03, 55);
}
const STAR_COLORS = [PAPER.yellow, "#ffb35c", PAPER.yellow, PAPER.coral, PAPER.blue];
const STRING = 3.2;

type Pendulum = { pivot: THREE.Vector3; angle: number; vel: number; spin: number; color: string };

function HangingStars({ count, interactive }: { count: number; interactive: boolean }) {
  const geo = useMemo(starGeometry, []);
  const threadGeo = useMemo(
    () => new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -STRING, 0)]),
    [],
  );
  const threadMat = useMemo(() => new THREE.LineBasicMaterial({ color: PAPER.ink, transparent: true, opacity: 0.12 }), []);
  const swings = useRef<(THREE.Group | null)[]>([]);
  const stars = useRef<(THREE.Mesh | null)[]>([]);
  const pendulums = useMemo<Pendulum[]>(
    () =>
      Array.from({ length: count }, (_, i) => ({
        // Mostly on the planet's open side and up high, clear of the headline.
        pivot: new THREE.Vector3(-1 + hash(i * 2.7) * 8.5, 4.2 + hash(i * 5.3) * 2.4, -3 - hash(i * 8.1) * 4),
        angle: (hash(i * 3.9) - 0.5) * 0.3,
        vel: 0,
        spin: hash(i * 7.7) * Math.PI * 2,
        color: STAR_COLORS[i % STAR_COLORS.length],
      })),
    [count],
  );
  const tmp = useMemo(() => ({ prev: new THREE.Vector2(), screen: new THREE.Vector3(), world: new THREE.Vector3() }), []);
  useEffect(() => () => {
    geo.dispose();
    threadGeo.dispose();
    threadMat.dispose();
  }, [geo, threadGeo, threadMat]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = performance.now() / 1000;
    // Pointer velocity in normalised screen units per second: a gust where it passes.
    const pvx = interactive && dt > 0 ? (state.pointer.x - tmp.prev.x) / dt : 0;
    tmp.prev.copy(state.pointer);
    const appear = backOut(introProgress(1.1, 0.8));

    pendulums.forEach((p, i) => {
      const g = swings.current[i];
      const star = stars.current[i];
      if (!g || !star) return;
      if (!stage.frozen) {
        g.getWorldPosition(tmp.world);
        tmp.world.y -= STRING;
        tmp.screen.copy(tmp.world).project(state.camera);
        const near = Math.max(0, 1 - Math.hypot(tmp.screen.x - state.pointer.x, tmp.screen.y - state.pointer.y) / 0.25);
        // θ'' = -(g/L) sin θ - damping·θ' + gust
        const acc = -(9.8 / STRING) * Math.sin(p.angle) - 0.35 * p.vel + pvx * near * 0.9;
        p.vel += acc * dt;
        p.angle += p.vel * dt;
        // A whisper of breeze keeps them alive.
        p.vel += Math.sin(t * 0.7 + i * 2.1) * 0.02 * dt;
        star.rotation.y = p.spin + t * 0.6;
      }
      g.rotation.z = p.angle;
      star.scale.setScalar(appear * (1 + Math.sin(t * 2.2 + i) * (stage.frozen ? 0 : 0.08)) + 0.0001);
    });
  });

  return (
    <>
      {pendulums.map((p, i) => (
        <group key={i} position={p.pivot}>
          <group ref={(g) => { swings.current[i] = g; }}>
            <lineSegments geometry={threadGeo} material={threadMat} />
            <mesh ref={(m) => { stars.current[i] = m; }} geometry={geo} material={paperMaterial(p.color)} position={[0, -STRING, 0]} />
          </group>
        </group>
      ))}
    </>
  );
}
