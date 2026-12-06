"use client";

import { useRef } from "react";
import { brand } from "@/config/brand";
import { DUR, EASE, gsap, useGSAP } from "@/lib/motion";
import { LOGO_COLORS, trianglePath } from "./logo";
import { useLenis } from "./smooth-scroll";
import { bootFlags, intro, LOADER_SEEN_KEY, sceneReady } from "./site-status";

/** Hard limits (seconds): the exit wipe starts no earlier than MIN and no later than MAX. */
const MIN_EXIT = 1.4;
const MAX_EXIT = 1.9;

/**
 * First-visit loader: paper triangles fly in and fold into the logo mark while
 * a counter tracks real loading (fonts + the 3D scene, if the page has one).
 * Rendered on every marketing page but only shown when the boot script set
 * data-loader="on" (first visit per session, motion allowed). CSS hides it
 * otherwise, so it never flashes and never shifts layout.
 */
export function Loader() {
  const root = useRef<HTMLDivElement>(null);
  const lenis = useLenis();
  const lenisRef = useRef(lenis);
  lenisRef.current = lenis;

  useGSAP(
    () => {
      if (!bootFlags().loaderOn) {
        intro.fire();
        return;
      }
      lenisRef.current?.stop();
      const q = gsap.utils.selector(root);
      const start = performance.now();

      // Real progress: fonts are 40%, the 3D scene 60% (counted done if the page has none).
      const hasScene = Boolean(document.querySelector("[data-scene-root]"));
      const state = { fonts: 0, scene: hasScene ? 0 : 1, shown: 0 };
      const target = () => state.fonts * 0.4 + state.scene * 0.6;
      document.fonts.ready.then(() => (state.fonts = 1));
      const offScene = sceneReady.on(() => (state.scene = 1));

      const counter = q<HTMLElement>("[data-counter]")[0];
      const bar = q<HTMLElement>("[data-bar]")[0];
      let exiting = false;
      let last = start;

      // Time-based (not frame-based), so a slow phone that drops frames finishes on time too.
      const tick = () => {
        const now = performance.now();
        const dt = Math.min((now - last) / 1000, 0.1);
        last = now;
        const elapsed = (now - start) / 1000;
        // Ease the shown number toward real progress; after MAX_EXIT run it home regardless.
        const goal = elapsed >= MAX_EXIT ? 1 : target();
        state.shown += (goal - state.shown) * (1 - Math.exp(-dt * (goal === 1 ? 14 : 5)));
        if (goal === 1 && state.shown > 0.99) state.shown = 1;
        counter.textContent = String(Math.round(state.shown * 100));
        bar.style.transform = `scaleX(${state.shown})`;
        if (!exiting && state.shown === 1 && elapsed >= MIN_EXIT) exit();
      };
      gsap.ticker.add(tick);
      // Belt and braces: exit even if frames stall completely.
      const hardStop = window.setTimeout(() => !exiting && exit(), (MAX_EXIT + 0.4) * 1000);

      // 0–0.6 s: triangles fly in from the edges, spinning. 0.6–1.4 s: they fold into the mark.
      const tris = q("[data-tri]");
      const tl = gsap.timeline();
      tl.from(tris, {
        x: (i) => [-1, 1, 1, -1, 0, 0][i] * window.innerWidth * 0.6,
        y: (i) => [-1, -1, 1, 1, -1, 1][i] * window.innerHeight * 0.6,
        rotation: (i) => (i % 2 ? 540 : -540),
        opacity: 0,
        duration: 0.6,
        ease: EASE.out,
        stagger: 0.03,
      })
        .from(tris, { rotationY: 90, scale: 1.6, duration: 0.5, ease: EASE.bounce, stagger: 0.05 }, 0.6)
        .from(q("[data-char]"), { opacity: 0, y: 8, duration: 0.05, stagger: 0.045, ease: "none" }, 0.75);

      function exit() {
        exiting = true;
        window.clearTimeout(hardStop);
        gsap.ticker.remove(tick);
        counter.textContent = "100";
        bar.style.transform = "scaleX(1)";
        offScene();
        const out = gsap
          .timeline({
            onComplete: () => {
              delete document.documentElement.dataset.loader;
              try {
                sessionStorage.setItem(LOADER_SEEN_KEY, "1");
              } catch {}
              lenisRef.current?.start();
            },
          })
          .to(q("[data-content]"), { opacity: 0, scale: 0.94, duration: 0.35, ease: EASE.inOut })
          .add(() => intro.fire(), 0.25)
          .to(q("[data-half=top]"), { yPercent: -100, duration: DUR.slow, ease: EASE.inOut }, 0.2)
          .to(q("[data-half=bottom]"), { yPercent: 100, duration: DUR.slow, ease: EASE.inOut }, 0.2);
        // If frames stall (background tab, very slow device), finish anyway so the page is never stuck.
        window.setTimeout(() => out.progress(1), (DUR.slow + 0.7) * 1000);
      }

      return () => {
        window.clearTimeout(hardStop);
        gsap.ticker.remove(tick);
        offScene();
      };
    },
    { scope: root },
  );

  return (
    <div ref={root} className="site-loader fixed inset-0 z-[100]" aria-hidden>
      <div data-half="top" className="absolute inset-x-0 top-0 h-1/2 bg-bg" />
      <div data-half="bottom" className="absolute inset-x-0 bottom-0 h-1/2 bg-bg" />

      <div data-content className="relative grid h-full place-items-center">
        <div className="flex items-center gap-4 [perspective:600px]">
          <div className="relative h-20 w-[69px]">
            {LOGO_COLORS.map((color, k) => (
              <div
                key={k}
                data-tri
                className="absolute inset-0"
                style={{ background: color, clipPath: trianglePath(k), filter: k % 2 ? "brightness(0.93)" : undefined }}
              />
            ))}
          </div>
          <p className="font-display text-4xl font-semibold tracking-tight text-ink">
            {Array.from(brand.name).map((ch, i) => (
              <span key={i} data-char className="inline-block whitespace-pre">
                {ch}
              </span>
            ))}
          </p>
        </div>

        <div className="absolute right-[clamp(20px,5vw,64px)] bottom-[clamp(20px,5vw,48px)] flex items-end gap-4">
          <div className="mb-3 h-1 w-24 overflow-hidden rounded-full bg-line">
            <div data-bar className="h-full origin-left rounded-full bg-brand" style={{ transform: "scaleX(0)" }} />
          </div>
          <p className="font-display text-6xl leading-none font-semibold text-ink tabular-nums">
            <span data-counter>0</span>
            <span className="text-2xl text-muted">%</span>
          </p>
        </div>
      </div>
    </div>
  );
}
