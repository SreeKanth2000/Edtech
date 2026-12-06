"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { glowGeometry, glowPointsMaterial, linear } from "./glow";
import { hash } from "./paper";
import { sky, SPACE_C } from "./sky-dome";
import { stage } from "./state";

const STAR_TINTS = ["#ffffff", "#cfe0ff", "#a9c4ff", "#fff1d6", "#ffd9a0", "#ffc4e6"].map(linear);

/**
 * Night skies: thousands of stars at different brightness and colour that
 * twinkle (on a shell that travels with the camera, so they always feel
 * infinitely far), a slowly turning spiral galaxy, and shooting stars.
 * Everything fades with the palette's `stars` strength.
 */
export function Starfield({ count, galaxy }: { count: number; galaxy: number }) {
  return (
    <>
      <StarShell count={count} />
      {galaxy > 0 && <Galaxy count={galaxy} />}
      <ShootingStars />
    </>
  );
}

function StarShell({ count }: { count: number }) {
  const camera = useThree((s) => s.camera);
  const dpr = useThree((s) => s.viewport.dpr);
  const points = useRef<THREE.Points>(null);
  const { geo, mat } = useMemo(() => {
    const geo = glowGeometry(count);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const size = geo.attributes.aSize as THREE.BufferAttribute;
    const alpha = geo.attributes.aAlpha as THREE.BufferAttribute;
    const color = geo.attributes.aColor as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      // Uniform on a sphere, a little denser along the nebula band.
      const u = hash(i * 1.37) * 2 - 1;
      const a = hash(i * 7.91) * Math.PI * 2;
      v.set(Math.sqrt(1 - u * u) * Math.cos(a), u, Math.sqrt(1 - u * u) * Math.sin(a));
      v.multiplyScalar(90 + hash(i * 3.3) * 50);
      pos.setXYZ(i, v.x, v.y, v.z);
      // Most stars are faint; a few are bright.
      const b = Math.pow(hash(i * 5.1), 6);
      size.setX(i, 0.5 + b * 2.6 + hash(i * 2.9) * 0.4);
      alpha.setX(i, 0.35 + b * 0.65);
      const t = STAR_TINTS[Math.floor(hash(i * 9.7) * STAR_TINTS.length)];
      color.setXYZ(i, t[0], t[1], t[2]);
    }
    const mat = glowPointsMaterial({ size: 1.1, twinkle: 0.55 });
    return { geo, mat };
  }, [count]);
  useEffect(() => () => {
    geo.dispose();
    mat.dispose();
  }, [geo, mat]);

  useFrame(() => {
    const p = points.current;
    if (!p) return;
    p.visible = sky.stars > 0.01 || stage.warm;
    p.position.copy(camera.position);
    mat.uniforms.uOpacity.value = sky.stars;
    mat.uniforms.uScale.value = 260 * dpr;
    mat.uniforms.uTime.value = stage.frozen ? 0 : performance.now() / 1000;
  });

  return <points ref={points} geometry={geo} material={mat} frustumCulled={false} renderOrder={-900} />;
}

const GALAXY_POS = SPACE_C.clone().add(new THREE.Vector3(-34, 16, -62));

function Galaxy({ count }: { count: number }) {
  const ref = useRef<THREE.Points>(null);
  const dpr = useThree((s) => s.viewport.dpr);
  const { geo, mat } = useMemo(() => {
    const geo = glowGeometry(count);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const size = geo.attributes.aSize as THREE.BufferAttribute;
    const alpha = geo.attributes.aAlpha as THREE.BufferAttribute;
    const color = geo.attributes.aColor as THREE.BufferAttribute;
    const core = new THREE.Color("#ffd9a0");
    const arms = [new THREE.Color("#8fb0ff"), new THREE.Color("#ff9ad5"), new THREE.Color("#9ff0ff")];
    const c = new THREE.Color();
    const R = 20;
    for (let i = 0; i < count; i++) {
      const r = Math.pow(hash(i * 1.1), 1.6) * R;
      const arm = i % 3;
      const spread = (hash(i * 4.7) - 0.5) * (1.4 - r / R) * 1.6;
      const a = r * 0.42 + (arm * Math.PI * 2) / 3 + spread;
      const y = (hash(i * 8.3) - 0.5) * (1 - r / R) * 1.6;
      pos.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r);
      size.setX(i, 0.5 + hash(i * 6.1) * 1.4);
      alpha.setX(i, 0.35 + (1 - r / R) * 0.65);
      c.copy(core).lerp(arms[arm], Math.min(1, r / (R * 0.45)));
      color.setXYZ(i, c.r, c.g, c.b);
    }
    return { geo, mat: glowPointsMaterial({ size: 0.9 }) };
  }, [count]);
  useEffect(() => () => {
    geo.dispose();
    mat.dispose();
  }, [geo, mat]);

  useFrame((_, delta) => {
    const g = ref.current;
    if (!g) return;
    g.visible = sky.nebula > 0.01 || stage.warm;
    mat.uniforms.uOpacity.value = sky.nebula;
    mat.uniforms.uScale.value = 300 * dpr;
    if (!stage.frozen) g.rotation.y += delta * 0.02;
  });

  return (
    <group position={GALAXY_POS} rotation={[0.9, 0, 0.35]}>
      <points ref={ref} geometry={geo} material={mat} frustumCulled={false} />
    </group>
  );
}

