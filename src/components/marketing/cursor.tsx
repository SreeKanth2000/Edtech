"use client";

import { useRef } from "react";
import { DUR, EASE, gsap, hasFinePointer, SPRING, springValue, useGSAP } from "@/lib/motion";

type Setter = (value: number) => void;
import { bootFlags } from "./site-status";

type Mode = "default" | "link" | "button" | "label" | "text" | "hidden";

const INTERACTIVE = "a, button, [role=button], [role=tab], [data-cursor=link], label[for], summary, input[type=checkbox], input[type=radio], input[type=submit]";
const BUTTONS = "button, [role=button], [role=tab], summary, input[type=checkbox], input[type=radio], input[type=submit]";
/** Pages that own the full custom cursor (the native one is hidden there): the light marketing site. */
const FULL = '[data-theme="light"]';
const TEXT_INPUT = "input, textarea, select, [contenteditable=true]";

/**
 * Custom cursor, on every page (mounted once in the root layout): an ink dot plus a ring that
 * follows it on a spring (it keeps its momentum, so fast flicks overshoot a touch and settle).
 * States are transform and opacity only:
 * - links: the ring swells and tints, the dot shrinks to a point;
 * - buttons, tabs, toggles: the ring swells less and fills, so a control reads as pressable;
 * - anything with data-cursor-label="View" (or "Play", "Drag", "Open"), and anything draggable:
 *   the ring becomes a filled bubble with that word in it;
 * - text inputs: the native caret returns.
 * On the marketing site the native pointer is hidden and the dot replaces it. In the app (dashboards,
 * auth, Brain Arena) the native pointer stays for precision and the ring is a companion that only
 * appears over something you can act on. Pressing squashes the ring; releasing springs it back.
 * Mouse/trackpad only, never on touch, off for reduced motion.
 */
export function Cursor() {
  const dot = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLSpanElement>(null);

  useGSAP(() => {
    // The marketing boot script sets data-motion; elsewhere, read the reduced-motion setting directly.
    const html0 = document.documentElement;
    const motionOk = html0.dataset.motion ? bootFlags().motionOk : !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!hasFinePointer() || !motionOk) return;
    const html = document.documentElement;
    html.classList.add("has-custom-cursor");

    let mode: Mode = "hidden";
    let label = "";
    let full = false;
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

    const ringScale = (m: Mode) => (m === "link" ? 1.7 : m === "button" ? 1.35 : 1);
    const setMode = (next: Mode, nextLabel = "", nextFull = full) => {
      if (next === mode && nextLabel === label && nextFull === full) return;
      mode = next;
      label = nextLabel;
      full = nextFull;
      const show = next !== "hidden" && next !== "text";
      // In the app the ring only shows over something you can act on; the native pointer does the rest.
      const ringOn = show && next !== "label" && (full || next === "link" || next === "button");
      if (word.current && nextLabel) word.current.textContent = nextLabel;
      gsap.to(dot.current, {
        opacity: full && show && next !== "label" ? 1 : 0,
        scale: next === "link" || next === "button" ? 0.4 : 1,
        duration: DUR.micro,
        ease: EASE.out,
        overwrite: "auto",
      });
      gsap.to(ring.current, {
        opacity: ringOn ? 1 : 0,
        scale: ringScale(next),
        duration: DUR.fast,
        ease: EASE.out,
        overwrite: "auto",
      });
      ring.current?.toggleAttribute("data-active", next === "link");
      ring.current?.toggleAttribute("data-button", next === "button");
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
      const draggable = el.closest('[draggable="true"]');
      if (draggable && (!interactive || interactive.contains(draggable))) return ["label", "Drag"];
      if (interactive) return [interactive.matches(BUTTONS) ? "button" : "link"];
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
      const target = e.target as Element;
      const [m, l] = modeFor(target);
      setMode(m, l, Boolean(target.closest?.(FULL)));
    };
    const onLeave = () => setMode("hidden");
    const onDown = () =>
      gsap.to([ring.current, bubble.current], { scaleX: "*=1.12", scaleY: "*=0.82", duration: DUR.press, ease: EASE.out, overwrite: "auto" });
    const onUp = () => {
      const base = ringScale(mode);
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
        className="fixed top-0 left-0 size-9 rounded-full border-[1.5px] border-ink/70 transition-[background-color,border-color] duration-[var(--dur-ui)] data-[active]:border-brand-strong/50 data-[active]:bg-brand/12 data-[button]:border-brand-strong/60 data-[button]:bg-brand/20"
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
