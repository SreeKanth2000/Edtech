"use client";

import { useRef } from "react";
import { brand } from "@/config/brand";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/motion";
import { stage } from "./planet/state";

/**
 * The page opens on a closed storybook with the brand on its cover. Scrolling
 * opens it: the 3D book (planet/storybook.tsx) opens, the globe rises out of
 * the pages and the camera settles on the hero. This section only measures the
 * scroll (stage.cover, 0 → 1) and holds the "scroll to open" cue.
 *
 * Without the 3D scene (low-power devices, WebGL off, before it loads) a CSS
 * book stands in, and its cover swings open with the same scroll. It hides
 * itself once the 3D scene is showing (html[data-scene="3d"], set by PlanetStage).
 * Decorative: the page's real heading is the hero's h1.
 */
export function BookCover() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const el = root.current;
      if (!el) return;
      const front = el.querySelector<HTMLElement>("[data-front]");
      const cue = el.querySelector<HTMLElement>("[data-cue]");
      const kicker = el.querySelector<HTMLElement>("[data-kicker]");
      ScrollTrigger.create({
        trigger: el,
        start: "top top",
        end: "bottom top",
        onUpdate: (st) => {
          stage.cover = st.progress;
          const open = gsap.utils.clamp(0, 1, (st.progress - 0.08) / 0.4);
          if (front) front.style.transform = `rotateY(${-open * 168}deg)`;
          const fade = 1 - gsap.utils.clamp(0, 1, st.progress / 0.12);
          if (cue) cue.style.opacity = String(fade);
          if (kicker) {
            kicker.style.opacity = String(fade);
            kicker.style.transform = `translateY(${(1 - fade) * -16}px)`;
          }
        },
        onRefresh: (st) => (stage.cover = st.progress),
      });
      return () => {
        stage.cover = 1;
      };
    },
    { scope: root },
  );

  return (
    <section ref={root} aria-hidden data-cover className="relative h-[118svh] md:h-[125svh]">
      <div className="sticky top-0 flex h-svh items-center justify-center overflow-hidden">
        {/* What this is, readable before the book opens (the real h1 is in the hero). */}
        <p
          data-kicker
          className="pointer-events-none absolute inset-x-0 top-[max(88px,9svh)] px-6 text-center font-display text-[clamp(1rem,0.85rem+0.6vw,1.35rem)] font-semibold text-balance text-[#1b2340]"
        >
          Economics, Business &amp; Accounting for <span className="whitespace-nowrap">IGCSE, O Level,</span>{" "}
          <span className="whitespace-nowrap">A Level, IB</span> and AP
        </p>

        {/* CSS stand-in for the 3D book. */}
        <div data-css-cover className="relative aspect-[3/4] w-[min(64vw,46svh,340px)] transition-opacity duration-700 [perspective:1400px]">
          <div className="absolute inset-0 rounded-r-2xl rounded-l-md bg-[#fffaf2] shadow-[0_30px_60px_-30px_rgba(27,35,64,0.5)] ring-1 ring-[#ede5d8]">
            <div className="absolute inset-[12%] space-y-3">
              {[90, 76, 84, 60, 88, 70, 80].map((w, i) => (
                <span key={i} className="block h-2 rounded-full bg-[#1b2340]/10" style={{ width: `${w}%` }} />
              ))}
            </div>
          </div>
          <div
            data-front
            className="absolute inset-0 origin-left rounded-r-2xl rounded-l-md bg-[#ff8a7e] shadow-[0_30px_60px_-28px_rgba(27,35,64,0.55)] [backface-visibility:hidden] [transform-style:preserve-3d]"
          >
            <div className="absolute inset-[6%] grid place-items-center rounded-xl border-[5px] border-[#ffd25e] p-4 text-center">
              <div>
                <span className="mx-auto block size-[22%] min-h-12 min-w-12 rounded-full bg-[#ffd25e] ring-[6px] ring-[#fff6d8]/70" />
                <p className="mt-6 font-display text-[clamp(1.75rem,1.2rem+2.5vw,2.6rem)] leading-tight font-semibold text-[#fff6d8]">{brand.name}</p>
                <p className="mt-2 font-display text-sm font-medium text-[#fff6d8]/90">Learn smarter, play harder.</p>
              </div>
            </div>
          </div>
        </div>

        <p data-cue className="pointer-events-none absolute inset-x-0 bottom-8 flex flex-col items-center gap-2 font-display text-sm font-semibold tracking-[0.2em] text-[#1b2340]/75 uppercase">
          <svg viewBox="0 0 24 24" className="animate-bob size-6" aria-hidden>
            <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Scroll to open the book
        </p>
      </div>
    </section>
  );
}
