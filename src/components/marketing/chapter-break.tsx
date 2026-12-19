"use client";

import { useRef } from "react";
import { EASE, gsap, useGSAP } from "@/lib/motion";
import { Accent } from "./accent";
import { bootFlags } from "./site-status";

/**
 * A short pause between chapters, while the camera flies to the next
 * world. The chapter card appears once the new sky has mostly settled and
 * drifts away before the next section's text arrives. Decorative only: the
 * page's real headings live in the sections themselves.
 */
export function ChapterBreak({
  seg,
  numeral,
  title,
  line,
  tone,
  long = false,
}: {
  seg: 1 | 3 | 5 | 7;
  numeral: string;
  title: string;
  line: string;
  /** The destination sky: light text on night skies, ink on day skies. */
  tone: "night" | "day";
  /** A longer pause, for a slow camera move (the pull back from the globe into space). */
  long?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (!bootFlags().motionOk) return;
      const card = root.current?.querySelector("[data-card]");
      const parts = root.current?.querySelectorAll("[data-part]");
      if (!card || !parts) return;
      // Each line unfolds toward the reader like a page being turned up from the desk,
      // holds while the camera flies, then folds away upward. Transform and opacity only.
      gsap.set(parts, { transformPerspective: 900, transformOrigin: "50% 100%" });
      gsap
        .timeline({ scrollTrigger: { trigger: root.current, start: "top center", end: "bottom center", scrub: 0.5 } })
        .set(card, { autoAlpha: 0 })
        .fromTo(
          parts,
          { autoAlpha: 0, rotationX: -78, y: 36 },
          { autoAlpha: 1, rotationX: 0, y: 0, stagger: 0.05, duration: 0.2, ease: EASE.story },
          0.42,
        )
        .set(card, { autoAlpha: 1 }, 0.42)
        .to(parts, { autoAlpha: 0, rotationX: 62, y: -30, transformOrigin: "50% 0%", stagger: 0.03, duration: 0.13, ease: EASE.inOut }, 0.84)
        .to({}, { duration: 0.02 }, 0.98);
    },
    { scope: root },
  );

  return (
    <div ref={root} data-seg={seg} aria-hidden className={`relative grid place-items-center px-6 ${long ? "h-[100svh] md:h-[115svh]" : "h-[70svh] md:h-[76svh]"}`}>
      <div data-card className={`sticky top-[38svh] text-center ${tone === "night" ? "text-[#eef1fb] [text-shadow:0_2px_18px_rgb(11_19_48/0.85),0_0_4px_rgb(11_19_48/0.6)]" : "text-[#1b2340] [text-shadow:0_1px_16px_rgb(255_249_240/0.95),0_0_3px_rgb(255_249_240/0.8)]"}`}>
        <p data-part className="font-display text-sm font-semibold tracking-[0.35em] uppercase opacity-75">
          Chapter {numeral}
        </p>
        <p data-part className="mt-4 font-display text-[clamp(2.6rem,1.4rem+5vw,6rem)] leading-[1.02] font-semibold tracking-tight">
          <Accent text={title} />
        </p>
        <p data-part className="mx-auto mt-5 max-w-md text-body font-semibold opacity-90">
          {line}
        </p>
      </div>
    </div>
  );
}
