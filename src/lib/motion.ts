/**
 * The marketing site's motion language (homepage spec, section 0), and the one
 * place GSAP plugins are registered. Import gsap from here, not from "gsap",
 * so the plugins are always available. Marketing pages only: the app areas
 * (dashboards, login) don't use this.
 */
import gsap from "gsap";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger, SplitText, MotionPathPlugin, useGSAP);
}

export const EASE = {
  /** Things arriving (text, cards). */
  out: "power3.out",
  /** Camera moves, wipes. */
  inOut: "power2.inOut",
  /** Playful pops (badges, icons, paper unfolds). */
  bounce: "back.out(1.6)",
} as const;

export const DUR = { fast: 0.25, base: 0.6, slow: 1.1 } as const;

export const STAGGER = { word: 0.06, card: 0.1 } as const;

/** Default reveal: rises 32 px into place once its top passes 85% of the viewport. */
export const REVEAL = { y: 32, start: "top 85%" } as const;

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** True for mouse/trackpad users (cursor effects, tilt, magnetic buttons). */
export function hasFinePointer(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

export { gsap, MotionPathPlugin, ScrollTrigger, SplitText, useGSAP };
