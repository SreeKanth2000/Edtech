"use client";

import { Environment, Lightformer } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, type RefObject } from "react";
import * as THREE from "three";
import { hasFinePointer } from "@/lib/motion";
import { intro } from "../site-status";
import { Bubbles } from "./bubbles";
import { CameraRig } from "./camera-rig";
import { Cosmos } from "./cosmos";
import { DiveClouds } from "./dive-clouds";
import { Creatures } from "./creatures";
import { FOREST_RANGE, ForestSet } from "./forest-set";
import { JourneyProps } from "./journey-props";
import { PaperObjects } from "./paper-objects";
import { Planet } from "./planet";
import { SkyDome, StoryLights } from "./sky-dome";
import { SpaceSet } from "./space-set";
import { Starfield } from "./starfield";
import { now, stage } from "./state";
import { StoryBook } from "./storybook";
import { ramp } from "./story";
import { TIER_BUDGET } from "./tier";

export type SceneProps = {
  tier: "high" | "medium";
  frozen: boolean;
  /** Render loop on/off (off screen or tab hidden → off). */
  active: boolean;
  /** Element whose pointer events drive the scene (the whole story). */
  eventSource: RefObject<HTMLElement | null>;
  onReady: () => void;
  onLowFrameRate: () => void;
  onSelectSubject: (subject: string) => void;
};

/**
 * The story's one 3D world (see story.ts): the planet on its storybook, the
 * subject solar system, and the forest book, far apart in one scene. Each
 * place renders only around its own chapters; the camera flies between them.
 * Loaded with next/dynamic (ssr: false), so three.js never blocks first paint.
 */
export default function PlanetScene({ tier, frozen, active, eventSource, onReady, onLowFrameRate, onSelectSubject }: SceneProps) {
  const budget = TIER_BUDGET[tier];
  stage.frozen = frozen;
  const interactive = !frozen;

  return (
    <Canvas
      dpr={[1, budget.dpr]}
      gl={{ antialias: budget.antialias, alpha: true, powerPreference: "high-performance" }}
      camera={{ fov: 35, position: [0, 0.6, 11], near: 0.1, far: 400 }}
      frameloop={active ? "always" : "never"}
      eventSource={eventSource as RefObject<HTMLElement>}
      eventPrefix="client"
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
    >
      <SkyDome />
      <StoryLights />
      {/* Bright, simple light panels to reflect in glass and planets: no HDR download. */}
      <Environment resolution={128} frames={1}>
        <Lightformer form="rect" intensity={3} color="#ffffff" position={[0, 5, -4]} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={2.5} color="#6fa8ff" position={[6, 0, 2]} rotation-y={-Math.PI / 2} scale={[8, 6, 1]} />
        <Lightformer form="rect" intensity={2} color="#ff8a7e" position={[-6, 1, 1]} rotation-y={Math.PI / 2} scale={[6, 4, 1]} />
        <Lightformer form="circle" intensity={2} color="#ffd25e" position={[0, -4, 3]} scale={3} />
      </Environment>

      {/* Chapter I (and home again in Chapter V): the planet on its storybook. The globe
          stays on through Chapter II, where it is the solar system's home planet. */}
      <Gate show={(s) => s < 3.62 || s > 7.15}>
        <Parallax frozen={frozen}>
          <Planet trees={budget.trees} critters={budget.critters} draggable={interactive && hasFinePointer()}>
            <JourneyProps />
          </Planet>
          {/* As the camera pulls back from the globe, the book and everything around it fold into it. */}
          <Gate show={(s) => s < 1.6 || s > 7.15}>
            <FoldAway extras={false}>
              <StoryBook letters={budget.letters} interactive={interactive} />
            </FoldAway>
            <Gate show={(s) => s < 1.6}>
              <FoldAway extras>
                <PaperObjects count={budget.objects} onSelect={onSelectSubject} interactive />
                <Bubbles count={budget.bubbles} transmission={budget.transmission} interactive={interactive} />
                <Cosmos stars={budget.stars} extras={budget.extras} interactive={interactive} />
                <Creatures flocks={budget.birds} interactive={interactive} />
              </FoldAway>
            </Gate>
          </Gate>
        </Parallax>
      </Gate>

      <Starfield count={budget.starCount} galaxy={budget.galaxy} />

      {/* Chapter II: among the stars, around the globe. */}
      <Gate show={(s) => s > 0.92 && s < 3.62}>
        <SpaceSet asteroids={budget.asteroids} onSelectSubject={onSelectSubject} />
      </Gate>

      {/* Chapters III and IV: the forest book, at dusk and then at dawn. */}
      <Gate show={(s) => s > FOREST_RANGE.from && s < FOREST_RANGE.to}>
        <ForestSet budget={budget.forest} interactive={interactive} />
      </Gate>

      <DiveClouds />
      <CameraRig />
      <Lifecycle onReady={onReady} onLowFrameRate={onLowFrameRate} frozen={frozen} />
    </Canvas>
  );
}

