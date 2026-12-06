"use client";

import { Sparkles } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { crumple, edgeMaterial, edges, hash, PAPER, paperMaterial } from "./paper";
import { PLANET_RADIUS } from "./planet";
import { brand } from "@/config/brand";
import { glowGeometry, glowPointsMaterial, linear } from "./glow";
import { backOut, coverOpen, introProgress, smooth, stage } from "./state";
import { ramp } from "./story";

/** The open storybook the planet floats above (world units, before the book's own scale). */
const BOOK = { y: -2.45, z: 0.1, tilt: 0.2, scale: 0.72, pageW: 2.45, pageD: 3.2, stack: 0.16 };
const PAGE_TOP = 0.2; // top of the page stacks at the spine, in book space
const V = 0.05; // each half of the book tilts up this much (radians) toward its outer edge

function pageTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 336;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fffaf2";
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "rgba(27,35,64,0.11)";
  for (let y = 46; y < 310; y += 20) {
    const w = 190 - ((y * 37) % 50);
    g.fillRect(y < 110 ? 74 : 30, y, y < 110 ? w - 44 : w, 5);
  }
  g.fillStyle = "#ff8a7e";
  g.fillRect(30, 42, 32, 56);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The front cover, seen when the book closes at the end of the story. */
function coverTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 660;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ff8a7e";
  g.fillRect(0, 0, 512, 660);
  g.strokeStyle = "#ffd25e";
  g.lineWidth = 10;
  g.strokeRect(28, 28, 456, 604);
  g.lineWidth = 3;
  g.strokeRect(46, 46, 420, 568);
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-fredoka").trim() || "sans-serif";
  // Cream lettering with a deep coral outline, so it reads on the cover in daylight.
  g.textAlign = "center";
  g.lineJoin = "round";
  g.strokeStyle = "#b8443a";
  g.fillStyle = "#fff6d8";
  g.font = `700 70px ${family}, sans-serif`;
  g.lineWidth = 12;
  g.strokeText(brand.name, 256, 404, 400);
  g.fillText(brand.name, 256, 404, 400);
  g.font = `600 30px ${family}, sans-serif`;
  g.lineWidth = 7;
  g.strokeText("Learn smarter, play harder.", 256, 458, 400);
  g.fillText("Learn smarter, play harder.", 256, 458, 400);
  // A little planet and stars, embossed in gold.
  g.fillStyle = "#ffd25e";
  g.beginPath();
  g.arc(256, 220, 78, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#ff8a7e";
  g.beginPath();
  g.ellipse(256, 220, 128, 22, -0.25, 0, Math.PI * 2);
  g.lineWidth = 8;
  g.strokeStyle = "#fff6d8";
  g.stroke();
  g.fillStyle = "#fff6d8";
  [[110, 120, 6], [400, 140, 8], [380, 300, 5], [130, 300, 4], [256, 560, 7]].forEach(([x, y, r]) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function blobTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(27,35,64,0.5)");
  grad.addColorStop(1, "rgba(27,35,64,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

const coverGeo = crumple(new THREE.BoxGeometry(BOOK.pageW + 0.2, 0.06, BOOK.pageD + 0.2), 0.004, 41);
const stackGeo = new THREE.BoxGeometry(BOOK.pageW, BOOK.stack, BOOK.pageD);
const spineGeo = new THREE.CylinderGeometry(0.1, 0.1, BOOK.pageD + 0.2, 8, 1, false, Math.PI / 2, Math.PI);
const popCone = crumple(new THREE.ConeGeometry(0.16, 0.36, 6), 0.03, 42);
const popMountain = crumple(new THREE.ConeGeometry(0.38, 0.62, 5), 0.03, 43);
const popTrunk = new THREE.CylinderGeometry(0.03, 0.035, 0.1, 5);
const popMountainEdges = edges(popMountain);

/** Pop-up paper scenery standing on the pages: hinged flat, they fold up during the intro. */
const POPUPS = [
  { kind: "tree", x: -1.85, z: -0.95, color: "#3fbf8a", s: 1 },
  { kind: "tree", x: -1.45, z: -1.15, color: "#5fd6a5", s: 0.8 },
  { kind: "tree", x: -2.1, z: -0.55, color: "#7fe0b8", s: 0.7 },
  { kind: "mountain", x: 1.55, z: -1.05, color: "#6fa8ff", s: 1 },
  { kind: "mountain", x: 2.05, z: -0.8, color: "#a9c9ff", s: 0.75 },
  { kind: "tree", x: 1.2, z: -1.25, color: "#ffb35c", s: 0.7 },
] as const;

/**
 * The world of books: the planet floats above a giant open storybook. A page
 * flips back and forth in a breeze, pop-up scenery folds up off the pages, a
 * soft beam of light rises to the planet, and letters float up out of the book.
 */
/** How open the book is: closed on the cover at the top of the page, opened by scrolling, closed again in the finale. */
function openness(): number {
  const closed = ramp(stage.story, 8.1, 8.55);
  return Math.min(coverOpen(), 1 - closed);
}

/** The closed book slides over so its cover sits centred (book units → world: the right half's centre). */
const CLOSED_SHIFT = (BOOK.pageW / 2 + 0.06) * BOOK.scale;

const HINGE_Y = PAGE_TOP - 0.01;

export function StoryBook({ letters, interactive }: { letters: number; interactive: boolean }) {
  const pageTex = useMemo(pageTexture, []);
  const coverTex = useMemo(coverTexture, []);
  const coverMat = useMemo(() => new THREE.MeshStandardMaterial({ map: coverTex, emissiveMap: coverTex, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0, roughness: 0.8 }), [coverTex]);
  const leftHalf = useRef<THREE.Group>(null);
  const page = useRef<THREE.Group>(null);
  const extras = useRef<THREE.Group>(null);
  const blobTex = useMemo(blobTexture, []);
  const topMat = useMemo(() => new THREE.MeshStandardMaterial({ map: pageTex, roughness: 0.95 }), [pageTex]);
  const book = useRef<THREE.Group>(null);
  const blob = useRef<THREE.Mesh>(null);
  const pops = useRef<(THREE.Group | null)[]>([]);
  useEffect(() => () => {
    pageTex.dispose();
    blobTex.dispose();
    topMat.dispose();
    coverTex.dispose();
    coverMat.dispose();
  }, [pageTex, blobTex, topMat, coverTex, coverMat]);

  const stackMats = useMemo(() => {
    const side = paperMaterial("#f3e9d8");
    return [side, side, topMat, side, side, side];
  }, [topMat]);

  useFrame(() => {
    if (!book.current) return;
    // The book rises in from below with the planet's intro.
    const e = smooth(introProgress(0.15, 1));
    book.current.position.y = BOOK.y - (1 - e) * 1.2;
    const o = openness();
    book.current.position.x = -(1 - o) * CLOSED_SHIFT;
    // The left half hinges over the spine to open and close the book.
    if (leftHalf.current) leftHalf.current.rotation.z = -(1 - o) * (Math.PI - 2 * V);
    if (page.current) page.current.visible = o > 0.985;
    if (extras.current) extras.current.visible = o > 0.6 || stage.warm;
    const finale = ramp(stage.story, 8.45, 8.9);
    // The cover glows softly while closed: a little at the start, more under the finale's stars.
    const glow = Math.max(finale, (1 - o) * 0.2 * (stage.story < 4 ? 1 : 0));
    coverMat.emissiveIntensity = glow * (0.35 + (stage.frozen ? 0 : Math.sin(performance.now() / 600) * 0.08));
    book.current.rotation.y = finale * -0.25;
    pops.current.forEach((g, i) => {
      if (!g) return;
      const p = Math.min(backOut(introProgress(0.8 + i * 0.09, 0.55)), smooth((o - 0.4) / 0.6));
      g.rotation.x = -(1 - Math.min(p, 1)) * (Math.PI / 2);
      g.scale.setScalar(Math.max(p, 0.0001));
    });
    // The planet's soft shadow on the pages: darker and tighter as it floats lower.
    if (blob.current) {
      const k = 1 - stage.planetY * 2;
      blob.current.scale.set(2.6 * (2 - k), 2.1 * (2 - k), 1);
      (blob.current.material as THREE.MeshBasicMaterial).opacity = 0.75 * k * e * o;
    }
  });

  return (
    <>
      <group ref={book} position={[0, BOOK.y, BOOK.z]} rotation={[BOOK.tilt, 0, 0]} scale={BOOK.scale}>
        {/* covers, a rounded spine and two page stacks, a little V-shaped like a real open book */}
        <group ref={leftHalf} position={[0, HINGE_Y, 0]}>
          <group position={[0, -HINGE_Y, 0]} rotation={[0, 0, -V]}>
            <mesh geometry={coverGeo} material={paperMaterial(PAPER.coral)} position={[-(BOOK.pageW / 2 + 0.06), 0, 0]} />
            <mesh material={coverMat} position={[-(BOOK.pageW / 2 + 0.06), -0.034, 0]} rotation={[Math.PI / 2, 0, Math.PI]}>
              <planeGeometry args={[BOOK.pageW + 0.1, BOOK.pageD + 0.1]} />
            </mesh>
            <mesh geometry={stackGeo} material={stackMats} position={[-(BOOK.pageW / 2 + 0.02), 0.03 + BOOK.stack / 2, 0]} />
          </group>
        </group>
        <group rotation={[0, 0, V]}>
          <mesh geometry={coverGeo} material={paperMaterial(PAPER.coral)} position={[BOOK.pageW / 2 + 0.06, 0, 0]} />
          <mesh geometry={stackGeo} material={stackMats} position={[BOOK.pageW / 2 + 0.02, 0.03 + BOOK.stack / 2, 0]} />
        </group>
        <mesh geometry={spineGeo} material={paperMaterial("#e8665a")} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} />
        <group ref={page}>
          <FlippingPage texture={pageTex} />
        </group>
        <mesh ref={blob} rotation={[-Math.PI / 2, 0, 0]} position={[0, PAGE_TOP + 0.012, -0.3]}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={blobTex} transparent depthWrite={false} opacity={0} />
        </mesh>
        {POPUPS.map((p, i) => (
          <group key={i} position={[p.x, PAGE_TOP - 0.01 + Math.abs(p.x) * V, p.z]}>
            <group ref={(g) => { pops.current[i] = g; }} scale={0.0001}>
              {p.kind === "tree" ? (
                <group scale={p.s}>
                  <mesh geometry={popTrunk} material={paperMaterial(PAPER.wood)} position={[0, 0.05, 0]} />
                  <mesh geometry={popCone} material={paperMaterial(p.color)} position={[0, 0.27, 0]} />
                </group>
              ) : (
                <group scale={p.s} position={[0, 0.31 * p.s, 0]}>
                  <mesh geometry={popMountain} material={paperMaterial(p.color)} />
                  <lineSegments geometry={popMountainEdges} material={edgeMaterial} />
                  <mesh material={paperMaterial(PAPER.white)} position={[0, 0.22, 0]}>
                    <coneGeometry args={[0.13, 0.18, 5]} />
                  </mesh>
                </group>
              )}
            </group>
          </group>
        ))}
      </group>
      <group ref={extras}>
        <LightBeam />
        <Sparkles count={letters * 2} scale={[4, 2.4, 3]} position={[0, -1.4, 0.2]} size={4} speed={0.35} noise={0.6} opacity={0.9} color="#ffb020" />
        <MagicLetters count={letters} interactive={interactive} />
      </group>
      <FinaleMotes />
    </>
  );
}

// ---------- A page that flips in a breeze (CPU-bent strip, alternate directions) ----------

const SEG = 16;
const FLIP_PERIOD = 7;
const FLIP_TIME = 1.6;

function FlippingPage({ texture }: { texture: THREE.Texture }) {
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(BOOK.pageW, BOOK.pageD, SEG, 1).rotateX(-Math.PI / 2);
    return g;
  }, []);
  const zs = useMemo(() => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    return Array.from({ length: pos.count }, (_, i) => pos.getZ(i));
  }, [geo]);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ map: texture, roughness: 0.95, side: THREE.DoubleSide }), [texture]);
  const pts = useMemo(() => Array.from({ length: SEG + 1 }, () => new THREE.Vector2()), []);
  useEffect(() => () => {
    geo.dispose();
    mat.dispose();
  }, [geo, mat]);

  useFrame(() => {
    const t = performance.now() / 1000;
    const cycle = Math.floor(t / FLIP_PERIOD);
    const local = stage.frozen ? 0 : t - cycle * FLIP_PERIOD;
    const p = smooth(Math.min(local / FLIP_TIME, 1));
    const forward = cycle % 2 === 0; // right → left, then back again
    const span = Math.PI - 2 * V;
    const theta = V + (forward ? p : 1 - p) * span;
    const lag = (forward ? -1 : 1) * 0.9 * Math.sin(p * Math.PI);

    // Chain of segments from the spine; the far edge lags behind (paper bend).
    const seg = BOOK.pageW / SEG;
    pts[0].set(0, PAGE_TOP + 0.006);
    for (let k = 0; k < SEG; k++) {
      const a = theta + lag * Math.pow((k + 0.5) / SEG, 1.6);
      pts[k + 1].set(pts[k].x + Math.cos(a) * seg, pts[k].y + Math.sin(a) * seg);
    }
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const col = i % (SEG + 1);
      pos.setXYZ(i, pts[col].x, pts[col].y, zs[i]);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  });

  return <mesh geometry={geo} material={mat} />;
}

