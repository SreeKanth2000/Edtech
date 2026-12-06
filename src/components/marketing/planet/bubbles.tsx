"use client";

import { MeshTransmissionMaterial } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { hash, overDomControl, PAPER } from "./paper";
import { introProgress, smooth, stage } from "./state";

const TOP = 3.6;
const BOTTOM = -3.6;
const PUSH_RANGE = 0.8;

type Bubble = {
  home: THREE.Vector3; // drift position (rises, wraps)
  offset: THREE.Vector3; // push away from the cursor (spring)
  velocity: THREE.Vector3;
  radius: number;
  speed: number;
  wobble: number; // amplitude, decays over ~1 s
  phase: number;
  poppedAt: number; // seconds; NaN when alive
};

function makeBubble(i: number): Bubble {
  // Around the planet, mostly on its open (right) side so they stay clear of the text.
  const side = hash(i * 3.1);
  const x = side < 0.7 ? 2.1 + hash(i * 8.2) * 2.6 : -2.1 - hash(i * 8.2) * 0.7;
  const z = (hash(i * 5.7) - 0.3) * 4;
  return {
    home: new THREE.Vector3(x, BOTTOM + hash(i * 9.3) * (TOP - BOTTOM), z),
    offset: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    radius: 0.15 + hash(i * 2.3) * 0.3,
    speed: 0.08 + hash(i * 4.4) * 0.1,
    wobble: 0,
    phase: hash(i * 6.6) * Math.PI * 2,
    poppedAt: Number.NaN,
  };
}

const sphere = new THREE.SphereGeometry(1, 40, 28);
const CONFETTI_COLORS = [PAPER.coral, PAPER.yellow, PAPER.mint, PAPER.blue];
const confettiGeo = new THREE.BufferGeometry().setAttribute(
  "position",
  new THREE.Float32BufferAttribute([0, 0.06, 0, -0.05, -0.04, 0, 0.05, -0.04, 0], 3),
);
confettiGeo.computeVertexNormals();
const confettiMats = CONFETTI_COLORS.map(
  (color) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true }),
);

/**
 * Glossy glass bubbles (spec §3.1). They drift up and wrap around, get pushed
 * away with a spring when the cursor's ray passes close, wobble, and pop into
 * paper confetti on click, respawning 3 s later at the bottom.
 * High tier: transmission glass (shares three's single transmission pass).
 * Medium tier: cheaper iridescent physical material, no transmission.
 */
