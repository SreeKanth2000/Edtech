"use client";

import { useEffect } from "react";
import { gsap, prefersReducedMotion } from "@/lib/motion";

const COLORS = ["var(--brand)", "var(--accent)", "var(--coral)", "var(--mint)"];

/**
 * Click feedback (spec §13): a small burst of 4–6 paper triangles at the
 * click point on any element marked data-burst. Off for reduced motion.
 */
export function PaperBurst() {
  useEffect(() => {
    if (prefersReducedMotion()) return;

    const onClick = (e: MouseEvent) => {
      const target = (e.target as Element | null)?.closest("[data-burst]");
      if (!target || (e.clientX === 0 && e.clientY === 0)) return; // keyboard "clicks" have no point
      const count = gsap.utils.random(4, 6, 1);
      for (let i = 0; i < count; i++) {
        const piece = document.createElement("span");
        piece.setAttribute("aria-hidden", "true");
        Object.assign(piece.style, {
          position: "fixed",
          left: `${e.clientX}px`,
          top: `${e.clientY}px`,
          width: "10px",
          height: "10px",
          background: COLORS[i % COLORS.length],
          clipPath: "polygon(50% 0, 100% 100%, 0 100%)",
          pointerEvents: "none",
          zIndex: "120",
        });
        document.body.appendChild(piece);
        const angle = (i / count) * Math.PI * 2 + gsap.utils.random(-0.4, 0.4);
        const dist = gsap.utils.random(36, 64);
        gsap.fromTo(
          piece,
          { xPercent: -50, yPercent: -50, scale: 0.4, rotation: 0, opacity: 1 },
          {
            x: Math.cos(angle) * dist,
            y: Math.sin(angle) * dist + 12,
            rotation: gsap.utils.random(-240, 240),
            scale: 1,
            opacity: 0,
            duration: 0.7,
            ease: "power2.out",
            onComplete: () => piece.remove(),
          },
        );
      }
    };

    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return null;
}
