"use client";

import { useRef } from "react";
import { gsap, prefersReducedMotion, useGSAP } from "@/lib/motion";
import { PlanetStage } from "./planet/planet-stage";
import { stage } from "./planet/state";
import { css, newPalette, skyAt } from "./planet/story";

/**
 * The whole homepage as one story. A single fixed 3D stage sits behind every
 * section; scroll position becomes a story position (see planet/story.ts) that
 * moves the camera between the worlds and changes the time of day. Sections
 * mark their place with data-seg="n" (contiguous, in order). The CSS sky
 * behind the canvas follows the same palette, so low-tier devices and the
 * moment before WebGL loads still get the day-to-night story.
 */
export function StoryWorld({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const root = ref.current;
      if (!root) return;
      const segs = Array.from(root.querySelectorAll<HTMLElement>("[data-seg]")).sort(
        (a, b) => Number(a.dataset.seg) - Number(b.dataset.seg),
      );
      const sky = root.querySelector<HTMLElement>("[data-scene-root]");
      const still = root.querySelector<HTMLElement>("[data-illustration]");
      const cut = prefersReducedMotion();
      const pal = newPalette();
      let lastSky = "";

      const update = () => {
        const centre = window.innerHeight / 2;
        let s = 0;
        for (const el of segs) {
          const r = el.getBoundingClientRect();
          const k = Number(el.dataset.seg);
          if (centre < r.top) break;
          s = r.height > 0 ? k + Math.min((centre - r.top) / r.height, 1) : k;
        }
        stage.story = s;

        skyAt(s, pal, cut);
        const bg = `linear-gradient(180deg, ${css(pal.top)} 0%, ${css(pal.mid)} 55%, ${css(pal.bottom)} 100%)`;
        if (sky && bg !== lastSky) {
          sky.style.background = bg;
          lastSky = bg;
        }
        // The illustration is the hero's stand-in: hidden on the cover (the CSS book shows there) and past Chapter I.
        if (still) still.style.visibility = s > 1 || stage.cover < 0.5 ? "hidden" : "";
      };
      update();
      gsap.ticker.add(update);
      return () => gsap.ticker.remove(update);
    },
    { scope: ref },
  );

  return (
    <div ref={ref} data-story className="relative isolate">
      <PlanetStage watch={ref} eventSource={ref} />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
