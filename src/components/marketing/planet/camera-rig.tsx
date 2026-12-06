"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { FOREST_C, SPACE_C, SPACE_K } from "./sky-dome";
import { planetPositions } from "./space-set";
import { coverOpen, introProgress, smooth, stage } from "./state";
import { clamp01, ramp, smoothstep } from "./story";

/** Chapter I: hero, then the three journey stops (homepage spec §4). stage.journey runs 0 → 3. */
const STOPS: [number, number, number][] = [
  [0, 0.6, 11], // hero
  [-3.4, -0.5, 6.8], // close, low, front-left
  [6.6, 1.4, 6.8], // mid distance, orbiting to the right
  [0.4, 6.2, 12.8], // pulled back and up: planet in full view
];
const act1Curve = new THREE.CatmullRomCurve3(STOPS.map((p) => new THREE.Vector3(...p)), false, "centripetal");

type Pose = { pos: THREE.Vector3; target: THREE.Vector3; offX: number; offY: number };
const newPose = (): Pose => ({ pos: new THREE.Vector3(), target: new THREE.Vector3(), offX: 0, offY: 0 });

/** The opening shot: close over the closed storybook's cover (the book slides to centre when closed). */
const COVER_TARGET = new THREE.Vector3(0, -2.25, 0.2);
const COVER_POS = new THREE.Vector3(0, 2.15, 4.3);
const coverPose = newPose();

/** 1 while the camera is on the cover, 0 once the book is open and the hero is in place. */
export function onCover(): number {
  return 1 - (stage.frozen ? coverOpen() : ramp(stage.cover, 0.12, 1));
}

/** Each world's camera move, f = 0..1 through its chapter. offX/offY are fractions of the screen. */
const ACTS: { from: number; to: number; pose: (f: number, out: Pose, phone: boolean) => void }[] = [
  {
    from: 0,
    to: 1,
    pose: (_f, out, phone) => {
      const j = THREE.MathUtils.clamp(stage.journey, 0, STOPS.length - 1);
      const seg = Math.min(Math.floor(j), STOPS.length - 2);
      act1Curve.getPoint((seg + smooth(j - seg)) / (STOPS.length - 1), out.pos);
      out.target.set(0, 0, 0);
      out.offX = phone ? 0 : -0.15;
      out.offY = phone ? THREE.MathUtils.lerp(-0.25, 0.1, Math.min(j, 1)) : 0;
      // The page opens on the book's cover; scrolling opens it and the camera rises to the hero.
      const w = onCover();
      if (w > 0) {
        coverPose.pos.copy(COVER_POS);
        coverPose.target.copy(COVER_TARGET);
        const e = w * w * (3 - 2 * w);
        out.pos.lerp(coverPose.pos, e);
        out.target.lerp(coverPose.target, e);
        out.offX *= 1 - e;
        out.offY *= 1 - e;
      }
    },
  },
  {
    // Chapter II: a slow arc around the subject planets, the sun of knowledge at the centre.
    from: 1.88,
    to: 3.1,
    pose: (f, out, phone) => {
      const a = -0.55 + f * 0.95;
      const k = SPACE_K;
      out.pos.set(SPACE_C.x + Math.sin(a) * 26 * k, SPACE_C.y + (9 - f * 2.5) * k, SPACE_C.z + Math.cos(a) * 26 * k);
      out.target.set(SPACE_C.x, SPACE_C.y - k, SPACE_C.z);
      out.offX = phone ? 0 : -0.2;
      out.offY = phone ? 0.24 : 0; // phones: the system rides in the top half, above the heading
    },
  },
  {
    // Chapter III: walking down the gutter of the forest book, between its two pages.
    from: 3.92,
    to: 5.22,
    pose: (f, out) => {
      const z = 10 - f * 17;
      const x = Math.sin(f * 3) * 1.2;
      out.pos.set(FOREST_C.x + x, FOREST_C.y + 1.9 + Math.sin(f * 40) * 0.03, FOREST_C.z + z);
      out.target.set(FOREST_C.x + x * 0.3 + Math.sin(f * 3 + 0.9) * 1.4, FOREST_C.y + 1.6, FOREST_C.z + z - 7);
      out.offX = 0;
      out.offY = 0;
    },
  },
  {
    // Chapter IV: above the canopy at sunrise; the forest turns out to live inside a book.
    from: 5.78,
    to: 7.22,
    pose: (f, out) => {
      // Reveal the book from above first, then look up into the sunrise so the text reads on sky.
      const up = smoothstep((f - 0.12) / 0.4);
      out.pos.set(FOREST_C.x - 10 + f * 13, FOREST_C.y + 15 - up * 5 + f * 2, FOREST_C.z + 22 - f * 3);
      out.target.set(FOREST_C.x - 1 + f * 2, FOREST_C.y + 0.5 + up * 9.5, FOREST_C.z - 6 - up * 14);
      out.offX = 0;
      out.offY = 0;
    },
  },
  {
    // Chapter V: home to the first book, which closes under the stars.
    from: 7.78,
    to: 9,
    pose: (f, out) => {
      out.pos.set(0, 2.2 - f * 0.9, 12.5 - f * 3);
      out.target.set(0, -3.2, 0);
      out.offX = 0;
      out.offY = 0.16;
    },
  },
];

