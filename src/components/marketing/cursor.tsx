"use client";

import { useRef } from "react";
import { DUR, EASE, gsap, hasFinePointer, useGSAP } from "@/lib/motion";
import { bootFlags } from "./site-status";

type Mode = "default" | "link" | "canvas" | "text" | "hidden";

const INTERACTIVE = "a, button, [role=button], [data-cursor=link], label[for], summary";
const TEXT_INPUT = "input, textarea, select, [contenteditable=true]";

/**
 * Custom cursor (spec §13): an 8 px ink dot plus a 36 px ring that trails it.
 * Over links and buttons the ring grows to 64 px with a light brand fill; over
 * the 3D scene it becomes a dashed "drag" ring; over text inputs the native
 * cursor returns. Mouse/trackpad only, never on touch, off for reduced motion.
 */
export function Cursor() {
  const dot = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    if (!hasFinePointer() || !bootFlags().motionOk) return;
    const html = document.documentElement;
    html.classList.add("has-custom-cursor");

    const pos = { x: -100, y: -100 };
    const ringPos = { x: -100, y: -100 };
    let mode: Mode = "hidden";

    gsap.set([dot.current, ring.current], { xPercent: -50, yPercent: -50, opacity: 0 });
    const dotX = gsap.quickSetter(dot.current, "x", "px");
    const dotY = gsap.quickSetter(dot.current, "y", "px");
    const ringX = gsap.quickSetter(ring.current, "x", "px");
    const ringY = gsap.quickSetter(ring.current, "y", "px");

    // Ring trails the dot (lerp 0.18 per 60 fps frame, made frame-rate independent).
    const tick = (_t: number, deltaMs: number) => {
      const k = 1 - Math.pow(1 - 0.18, deltaMs / 16.67);
      ringPos.x += (pos.x - ringPos.x) * k;
      ringPos.y += (pos.y - ringPos.y) * k;
      ringX(ringPos.x);
      ringY(ringPos.y);
    };
    gsap.ticker.add(tick);

    const setMode = (next: Mode) => {
      if (next === mode) return;
      mode = next;
      const show = next !== "hidden" && next !== "text";
      gsap.to([dot.current, ring.current], { opacity: show ? 1 : 0, duration: DUR.fast });
      gsap.to(ring.current, {
        width: next === "link" ? 64 : next === "canvas" ? 52 : 36,
        height: next === "link" ? 64 : next === "canvas" ? 52 : 36,
        backgroundColor: next === "link" ? "color-mix(in oklab, var(--brand) 12%, transparent)" : "rgba(0,0,0,0)",
        borderStyle: next === "canvas" ? "dashed" : "solid",
        duration: DUR.fast,
        ease: EASE.out,
      });
      gsap.to(dot.current, { scale: next === "link" ? 0.5 : 1, duration: DUR.fast });
    };

    const modeFor = (el: Element | null): Mode => {
      if (!el) return "default";
      if (el.closest(TEXT_INPUT)) return "text";
      if (el.closest(INTERACTIVE)) return "link";
      if (el.closest("[data-cursor=canvas]")) return "canvas";
      return "default";
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      pos.x = e.clientX;
      pos.y = e.clientY;
      dotX(pos.x);
      dotY(pos.y);
      if (mode === "hidden") {
        ringPos.x = pos.x;
        ringPos.y = pos.y;
      }
      setMode(modeFor(e.target as Element));
    };
    const onLeave = () => setMode("hidden");
    const onDown = () => gsap.to(ring.current, { scale: 0.8, duration: 0.12 });
    const onUp = () => gsap.to(ring.current, { scale: 1, duration: DUR.fast, ease: EASE.bounce });

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);

    return () => {
      html.classList.remove("has-custom-cursor");
      gsap.ticker.remove(tick);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  });

  return (
    <div aria-hidden className="custom-cursor pointer-events-none fixed inset-0 z-[110]">
      <div ref={ring} className="fixed top-0 left-0 size-9 rounded-full border-[1.5px] border-ink/70" />
      <div ref={dot} className="fixed top-0 left-0 size-2 rounded-full bg-ink" />
    </div>
  );
}
