"use client";

import { useRef } from "react";
import { gsap, hasFinePointer, useGSAP } from "@/lib/motion";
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

      const toX = gsap.quickTo(el, "x", { duration: 0.35, ease: "power3.out" });
      const toY = gsap.quickTo(el, "y", { duration: 0.35, ease: "power3.out" });
      const lX = label ? gsap.quickTo(label, "x", { duration: 0.35, ease: "power3.out" }) : null;
      const lY = label ? gsap.quickTo(label, "y", { duration: 0.35, ease: "power3.out" }) : null;
      let engaged = false;

      const release = () => {
        if (!engaged) return;
        engaged = false;
        gsap.to(el, { x: 0, y: 0, duration: 0.6, ease: "elastic.out(1, 0.4)", overwrite: true });
        if (label) gsap.to(label, { x: 0, y: 0, duration: 0.6, ease: "elastic.out(1, 0.4)", overwrite: true });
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
        toX(dx * PULL);
        toY(dy * PULL);
        lX?.(dx * LABEL_EXTRA);
        lY?.(dy * LABEL_EXTRA);
      };

      window.addEventListener("pointermove", onMove, { passive: true });
      document.documentElement.addEventListener("pointerleave", release);
      return () => {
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
