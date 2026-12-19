"use client";

import { useRef } from "react";
import { gsap, hasFinePointer, SPRING, springValue, useGSAP, type SpringConfig } from "@/lib/motion";

type Setter = (value: number) => void;
import { bootFlags } from "./site-status";

const RADIUS = 80; // px around the element where the pull starts
const PULL = 0.3; // element follows 30% of the pointer offset
const LABEL_EXTRA = 0.15; // its label moves 15% more

/**
 * Magnetic pull (spec §13). Wrap a button or link; mark its inner label with
 * data-magnetic-label so the label moves a little further than the button.
 * Mouse/trackpad only; off for reduced motion.
 */
export function Magnetic({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const root = useRef<HTMLSpanElement>(null);

  useGSAP(
    () => {
      const el = root.current;
      if (!el || !hasFinePointer() || !bootFlags().motionOk) return;
      const label = el.querySelector<HTMLElement>("[data-magnetic-label]");

      // Springs, not tweens: the pull keeps its momentum when the pointer changes
      // direction, and letting go snaps back with a small wobble (SPRING.wobbly).
      let spring: SpringConfig = SPRING.snappy;
      const setX = gsap.quickSetter(el, "x", "px") as Setter;
      const setY = gsap.quickSetter(el, "y", "px") as Setter;
      const setLX = label ? (gsap.quickSetter(label, "x", "px") as Setter) : () => {};
      const setLY = label ? (gsap.quickSetter(label, "y", "px") as Setter) : () => {};
      const sx = springValue(0, { get stiffness() { return spring.stiffness; }, get damping() { return spring.damping; }, mass: 1 }, setX);
      const sy = springValue(0, { get stiffness() { return spring.stiffness; }, get damping() { return spring.damping; }, mass: 1 }, setY);
      const lx = springValue(0, SPRING.snappy, setLX);
      const ly = springValue(0, SPRING.snappy, setLY);
      const toX = (v: number) => sx.set(v);
      const toY = (v: number) => sy.set(v);
      const lX = (v: number) => lx.set(v);
      const lY = (v: number) => ly.set(v);
      let engaged = false;

      const release = () => {
        if (!engaged) return;
        engaged = false;
        spring = SPRING.wobbly;
        toX(0);
        toY(0);
        lX(0);
        lY(0);
      };

      const onMove = (e: PointerEvent) => {
        // Measure without our own offset so the pull area doesn't drift with the element.
        const r = el.getBoundingClientRect();
        const ox = Number(gsap.getProperty(el, "x"));
        const oy = Number(gsap.getProperty(el, "y"));
        const left = r.left - ox;
        const top = r.top - oy;
        const dx = e.clientX - (left + r.width / 2);
        const dy = e.clientY - (top + r.height / 2);
        const outsideX = Math.max(left - e.clientX, 0, e.clientX - (left + r.width));
        const outsideY = Math.max(top - e.clientY, 0, e.clientY - (top + r.height));
        if (Math.hypot(outsideX, outsideY) > RADIUS) return release();
        engaged = true;
        spring = SPRING.snappy;
        toX(dx * PULL);
        toY(dy * PULL);
        lX(dx * LABEL_EXTRA);
        lY(dy * LABEL_EXTRA);
      };

      window.addEventListener("pointermove", onMove, { passive: true });
      document.documentElement.addEventListener("pointerleave", release);
      return () => {
        [sx, sy, lx, ly].forEach((s) => s.kill());
        window.removeEventListener("pointermove", onMove);
        document.documentElement.removeEventListener("pointerleave", release);
      };
    },
    { scope: root },
  );

  return (
    <span ref={root} className={`inline-flex will-change-transform ${className}`}>
      {children}
    </span>
  );
}