/** Shows its children only while the story position passes `show` (or during the shader warm-up). */
function Gate({ show, children }: { show: (s: number) => boolean; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    if (ref.current) ref.current.visible = stage.warm || show(stage.story);
  });
  return <group ref={ref}>{children}</group>;
}

/**
 * Scales Chapter I's surroundings in and out around the globe: the extras
 * spring out once the book has opened, and everything folds into the globe
 * as the camera pulls back into space (and unfolds again on the way home).
 */
function FoldAway({ extras, children }: { extras: boolean; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const s = stage.story;
    let k = s < 4 ? 1 - ramp(s, 1.0, 1.45) : ramp(s, 7.25, 7.8);
    if (extras) k *= stage.frozen ? (stage.cover > 0.3 ? 1 : 0) : ramp(stage.cover, 0.45, 0.95);
    g.scale.setScalar(Math.max(k, 0.0001));
    g.visible = k > 0.002 || stage.warm;
  });
  return <group ref={ref}>{children}</group>;
}

/** Chapter I: the planet world tilts up to 6° toward the pointer, eased. */
function Parallax({ children, frozen }: { children: React.ReactNode; frozen: boolean }) {
  const group = useRef<THREE.Group>(null);
  const max = THREE.MathUtils.degToRad(6);
  useFrame(({ pointer }, delta) => {
    if (!group.current || frozen) return;
    const k = 1 - Math.exp(-delta * 3);
    const on = stage.story < 1 ? 1 : 0;
    group.current.rotation.y += (pointer.x * max * on - group.current.rotation.y) * k;
    group.current.rotation.x += (-pointer.y * max * on - group.current.rotation.x) * k;
  });
  return <group ref={group}>{children}</group>;
}

/**
 * Ready signal after the first rendered frame; starts the intro (now, or when
 * the loader finishes); compiles every world's shaders once up front (so the
 * first flight never stutters); then a frame-rate check: if it averages under
 * 30 fps over 2 s (after a settling second), ask to fall back to the static image.
 */
function Lifecycle({ onReady, onLowFrameRate, frozen }: { onReady: () => void; onLowFrameRate: () => void; frozen: boolean }) {
  const frames = useRef(0);
  const sample = useRef({ start: 0, frames: 0, done: false });
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  useEffect(() => intro.on(() => (stage.introAt = now())), []);

  // If the GPU drops the context (driver reset, memory pressure), use the fallback.
  useEffect(() => {
    const canvas = gl.domElement;
    const lost = () => onLowFrameRate();
    canvas.addEventListener("webglcontextlost", lost);
    return () => canvas.removeEventListener("webglcontextlost", lost);
  }, [gl, onLowFrameRate]);

  useFrame(() => {
    frames.current += 1;
    if (frames.current === 2) {
      onReady();
      stage.warm = true; // every Gate opens for the next frame…
    } else if (frames.current === 3) {
      gl.compile(scene, camera); // …and this compiles everything it shows
      stage.warm = false;
    }
    const s = sample.current;
    if (s.done || frozen || document.hidden) return;
    const t = now();
    if (frames.current === 60) {
      s.start = t;
      s.frames = 0;
    } else if (frames.current > 60) {
      s.frames += 1;
      if (t - s.start >= 2) {
        s.done = true;
        if (s.frames / (t - s.start) < 30) onLowFrameRate();
      }
    }
  });
  return null;
}