/** The arc each flight bends along (added to the straight line's midpoint). */
const LIFTS = [new THREE.Vector3(0, 6, 16), new THREE.Vector3(16, 22, 12), new THREE.Vector3(0, 5, 8), new THREE.Vector3(-6, 24, 20)];

const A = newPose();
const B = newPose();
const ctrl = new THREE.Vector3();
const tangent = new THREE.Vector3();
const ahead = new THREE.Vector3();
const back = new THREE.Vector3();
const dirA = new THREE.Vector3();
const dirB = new THREE.Vector3();
const HIGH = new THREE.Vector3();

/** Chapter II → III: where the camera passes through the clouds and the forest takes over. */
const DIVE_SWAP = 0.6;
const GLOBE_SKIM = 1.6 * 1.3; // just above the globe (PLANET_RADIUS): the clouds cover the rest

/** 0..1 through the Chapter II → III dive. */
export function diveT(s: number): number {
  return clamp01((s - ACTS[1].to) / (ACTS[2].from - ACTS[1].to));
}

/** 0..1: how thick the cloud layer in front of the camera is during the dive (0 with reduced motion). */
export function diveCloud(s: number): number {
  if (stage.frozen || s < ACTS[1].to || s > ACTS[2].from) return 0;
  const t = diveT(s);
  return Math.min(smoothstep((t - 0.3) / 0.22), 1 - smoothstep((t - 0.66) / 0.22));
}

/**
 * Chapter II → III: back into our own globe. The camera turns from the sun to
 * the home planet and dives at it (distance shrinking geometrically, so the
 * speed feels constant, like a real zoom), plunges into a cloud layer at its
 * surface, and comes out of the clouds descending over the forest.
 */
function diveIn(s: number, prev: Pose, next: Pose, out: Pose, cut: boolean) {
  let t = diveT(s);
  if (cut) t = t < 0.5 ? 0 : 1;
  if (t < DIVE_SWAP) {
    const a = t / DIVE_SWAP;
    const e = a * a * (3 - 2 * a);
    const d0 = prev.pos.length();
    dirA.copy(prev.pos).normalize();
    dirB.copy(dirA).add(HIGH.set(0, 0.7, 0)).normalize(); // come down onto the land from above
    out.pos.copy(dirA).lerp(dirB, e).normalize().multiplyScalar(d0 * Math.pow(GLOBE_SKIM / d0, e));
    out.target.copy(prev.target).lerp(HIGH.set(0, 0, 0), smoothstep(a / 0.45));
    out.offX = THREE.MathUtils.lerp(prev.offX, 0, e);
    out.offY = THREE.MathUtils.lerp(prev.offY, 0, e);
    return;
  }
  // Out of the clouds, high over the forest, sinking down to the path.
  const b = (t - DIVE_SWAP) / (1 - DIVE_SWAP);
  const e = 1 - Math.pow(1 - b, 3);
  HIGH.set(FOREST_C.x, FOREST_C.y + 34, FOREST_C.z + 30);
  out.pos.copy(HIGH).lerp(next.pos, e);
  out.target.set(FOREST_C.x, FOREST_C.y, FOREST_C.z - 2).lerp(next.target, smoothstep(b));
  out.offX = 0;
  out.offY = 0;
}

/**
 * Chapter I → II: no flight, a slow pull back. The camera backs straight away
 * from the globe (still looking at it) while it shrinks to one planet among
 * many, then eases round until the sun sits at the centre of the view.
 */
function zoomOut(s: number, prev: Pose, next: Pose, out: Pose, cut: boolean) {
  const raw = clamp01((s - ACTS[0].to) / (ACTS[1].from - ACTS[0].to));
  // A long ease-in-out: the start is barely a drift, like a real camera dolly.
  let t = raw * raw * raw * (raw * (raw * 6 - 15) + 10);
  if (cut) t = t < 0.5 ? 0 : 1;
  back.subVectors(prev.pos, prev.target).normalize();
  ctrl.copy(prev.pos).addScaledVector(back, 30);
  const u = 1 - t;
  out.pos.copy(prev.pos).multiplyScalar(u * u).addScaledVector(ctrl, 2 * u * t).addScaledVector(next.pos, t * t);
  // Keep the globe centred for the first part, then turn to the sun.
  out.target.lerpVectors(prev.target, next.target, smoothstep((t - 0.25) / 0.7));
  out.offX = THREE.MathUtils.lerp(prev.offX, next.offX, t);
  out.offY = THREE.MathUtils.lerp(prev.offY, next.offY, t);
}

