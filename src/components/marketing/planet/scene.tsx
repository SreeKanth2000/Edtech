"use client";

import { Environment, Lightformer } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, type RefObject } from "react";
import * as THREE from "three";
import { intro } from "../site-status";
import { Bubbles } from "./bubbles";
import { PaperObjects } from "./paper-objects";
import { JourneyProps } from "./journey-props";
import { Planet } from "./planet";
import { CameraRig } from "./camera-rig";
import { Cosmos } from "./cosmos";
import { Creatures } from "./creatures";
import { StoryBook } from "./storybook";
import { hasFinePointer } from "@/lib/motion";
import { now, stage } from "./state";
import { TIER_BUDGET } from "./tier";
import { SKY_BOTTOM, SKY_MID, SKY_TOP } from "./sky";

export type SceneProps = {
  tier: "high" | "medium";
  frozen: boolean;
  /** Render loop on/off (off screen or tab hidden → off). */
  active: boolean;
  /** Element whose pointer events drive the scene (the hero/journey wrapper). */
  eventSource: RefObject<HTMLElement | null>;
  onReady: () => void;
  onLowFrameRate: () => void;
  onSelectSubject: (subject: string) => void;
};

/** The paper planet scene. Loaded with next/dynamic (ssr: false), so three.js never blocks first paint. */
export default function PlanetScene({ tier, frozen, active, eventSource, onReady, onLowFrameRate, onSelectSubject }: SceneProps) {
  const budget = TIER_BUDGET[tier];
  stage.frozen = frozen;

  return (
    <Canvas
      dpr={[1, budget.dpr]}
      gl={{ antialias: budget.antialias, alpha: true, powerPreference: "high-performance" }}
      camera={{ fov: 35, position: [0, 0.6, 11], near: 0.1, far: 60 }}
      frameloop={active ? "always" : "never"}
      eventSource={eventSource as RefObject<HTMLElement>}
      eventPrefix="client"
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
    >
      <SkyBackground />
      <ambientLight intensity={0.55} />
      <directionalLight position={[-5, 6, 5]} intensity={2.2} color="#fff1d6" />
      <directionalLight position={[6, 1, 2]} intensity={0.9} color="#cfe3ff" />
      {/* Bright, simple light panels to reflect in the glass: no HDR download. */}
      <Environment resolution={128} frames={1}>
        <Lightformer form="rect" intensity={3} color="#ffffff" position={[0, 5, -4]} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={2.5} color="#6fa8ff" position={[6, 0, 2]} rotation-y={-Math.PI / 2} scale={[8, 6, 1]} />
        <Lightformer form="rect" intensity={2} color="#ff8a7e" position={[-6, 1, 1]} rotation-y={Math.PI / 2} scale={[6, 4, 1]} />
        <Lightformer form="circle" intensity={2} color="#ffd25e" position={[0, -4, 3]} scale={3} />
      </Environment>

      <Parallax frozen={frozen}>
        <Planet trees={budget.trees} critters={budget.critters} draggable={!frozen && hasFinePointer()}>
          <JourneyProps />
        </Planet>
        <StoryBook letters={budget.letters} interactive={!frozen} />
        <Cosmos stars={budget.stars} extras={budget.extras} interactive={!frozen} />
        <Creatures flocks={budget.birds} interactive={!frozen} />
        <PaperObjects count={budget.objects} onSelect={onSelectSubject} interactive />
        <Bubbles count={budget.bubbles} transmission={budget.transmission} interactive={!frozen} />
      </Parallax>

      <CameraRig />
      <Lifecycle onReady={onReady} onLowFrameRate={onLowFrameRate} frozen={frozen} />
    </Canvas>
  );
}

/**
 * The section gradient (warm white → light sky), painted as the scene background
 * so the glass bubbles have real colour to refract. Matches the CSS gradient
 * behind the static illustration, so the cross-fade is seamless.
 */
function SkyBackground() {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const c = document.createElement("canvas");
    c.width = 4;
    c.height = 256;
    const g = c.getContext("2d")!;
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, SKY_TOP);
    grad.addColorStop(0.55, SKY_MID);
    grad.addColorStop(1, SKY_BOTTOM);
    g.fillStyle = grad;
    g.fillRect(0, 0, 4, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    scene.background = tex;
    return () => {
      scene.background = null;
      tex.dispose();
    };
  }, [scene]);
  return null;
}

/** The whole scene tilts up to 6° toward the pointer, eased. */
function Parallax({ children, frozen }: { children: React.ReactNode; frozen: boolean }) {
  const group = useRef<THREE.Group>(null);
  const max = THREE.MathUtils.degToRad(6);
  useFrame(({ pointer }, delta) => {
    if (!group.current || frozen) return;
    const k = 1 - Math.exp(-delta * 3);
    group.current.rotation.y += (pointer.x * max - group.current.rotation.y) * k;
    group.current.rotation.x += (-pointer.y * max - group.current.rotation.x) * k;
  });
  return <group ref={group}>{children}</group>;
}

/**
 * Ready signal after the first rendered frame; starts the intro (now, or when
 * the loader finishes); then a frame-rate check: if it averages under 30 fps
 * over 2 s (after a settling second), ask to fall back to the static image.
 */
function Lifecycle({ onReady, onLowFrameRate, frozen }: { onReady: () => void; onLowFrameRate: () => void; frozen: boolean }) {
  const frames = useRef(0);
  const sample = useRef({ start: 0, frames: 0, done: false });
  const gl = useThree((s) => s.gl);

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
    if (frames.current === 2) onReady();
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