// ---------- Shooting stars: a bright head with a fading tail, every few seconds ----------

const STREAKS = 3;

function ShootingStars() {
  const camera = useThree((s) => s.camera);
  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uAlpha: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uAlpha; varying vec2 vUv;
          void main() {
            float along = pow(vUv.x, 2.2);
            float across = 1.0 - abs(vUv.y - 0.5) * 2.0;
            gl_FragColor = vec4(vec3(1.0, 0.95, 0.85), along * across * across * uAlpha);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  const streaks = useMemo(
    () => Array.from({ length: STREAKS }, (_, i) => ({ start: -10, next: 2 + i * 2.7, from: new THREE.Vector3(), dir: new THREE.Vector3(), mat: mat.clone() })),
    [mat],
  );
  const tmp = useMemo(() => ({ fwd: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), toCam: new THREE.Vector3(), y: new THREE.Vector3(), m: new THREE.Matrix4() }), []);
  useEffect(() => () => {
    mat.dispose();
    streaks.forEach((s) => s.mat.dispose());
  }, [mat, streaks]);

  useFrame(() => {
    const t = performance.now() / 1000;
    camera.getWorldDirection(tmp.fwd);
    tmp.right.crossVectors(tmp.fwd, camera.up).normalize();
    tmp.up.crossVectors(tmp.right, tmp.fwd).normalize();
    streaks.forEach((s, i) => {
      const m = meshes.current[i];
      if (!m) return;
      if (sky.stars > 0.4 && !stage.frozen && t > s.next) {
        // Start somewhere high in front of the camera and fall across the view.
        s.start = t;
        s.next = t + 3 + hash(t * 1.7 + i) * 5;
        const side = hash(t + i * 3.1) - 0.5;
        s.from
          .copy(camera.position)
          .addScaledVector(tmp.fwd, 70)
          .addScaledVector(tmp.right, side * 70)
          .addScaledVector(tmp.up, 12 + hash(t * 2.3 + i) * 22);
        s.dir.copy(tmp.right).multiplyScalar(side > 0 ? -1 : 1).addScaledVector(tmp.up, -0.55).normalize();
      }
      const age = t - s.start;
      const life = 0.9;
      m.visible = age < life;
      if (!m.visible) return;
      const head = s.from.clone().addScaledVector(s.dir, age * 60);
      // Plane: x along the trail (head at uv.x = 1), facing the camera.
      tmp.toCam.subVectors(camera.position, head).normalize();
      tmp.y.crossVectors(tmp.toCam, s.dir).normalize();
      const z = new THREE.Vector3().crossVectors(s.dir, tmp.y);
      tmp.m.makeBasis(s.dir, tmp.y, z);
      m.quaternion.setFromRotationMatrix(tmp.m);
      m.position.copy(head).addScaledVector(s.dir, -5);
      s.mat.uniforms.uAlpha.value = Math.sin((age / life) * Math.PI) * sky.stars;
    });
  });

  return (
    <>
      {streaks.map((s, i) => (
        <mesh key={i} ref={(m) => { meshes.current[i] = m; }} material={s.mat} visible={false} frustumCulled={false}>
          <planeGeometry args={[10, 0.35]} />
        </mesh>
      ))}
    </>
  );
}
