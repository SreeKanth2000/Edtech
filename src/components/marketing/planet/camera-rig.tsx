"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { smooth, stage } from "./state";

/**
 * Camera path: hero, then the three journey stops (homepage spec §4).
 * stage.journey runs 0 (hero) → 1 (Classes 1–5) → 2 (6–8) → 3 (9–12).
 */
const STOPS: [number, number, number][] = [
  [0, 0.6, 11], // hero
  [-3.4, -0.5, 6.8], // close, low, front-left
  [6.6, 1.4, 6.8], // mid distance, orbiting to the right
  [0.4, 6.2, 12.8], // pulled back and up: planet in full view
];

export function CameraRig() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const curve = useMemo(() => new THREE.CatmullRomCurve3(STOPS.map((p) => new THREE.Vector3(...p)), false, "centripetal"), []);
  const target = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    const { width: w, height: h } = size;
    const aspect = w / h;
    const phone = w < 768;

    // Ease inside each segment so the camera settles at every stop.
    const j = THREE.MathUtils.clamp(stage.journey, 0, STOPS.length - 1);
    const seg = Math.min(Math.floor(j), STOPS.length - 2);
    const t = (seg + smooth(j - seg)) / (STOPS.length - 1);
    curve.getPoint(t, camera.position);

    // Narrow screens: pull back so the planet is about 65% of the width.
    const halfWidthTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect;
    const fit = Math.max(1, 2.5 / (halfWidthTan * 11));
    camera.position.multiplyScalar(fit);
    camera.lookAt(target);

    // Framing: desktop puts the planet ~65% across (clear of the text on the left);
    // phones put it below the text in the hero, then above the bottom cards in the journey.
    const inJourney = Math.min(j, 1);
    const offX = phone ? 0 : -0.15 * w;
    const offY = phone ? THREE.MathUtils.lerp(-0.25 * h, 0.1 * h, inJourney) : 0;
    camera.setViewOffset(w, h, offX, offY, w, h);
  });

  return null;
}
