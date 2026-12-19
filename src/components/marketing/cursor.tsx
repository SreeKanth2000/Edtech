"use client";

import { useRef } from "react";
import { DUR, EASE, gsap, hasFinePointer, SPRING, springValue, useGSAP } from "@/lib/motion";

type Setter = (value: number) => void;
import { bootFlags } from "./site-status";

type Mode = "default" | "link" | "label" | "text" | "hidden";

const INTERACTIVE = "a, button, [role=button], [data-cursor=link], label[for], summary";
const TEXT_INPUT = "input, textarea, select, [contenteditable=true]";

/**
 * Custom cursor: an ink dot plus a ring that follows it on a spring (it keeps
 * its momentum, so fast flicks overshoot a touch and settle). States are
 * transform and opacity only:
 * - links and buttons: the ring swells and tints, the dot shrinks to a point;
 * - anything with data-cursor-label="Drag" (or "Open", "Play", …): the ring
 *   becomes a filled bubble with that word in it. The 3D scene uses "Drag";
 * - text inputs: the native caret returns.
 * Pressing squashes the ring; releasing springs it back. Mouse/trackpad only,
 * never on touch, off for reduced motion.
 */
export function Cursor() {
  const dot = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLSpanElement>(null);

  useGSAP(() => {
    if (!hasFinePointer() || !bootFlags().motionOk) return;
    const html = document.documentElement;
    html.classList.add("has-custom-cursor");

    let mode: Mode = "hidden";
    let label = "";
    let x = -100;
    let y = -100;

    gsap.set([dot.current, ring.current, bubble.current], { xPercent: -50, yPercent: -50, opacity: 0 });
    gsap.set(bubble.current, { scale: 0.4 });
    const dotX = gsap.quickSetter(dot.current, "x", "px") as Setter;
    const dotY = gsap.quickSetter(dot.current, "y", "px") as Setter;
    const ringX = gsap.quickSetter([ring.current, bubble.current], "x", "px") as Setter;
    const ringY = gsap.quickSetter([ring.current, bubble.current], "y", "px") as Setter;
    const sx = springValue(x, SPRING.snappy, ringX);
    const sy = springValue(y, SPRING.snappy, ringY);

    const setMode = (next: Mode, nextLabel = "") => {
      if (next === mode && nextLabel === label) return;
      mode = next;
      label = nextLabel;
      const show = next !== "hidden" && next !== "text";
      if (word.current && nextLabel) word.current.textContent = nextLabel;
      gsap.to(dot.current, {
        opacity: show && next !== "label" ? 1 : 0,
        scale: next === "link" ? 0.4 : 1,
        duration: DUR.micro,
        ease: EASE.out,
        overwrite: "auto",
      });
      gsap.to(ring.current, {
        opacity: show && next !== "label" ? 1 : 0,
        scale: next === "link" ? 1.7 : 1,
        duration: DUR.fast,
        ease: EASE.out,
        overwrite: "auto",
      });
      ring.current?.toggleAttribute("data-active", next === "link");
      gsap.to(bubble.current, {
        opacity: next === "label" ? 1 : 0,
        scale: next === "label" ? 1 : 0.4,
        duration: next === "label" ? DUR.panel : DUR.micro,
        ease: next === "label" ? EASE.pop : EASE.out,
        overwrite: "auto",
      });
    };

    const modeFor = (el: Element | null): [Mode, string?] => {
      if (!el) return ["default"];
      if (el.closest(TEXT_INPUT)) return ["text"];
      // Set by things that are not DOM elements, like the 3D planet ("Spin").
      const hint = document.documentElement.dataset.cursorHint;
      // Only over open sky in the opening chapter, never over text or cards (the planet sits behind them).
      if (hint && !el.closest(INTERACTIVE) && el.closest("[data-seg=\"0\"]") && !el.closest("p, h1, h2, h3, li, [data-stop]")) {
        return ["label", hint];
      }
      const labelled = el.closest<HTMLElement>("[data-cursor-label]");
      const interactive = el.closest(INTERACTIVE);
      // A labelled area wins unless a real control sits inside it.
      if (labelled && (!interactive || interactive.contains(labelled))) {
        return ["label", labelled.dataset.cursorLabel];
      }
      if (interactive) return ["link"];
      return ["default"];
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      x = e.clientX;
      y = e.clientY;
      dotX(x);
      dotY(y);
      if (mode === "hidden") {
        sx.jump(x);
        sy.jump(y);
      } else {
        sx.set(x);
        sy.set(y);
      }
      const [m, l] = modeFor(e.target as Element);
      setMode(m, l);
    };
    const onLeave = () => setMode("hidden");
    const onDown = () =>
      gsap.to([ring.current, bubble.current], { scaleX: "*=1.12", scaleY: "*=0.82", duration: DUR.press, ease: EASE.out, overwrite: "auto" });
    const onUp = () => {
      const base = mode === "link" ? 1.7 : 1;
      gsap.to(ring.current, { scale: base, duration: 0.5, ease: "elastic.out(1, 0.45)", overwrite: "auto" });
      gsap.to(bubble.current, { scale: mode === "label" ? 1 : 0.4, duration: 0.5, ease: "elastic.out(1, 0.45)", overwrite: "auto" });
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    html.addEventListener("pointerleave", onLeave);

    return () => {
      html.classList.remove("has-custom-cursor");
      sx.kill();
      sy.kill();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      html.removeEventListener("pointerleave", onLeave);
    };
  });

  return (
    <div aria-hidden className="custom-cursor pointer-events-none fixed inset-0 z-[110]">
      <div
        ref={ring}
        className="fixed top-0 left-0 size-9 rounded-full border-[1.5px] border-ink/70 transition-[background-color,border-color] duration-[var(--dur-ui)] data-[active]:border-brand-strong/50 data-[active]:bg-brand/12"
      />
      <div
        ref={bubble}
        className="fixed top-0 left-0 grid size-[84px] place-items-center rounded-full bg-ink text-bg shadow-[0_12px_30px_-12px_rgba(27,35,64,0.6)]"
      >
        <span ref={word} className="font-display text-sm font-semibold tracking-wide">
          Drag
        </span>
      </div>
      <div ref={dot} className="fixed top-0 left-0 size-2 rounded-full bg-ink" />
    </div>
  );
}