/**
 * The camera at story position s. Inside a chapter it follows that world's
 * move; between chapters it flies a curved path from one world to the next,
 * looking a little ahead along the path mid-flight.
 */
export function poseAt(s: number, out: Pose, phone: boolean, cut = false): Pose {
  for (let i = 0; i < ACTS.length; i++) {
    const act = ACTS[i];
    if (s <= act.to || i === ACTS.length - 1) {
      if (s >= act.from || i === 0) {
        act.pose(clamp01((s - act.from) / (act.to - act.from)), out, phone);
        return out;
      }
      // Flying from the previous act to this one.
      const prev = ACTS[i - 1];
      if (i === 1 || i === 2) {
        prev.pose(1, A, phone);
        act.pose(0, B, phone);
        (i === 1 ? zoomOut : diveIn)(s, A, B, out, cut);
        return out;
      }
      let t = smoothstep((s - prev.to) / (act.from - prev.to));
      if (cut) t = t < 0.5 ? 0 : 1;
      prev.pose(1, A, phone);
      act.pose(0, B, phone);
      ctrl.addVectors(A.pos, B.pos).multiplyScalar(0.5).add(LIFTS[i - 1]);
      const u = 1 - t;
      out.pos.copy(A.pos).multiplyScalar(u * u).addScaledVector(ctrl, 2 * u * t).addScaledVector(B.pos, t * t);
      tangent.copy(ctrl).sub(A.pos).multiplyScalar(2 * u).addScaledVector(B.pos.clone().sub(ctrl), 2 * t).normalize();
      ahead.copy(out.pos).addScaledVector(tangent, 14);
      out.target.lerpVectors(A.target, B.target, t).lerp(ahead, Math.sin(Math.PI * t) * 0.55);
      out.offX = THREE.MathUtils.lerp(A.offX, B.offX, t);
      out.offY = THREE.MathUtils.lerp(A.offY, B.offY, t);
      return out;
    }
  }
  return out;
}

export function CameraRig() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const pose = useMemo(newPose, []);
  const tmp = useMemo(
    () => ({ focus: new THREE.Vector3(), aim: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), pointer: new THREE.Vector2(), focusW: 0 }),
    [],
  );

  useFrame(({ pointer }, delta) => {
    const { width: w, height: h } = size;
    const phone = w < 768;
    const s = stage.story;
    poseAt(s, pose, phone, stage.frozen);

    // Chapter I only: the first-visit entrance swoops down onto the opening book.
    const act1 = 1 - smoothstep((s - 1) / 0.25);
    const entrance = act1 * (1 - smoothstep(introProgress(0, 2.4)));
    pose.pos.addScaledVector(new THREE.Vector3(0, 7, 6), entrance * entrance);
    pose.target.y -= 2.6 * entrance;

    // Subjects: lean toward the hovered subject's planet.
    const want = s > 1.6 && s < 3.4 && stage.focusSubject >= 0 ? 1 : 0;
    tmp.focusW += (want - tmp.focusW) * (1 - Math.exp(-delta * 3));
    if (stage.focusSubject >= 0) tmp.focus.copy(planetPositions[stage.focusSubject] ?? SPACE_C);
    pose.target.lerp(tmp.focus, tmp.focusW * 0.3);

    // Narrow screens: pull back along the view so the subject stays in frame.
    const halfWidthTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (w / h);
    const fit = Math.max(1, 2.5 / (halfWidthTan * 11));
    camera.position.copy(pose.target).add(pose.pos.clone().sub(pose.target).multiplyScalar(fit));
    // Chapter I's framing is relative to the planet (blended out as the camera pulls back, and on the cover).
    const planetFrame = act1 * (1 - onCover());
    if (planetFrame > 0) camera.position.lerp(tmp.aim.copy(pose.pos).multiplyScalar(fit), planetFrame);

    // Gentle pointer parallax outside Chapter I (which tilts the planet itself).
    if (!stage.frozen) {
      tmp.pointer.lerp(pointer, 1 - Math.exp(-delta * 2.5));
      camera.getWorldDirection(tmp.aim);
      tmp.right.crossVectors(tmp.aim, camera.up).normalize();
      tmp.up.crossVectors(tmp.right, tmp.aim).normalize();
      const k = 1 - act1;
      camera.position.addScaledVector(tmp.right, tmp.pointer.x * 0.45 * k).addScaledVector(tmp.up, tmp.pointer.y * 0.25 * k);
    }
    camera.lookAt(pose.target);
    camera.setViewOffset(w, h, pose.offX * w, pose.offY * h, w, h);
  });

  return null;
}
