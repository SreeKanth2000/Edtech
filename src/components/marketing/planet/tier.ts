import { hasFinePointer, prefersReducedMotion } from "@/lib/motion";

/**
 * Device tiers (homepage spec §3.1):
 * - high:   desktop, ≥ 8 cores, mouse/trackpad, no reduced motion. Everything, DPR ≤ 1.75.
 * - medium: most phones and laptops. 4 objects, 6 bubbles with cheaper glass, DPR ≤ 1.5.
 * - low:    weak devices or no WebGL. Static illustration only.
 * The scene can also drop itself to low after a frame-rate check (see scene.tsx).
 * Reduced motion keeps high/medium visuals but frozen (see `frozen`).
 */
export type Tier = "high" | "medium" | "low";

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/** QA override: ?scene=high|medium|low forces a tier (and skips the frame-rate check). */
export function forcedTier(): Tier | null {
  const v = new URLSearchParams(window.location.search).get("scene");
  return v === "high" || v === "medium" || v === "low" ? v : null;
}

export function detectTier(): Tier {
  const forced = forcedTier();
  if (forced) return forced;
  if (!hasWebGL()) return "low";
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = nav.hardwareConcurrency || 4;
  const memory = nav.deviceMemory ?? 4; // GB; Chrome-only, rounded down
  const smallScreen = Math.min(window.innerWidth, window.screen.width) < 768;
  if (cores <= 2 || memory <= 2) return "low";
  if (cores >= 8 && !smallScreen && hasFinePointer() && !prefersReducedMotion()) return "high";
  return "medium";
}

/** Per-tier scene budget. */
export const TIER_BUDGET = {
  high: {
    objects: 6, bubbles: 10, transmission: true, dpr: 1.5, antialias: true, trees: 34, critters: 4, birds: 2, letters: 18, stars: 9, extras: true,
    starCount: 4500, galaxy: 7000, asteroids: 650,
    forest: { trees: 18, grass: 9000, fireflies: 220, leaves: 44, butterflies: 9, seeds: 70 },
  },
  medium: {
    objects: 4, bubbles: 6, transmission: false, dpr: 1.25, antialias: false, trees: 20, critters: 3, birds: 1, letters: 10, stars: 5, extras: false,
    starCount: 1800, galaxy: 2600, asteroids: 240,
    forest: { trees: 11, grass: 3200, fireflies: 100, leaves: 20, butterflies: 5, seeds: 30 },
  },
} as const;