// ---------- A soft beam of light from the book to the planet ----------

function LightBeam() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color("#ffc83d") }, uTime: { value: 0 }, uIntro: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `
          varying vec3 vN; varying vec3 vV; varying float vY;
          void main() {
            vY = uv.y;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vN = normalize(normalMatrix * normal);
            vV = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uTime; uniform float uIntro;
          varying vec3 vN; varying vec3 vV; varying float vY;
          void main() {
            float core = pow(abs(dot(vN, vV)), 2.5);
            float fade = (1.0 - vY) * smoothstep(0.0, 0.12, vY);
            float shimmer = 0.8 + 0.2 * sin(vY * 22.0 - uTime * 2.5);
            gl_FragColor = vec4(uColor, core * fade * shimmer * 0.5 * uIntro);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame(() => {
    mat.uniforms.uTime.value = stage.frozen ? 0 : performance.now() / 1000;
    mat.uniforms.uIntro.value = smooth(introProgress(1.2, 1.2)) * smooth((openness() - 0.6) / 0.4);
  });
  return (
    <mesh material={mat} position={[0, -1.85, 0.1]}>
      <cylinderGeometry args={[1.25, 1.55, 1.1, 32, 1, true]} />
    </mesh>
  );
}

// ---------- Letters and symbols floating out of the book (hand-rolled physics) ----------

const GLYPHS = ["A", "b", "c", "π", "7", "+", "x²", "?", "Ω", "3", "∑", "a", "%", "Z", "9", "=", "β", "!"];
const GLYPH_COLORS = [PAPER.coral, PAPER.deepBlue, "#2fae7f", "#f5a623"];
const SWIRL_R = 2.2;
const TOP_Y = 2.7;
const PUSH_R = 1.1;

function glyphTexture(ch: string, color: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-fredoka").trim() || "sans-serif";
  g.font = `700 ${ch.length > 1 ? 70 : 92}px ${family}, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.lineWidth = 14;
  g.strokeStyle = "#ffffff";
  g.strokeText(ch, 64, 68);
  g.fillStyle = color;
  g.fillText(ch, 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

type Letter = { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; spin: number };

function spawn(l: Letter, i: number, anywhere: boolean) {
  const r = hash(i * 3.7 + l.max) * 2.1 + 0.2;
  const a = hash(i * 9.1 + l.max) * Math.PI * 2;
  l.p.set(Math.cos(a) * r, anywhere ? -2.2 + hash(i * 1.9) * 4.6 : -2.25, Math.sin(a) * r * 0.7 + 0.2);
  l.v.set(0, 0.2, 0);
  l.max = 7 + hash(i * 4.3 + l.max) * 4;
  l.life = anywhere ? hash(i * 2.2) * l.max * 0.7 : 0;
}

/**
 * Letters rise out of the book, swirl around the planet and bounce off it
 * (sphere collision), and scatter from the cursor's ray. Simple forces,
 * integrated per frame: buoyancy, swirl, a spring toward the swirl radius,
 * cursor repulsion and drag.
 */
function MagicLetters({ count, interactive }: { count: number; interactive: boolean }) {
  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const geo = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const mats = useMemo(
    () =>
      Array.from({ length: count }, (_, i) =>
        new THREE.MeshBasicMaterial({
          map: glyphTexture(GLYPHS[i % GLYPHS.length], GLYPH_COLORS[i % GLYPH_COLORS.length]),
          transparent: true,
          depthWrite: false,
          toneMapped: false,
        }),
      ),
    [count],
  );
  const letters = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const l: Letter = { p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: i, spin: (hash(i * 6.1) - 0.5) * 1.2 };
        spawn(l, i, true);
        return l;
      }),
    [count],
  );
  const tmp = useMemo(() => ({ f: new THREE.Vector3(), closest: new THREE.Vector3(), d: new THREE.Vector3(), c: new THREE.Vector3() }), []);
  useEffect(() => () => {
    geo.dispose();
    mats.forEach((m) => {
      m.map?.dispose();
      m.dispose();
    });
  }, [geo, mats]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = performance.now() / 1000;
    const appear = smooth(introProgress(1.4, 1)) * smooth((openness() - 0.6) / 0.4);
    const ray = state.raycaster.ray;
    if (interactive) state.raycaster.setFromCamera(state.pointer, state.camera);
    tmp.c.set(0, stage.planetY, 0);
    const minR = PLANET_RADIUS + 0.35;

    letters.forEach((l, i) => {
      const m = meshes.current[i];
      if (!m) return;
      if (!stage.frozen) {
        const f = tmp.f.set(0, 0.32, 0);
        const r = Math.hypot(l.p.x, l.p.z) || 0.001;
        f.x += (-l.p.z / r) * 0.45 + (l.p.x / r) * (SWIRL_R - r) * 0.7 + Math.sin(t * 1.3 + i) * 0.12;
        f.z += (l.p.x / r) * 0.45 + (l.p.z / r) * (SWIRL_R - r) * 0.7;
        if (interactive) {
          ray.closestPointToPoint(l.p, tmp.closest);
          tmp.d.subVectors(l.p, tmp.closest);
          const dist = tmp.d.length();
          if (dist < PUSH_R && dist > 0.0001) f.addScaledVector(tmp.d, ((PUSH_R - dist) / dist) * 14);
        }
        l.v.addScaledVector(f, dt).multiplyScalar(Math.exp(-1.2 * dt));
        l.p.addScaledVector(l.v, dt);

        // Bounce off the planet.
        tmp.d.subVectors(l.p, tmp.c);
        const dist = tmp.d.length();
        if (dist < minR) {
          tmp.d.divideScalar(dist);
          l.p.copy(tmp.c).addScaledVector(tmp.d, minR);
          const vn = l.v.dot(tmp.d);
          if (vn < 0) l.v.addScaledVector(tmp.d, -1.6 * vn);
        }

        l.life += dt;
        if (l.p.y > TOP_Y || l.life > l.max) spawn(l, i, false);
      }
      const fade = smooth(l.life / 0.8) * smooth((l.max - l.life) / 1) * (stage.frozen ? 1 : smooth((TOP_Y - l.p.y) / 0.6));
      m.position.copy(l.p);
      m.quaternion.copy(state.camera.quaternion);
      m.rotateZ(Math.sin(t * l.spin + i) * 0.4);
      m.scale.setScalar(0.3 * fade * appear + 0.0001);
    });
  });

  return (
    <>
      {mats.map((mat, i) => (
        <mesh key={i} ref={(m) => { meshes.current[i] = m; }} geometry={geo} material={mat} renderOrder={2} />
      ))}
    </>
  );
}