export function Bubbles({ count, transmission, interactive }: { count: number; transmission: boolean; interactive: boolean }) {
  const bubbles = useMemo(() => Array.from({ length: count }, (_, i) => makeBubble(i + 1)), [count]);
  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const confetti = useRef<THREE.Group>(null);
  const pieces = useRef<{ mesh: THREE.Mesh; v: THREE.Vector3; spin: number; born: number }[]>([]);
  const tmp = useMemo(() => ({ ray: new THREE.Ray(), closest: new THREE.Vector3(), away: new THREE.Vector3(), world: new THREE.Vector3() }), []);

  const glass = useMemo(
    () =>
      transmission
        ? null
        : new THREE.MeshPhysicalMaterial({
            color: "#ffffff",
            roughness: 0.04,
            metalness: 0,
            transparent: true,
            opacity: 0.32,
            iridescence: 1,
            iridescenceIOR: 1.35,
            clearcoat: 1,
            clearcoatRoughness: 0.05,
            envMapIntensity: 1.6,
          }),
    [transmission],
  );

  useFrame((state, delta) => {
    const t = performance.now() / 1000;
    const dt = Math.min(delta, 0.05);
    state.raycaster.setFromCamera(state.pointer, state.camera);
    tmp.ray.copy(state.raycaster.ray);
    const appear = smooth(introProgress(0.9, 1.0));

    bubbles.forEach((b, i) => {
      const mesh = meshes.current[i];
      if (!mesh) return;

      // Popped: grow to 1.3 then vanish over 0.25 s; respawn at the bottom after 3 s.
      if (!Number.isNaN(b.poppedAt)) {
        const since = t - b.poppedAt;
        if (since < 0.1) mesh.scale.setScalar(b.radius * (1 + 3 * since));
        else if (since < 0.25) mesh.scale.setScalar(b.radius * 1.3 * (1 - (since - 0.1) / 0.15));
        else mesh.scale.setScalar(0);
        if (since > 3) {
          b.poppedAt = Number.NaN;
          b.home.y = BOTTOM;
          b.offset.set(0, 0, 0);
          b.velocity.set(0, 0, 0);
          b.wobble = 0.25;
        }
        return;
      }

      if (!stage.frozen) {
        b.home.y += b.speed * dt;
        if (b.home.y > TOP) b.home.y = BOTTOM;
        b.home.x += Math.sin(t * 0.4 + b.phase) * 0.0015;

        // Push away from the cursor's ray, then spring back home.
        tmp.world.copy(b.home).add(b.offset);
        mesh.parent?.localToWorld(tmp.world);
        tmp.ray.closestPointToPoint(tmp.world, tmp.closest);
        const dist = tmp.closest.distanceTo(tmp.world);
        const range = PUSH_RANGE + b.radius;
        if (interactive && dist < range) {
          tmp.away.subVectors(tmp.world, tmp.closest).normalize();
          b.velocity.addScaledVector(tmp.away, (range - dist) * 18 * dt);
          b.wobble = Math.min(b.wobble + (range - dist) * 0.5 * dt * 10, 0.22);
        }
        b.velocity.addScaledVector(b.offset, -6 * dt); // spring
        b.velocity.multiplyScalar(Math.exp(-3.2 * dt)); // damping
        b.offset.addScaledVector(b.velocity, dt);
        b.wobble *= Math.exp(-3 * dt); // settles over about 1 s
      }

      mesh.position.copy(b.home).add(b.offset);
      // Wobble: squash and stretch around the radius.
      const w = Math.sin(t * 16 + b.phase) * b.wobble;
      const s = b.radius * (0.2 + 0.8 * appear);
      mesh.scale.set(s * (1 + w), s * (1 - w), s * (1 + w * 0.5));
    });

    // Confetti: fly out, fall a little, spin, fade.
    pieces.current = pieces.current.filter((p) => {
      const age = t - p.born;
      if (age > 0.9) {
        confetti.current?.remove(p.mesh);
        return false;
      }
      p.v.y -= 4 * dt;
      p.mesh.position.addScaledVector(p.v, dt);
      p.mesh.rotation.z += p.spin * dt;
      p.mesh.rotation.x += p.spin * 0.7 * dt;
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - age / 0.9;
      return true;
    });
  });

  const pop = (i: number) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (overDomControl(e)) return;
    const b = bubbles[i];
    if (stage.frozen || !Number.isNaN(b.poppedAt)) return;
    b.poppedAt = performance.now() / 1000;
    const at = b.home.clone().add(b.offset);
    for (let k = 0; k < 7; k++) {
      const mat = confettiMats[k % confettiMats.length].clone();
      const mesh = new THREE.Mesh(confettiGeo, mat);
      mesh.position.copy(at);
      confetti.current?.add(mesh);
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).normalize();
      pieces.current.push({ mesh, v: dir.multiplyScalar(1.6 + Math.random() * 1.4), spin: (Math.random() - 0.5) * 18, born: performance.now() / 1000 });
    }
  };

  return (
    <group>
      {bubbles.map((b, i) => (
        <mesh
          key={i}
          ref={(m) => {
            meshes.current[i] = m;
          }}
          geometry={sphere}
          material={glass ?? undefined}
          position={b.home}
          scale={0}
          onClick={interactive ? pop(i) : undefined}
        >
          {transmission && (
            <MeshTransmissionMaterial
              transmissionSampler
              thickness={0.4}
              roughness={0.02}
              ior={1.2}
              chromaticAberration={0.06}
              anisotropicBlur={0.1}
              distortion={0.15}
              distortionScale={0.4}
              temporalDistortion={0.1}
              iridescence={1}
              iridescenceIOR={1.3}
              color="#ffffff"
              attenuationColor="#e8f2ff"
              attenuationDistance={2}
            />
          )}
        </mesh>
      ))}
      <group ref={confetti} />
    </group>
  );
}
