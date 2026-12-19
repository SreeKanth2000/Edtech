/**
 * The site's one motion system (docs/UI_REVIEW.md §1). Every GSAP animation
 * takes its curves, durations, staggers and springs from here, and the CSS
 * side uses the matching custom properties in globals.css (--ease-*, --dur-*),
 * so a hover in a dashboard and a scroll reveal on the homepage speak the
 * same language. Import gsap from here, not from "gsap", so the plugins and
 * named eases are always registered.
 */
import gsap from "gsap";
import { CustomEase } from "gsap/CustomEase";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";

/**
 * Curves, the same numbers as the CSS --ease-* tokens:
 * - out     things arriving or reacting to the user (UI default). Strong start, long settle.
 * - inOut   things already on screen moving to a new place (camera, wipes, panels).
 * - drawer  sheets, drawers and page covers (iOS-like).
 * - pop     playful arrivals with a small overshoot (badges, stickers, accent letters).
 * - story   long cinematic reveals (headlines, chapter cards): an expo-like glide.
 * Never ease-in for UI: it makes the start feel late.
 */
const CURVES = {
  out: "0.23,1,0.32,1",
  inOut: "0.77,0,0.175,1",
  drawer: "0.32,0.72,0,1",
  pop: "0.34,1.56,0.64,1",
  story: "0.16,1,0.3,1",
} as const;

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger, SplitText, MotionPathPlugin, CustomEase, useGSAP);
  for (const [name, bezier] of Object.entries(CURVES)) CustomEase.create(`m-${name}`, bezier);
}

export const EASE = {
  out: "m-out",
  inOut: "m-inOut",
  drawer: "m-drawer",
  pop: "m-pop",
  story: "m-story",
  /** Bigger, rubbery overshoot for celebrations only. */
  bounce: "back.out(1.7)",
} as const;

/** Seconds. press < micro < ui < panel < reveal < cinematic. UI stays under 0.3 s. */
export const DUR = {
  press: 0.14,
  micro: 0.18,
  fast: 0.24,
  panel: 0.4,
  base: 0.7,
  slow: 1.1,
} as const;

/** Between siblings: list items, words in a headline, cards in a grid. */
export const STAGGER = { item: 0.04, word: 0.06, card: 0.08 } as const;

/** Default reveal: rises 28 px into place once its top passes 85% of the viewport. */
export const REVEAL = { y: 28, start: "top 85%" } as const;

/**
 * Named springs for anything that follows the pointer or is thrown (magnetic
 * buttons, tilt cards, the cursor). Stiffness/damping/mass, like a physical
 * spring: it keeps its velocity when the target changes mid-flight.
 */
export const SPRING = {
  /** Cursor ring, magnetic pull: fast, no wobble. */
  snappy: { stiffness: 420, damping: 34, mass: 1 },
  /** Tilt and parallax cards: smooth, a hint of settle. */
  soft: { stiffness: 170, damping: 22, mass: 1 },
  /** Release of a squished or pulled thing: visible wobble. */
  wobbly: { stiffness: 220, damping: 11, mass: 1 },
} as const;

export type SpringConfig = { stiffness: number; damping: number; mass: number };

/**
 * A damped spring driving one number, ticking on gsap.ticker (so it shares a
 * frame with ScrollTrigger and Lenis). `set(target)` changes where it heads
 * without losing velocity; `onChange` receives every value. Sleeps when at rest.
 */
export function springValue(
  initial: number,
  config: SpringConfig,
  onChange: (value: number) => void,
): { set: (target: number) => void; jump: (value: number) => void; kill: () => void } {
  let value = initial;
  let target = initial;
  let velocity = 0;
  let running = false;
  const tick = (_t: number, deltaMs: number) => {
    // Fixed 1/120 s sub-steps keep stiff springs stable on slow frames.
    let dt = Math.min(deltaMs / 1000, 0.064);
    while (dt > 0) {
      const h = Math.min(dt, 1 / 120);
      const force = -config.stiffness * (value - target) - config.damping * velocity;
      velocity += (force / config.mass) * h;
      value += velocity * h;
      dt -= h;
    }
    if (Math.abs(velocity) < 0.01 && Math.abs(value - target) < 0.01) {
      value = target;
      velocity = 0;
      stop();
    }
    onChange(value);
  };
  const start = () => {
    if (!running) {
      running = true;
      gsap.ticker.add(tick);
    }
  };
  const stop = () => {
    if (running) {
      running = false;
      gsap.ticker.remove(tick);
    }
  };
  return {
    set: (t) => {
      target = t;
      start();
    },
    jump: (v) => {
      value = target = v;
      velocity = 0;
      onChange(v);
    },
    kill: stop,
  };
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** True for mouse/trackpad users (cursor effects, tilt, magnetic buttons). */
export function hasFinePointer(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

export { gsap, MotionPathPlugin, ScrollTrigger, SplitText, useGSAP };