// ---------- Finale: golden motes rising off the closed book under the stars ----------

const MOTES = 90;

function FinaleMotes() {
  const ref = useRef<THREE.Points>(null);
  const { geo, mat } = useMemo(() => {
    const geo = glowGeometry(MOTES);
    const color = geo.attributes.aColor as THREE.BufferAttribute;
    const size = geo.attributes.aSize as THREE.BufferAttribute;
    const tints = [linear("#ffd25e"), linear("#fff1c2"), linear("#ffb35c")];
    for (let i = 0; i < MOTES; i++) {
      const c = tints[i % 3];
      color.setXYZ(i, c[0], c[1], c[2]);
      size.setX(i, 0.5 + hash(i * 2.9) * 1.1);
    }
    return { geo, mat: glowPointsMaterial({ size: 0.16 }) };
  }, []);
  useEffect(() => () => {
    geo.dispose();
    mat.dispose();
  }, [geo, mat]);
  useFrame((state) => {
    const p = ref.current;
    if (!p) return;
    // Rising off the closed cover at the start of the page, and again at the end.
    const opening = stage.story < 4 ? (1 - coverOpen()) * smooth(introProgress(0.8, 1.5)) : 0;
    const k = Math.max(ramp(stage.story, 8.35, 8.75), opening);
    p.visible = k > 0.01 || stage.warm;
    if (!p.visible) return;
    mat.uniforms.uOpacity.value = k;
    mat.uniforms.uScale.value = 400 * state.viewport.dpr;
    const t = stage.frozen ? 2 : performance.now() / 1000;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const alpha = geo.attributes.aAlpha as THREE.BufferAttribute;
    for (let i = 0; i < MOTES; i++) {
      // Each mote rises on a loop of its own, spiralling out from the cover.
      const life = (t * (0.12 + hash(i) * 0.1) + hash(i * 3.7)) % 1;
      const a = hash(i * 5.1) * Math.PI * 2 + life * 3;
      const r = 0.4 + life * (1.2 + hash(i * 1.3) * 1.6);
      pos.setXYZ(i, Math.cos(a) * r, BOOK.y + 0.3 + life * 4.5, Math.sin(a) * r * 0.7 + BOOK.z);
      alpha.setX(i, Math.sin(life * Math.PI));
    }
    pos.needsUpdate = true;
    alpha.needsUpdate = true;
  });
  return <points ref={ref} geometry={geo} material={mat} frustumCulled={false} />;
}
