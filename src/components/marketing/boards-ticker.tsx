"use client";

import { useEffect, useRef, useState } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/motion";
import { bootFlags } from "./site-status";

const ROWS = [
  ["IBDP Economics", "Cambridge IGCSE 0455", "Cambridge AS & A Level 9708", "SL and HL", "Core and Extended"],
  ["Microeconomics", "Macroeconomics", "The global economy", "Diagrams", "Data response", "Essays"],
];

/** Chip colours cycle through the brand palette; each pair passes contrast for large bold text. */
const CHIP = [
  "bg-brand-strong text-white",
  "bg-accent text-ink",
  "bg-coral text-ink",
  "bg-mint text-ink",
];

/** A faint paper fibre texture over the chip colour. */
const PAPER_TEXTURE =
  "radial-gradient(rgba(255,255,255,0.22) 1px, transparent 1.2px) 0 0 / 7px 7px, radial-gradient(rgba(27,35,64,0.06) 1px, transparent 1.2px) 3px 4px / 9px 9px";

function Chips({ items, offset, hidden, wrap }: { items: string[]; offset: number; hidden?: boolean; wrap?: boolean }) {
  return (
    <ul
      aria-hidden={hidden || undefined}
      className={wrap ? "flex flex-wrap justify-center gap-3 md:gap-4" : "flex shrink-0 gap-3 pr-3 md:gap-4 md:pr-4"}
    >
      {items.map((t, i) => (
        <li
          key={t}
          className={`relative shrink-0 rounded-2xl px-5 py-3 font-display text-[clamp(1.25rem,1rem+1.2vw,2rem)] font-semibold whitespace-nowrap shadow-[0_4px_0_rgba(27,35,64,0.12)] md:px-7 md:py-4 ${CHIP[(i + offset) % CHIP.length]}`}
          style={{ rotate: `${((i * 7 + offset * 3) % 5) - 2}deg` }}
        >
          <span aria-hidden className="absolute inset-0 rounded-2xl" style={{ background: PAPER_TEXTURE }} />
          <span className="relative">{t}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Boards ticker (spec §8): two rows of chips looping endlessly in opposite
 * directions. Scrolling speeds them up a little; hovering a row pauses it.
 * Reduced motion: static rows that wrap.
 */
export function BoardsTicker() {
  const root = useRef<HTMLElement>(null);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    if (bootFlags().motionOk) setMoving(true);
  }, []);

  useGSAP(
    () => {
      if (!moving) return;
      const tracks = gsap.utils.toArray<HTMLElement>("[data-track]");
      const loops = tracks.map((track, i) => {
        // Each track holds the chips twice: moving by half its width loops seamlessly.
        const left = i % 2 === 0;
        const tween = gsap.fromTo(
          track,
          { xPercent: left ? 0 : -50 },
          { xPercent: left ? -50 : 0, duration: 28 + i * 6, ease: "none", repeat: -1 },
        );
        const loop = { tween, speed: 1, hover: false };
        const row = track.parentElement!;
        row.addEventListener("pointerenter", () => (loop.hover = true));
        row.addEventListener("pointerleave", () => (loop.hover = false));
        return loop;
      });

      // Faster while scrolling (eases back to normal); a hovered row glides to a stop.
      let boost = 1;
      const st = ScrollTrigger.create({
        trigger: root.current,
        start: "top bottom",
        end: "bottom top",
        onUpdate: (self) => (boost = Math.max(boost, 1 + Math.min(Math.abs(self.getVelocity()) / 600, 3))),
        onToggle: (self) => loops.forEach((l) => (self.isActive ? l.tween.resume() : l.tween.pause())),
      });
      if (!st.isActive) loops.forEach((l) => l.tween.pause());
      const tick = () => {
        boost += (1 - boost) * 0.05;
        loops.forEach((l) => {
          l.speed += ((l.hover ? 0 : boost) - l.speed) * 0.12;
          l.tween.timeScale(l.speed);
        });
      };
      gsap.ticker.add(tick);
      return () => gsap.ticker.remove(tick);
    },
    { scope: root, dependencies: [moving] },
  );

  return (
    <section ref={root} aria-labelledby="ticker-h" className="relative z-10 overflow-hidden bg-bg py-12 md:py-20">
      <h2 id="ticker-h" className="sr-only">
        Boards and subjects we cover
      </h2>
      <div className="space-y-4 md:space-y-6">
        {ROWS.map((items, r) => (
          <div key={r} className="overflow-hidden py-2">
            {moving ? (
              <div data-track className="flex w-max">
                <Chips items={items} offset={r} />
                <Chips items={items} offset={r} hidden />
              </div>
            ) : (
              // Reduced motion (and before JS): a static row that wraps.
              <div className="container-site">
                <Chips items={items} offset={r} wrap />
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
