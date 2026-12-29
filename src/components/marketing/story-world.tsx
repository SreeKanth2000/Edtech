"use client";

import { useRef } from "react";
import { gsap, prefersReducedMotion, ScrollTrigger, useGSAP } from "@/lib/motion";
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

      // Segment positions are measured once per layout change (ScrollTrigger refresh,
      // which also follows pin spacing), not every frame: reading layout on every tick
      // forced a reflow while the 3D scene was rendering.
      let tops: { k: number; top: number; height: number }[] = [];
      const measure = () => {
        const y = window.scrollY;
        tops = segs.map((el) => {
          const r = el.getBoundingClientRect();
          return { k: Number(el.dataset.seg), top: r.top + y, height: r.height };
        });
      };
      measure();
      ScrollTrigger.addEventListener("refresh", measure);
      window.addEventListener("resize", measure);

      const update = () => {
        const centre = window.scrollY + window.innerHeight / 2;
        let s = 0;
        for (const { k, top, height } of tops) {
          if (centre < top) break;
          s = height > 0 ? k + Math.min((centre - top) / height, 1) : k;
        }
        stage.story = s;

        skyAt(s, pal, cut);
        const bg = `linear-gradient(180deg, ${css(pal.top)} 0%, ${css(pal.mid)} 55%, ${css(pal.bottom)} 100%)`;
        if (sky && bg !== lastSky) {
          sky.style.background = bg;
          lastSky = bg;
        }
        // The illustration is the hero's stand-in: hidden on the cover (the CSS book shows there) and past Chapter I.
        // It also hides once the unpinned journey arrives, which brings its own picture per stop.
        if (still) still.style.visibility = s > 1 || stage.cover < 0.5 || stage.stillJourney ? "hidden" : "";
      };
      update();
      gsap.ticker.add(update);
      return () => {
        gsap.ticker.remove(update);
        ScrollTrigger.removeEventListener("refresh", measure);
        window.removeEventListener("resize", measure);
      };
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
