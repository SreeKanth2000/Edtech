"use client";

import { useRef } from "react";
import { brand } from "@/config/brand";
import { DUR, EASE, gsap, useGSAP } from "@/lib/motion";
import { Accent } from "./accent";
import { LogoMark } from "./logo";
import { useLenis } from "./smooth-scroll";
import { bootFlags, intro, LOADER_SEEN_KEY, sceneReady } from "./site-status";

/** Hard limits (seconds): the exit wipe starts no earlier than MIN and no later than MAX. */
const MIN_EXIT = 1.45;
const MAX_EXIT = 2;

/**
 * First-visit loader: the logo's paper pieces fly in and fold into the summit,
 * the star pops on top and the name slides in letter by letter, while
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

      // 0–0.75 s: the paper pieces fly in from all sides, spinning, and land with a
      // springy fold (big peak first, then the hills). 0.7 s: the star pops on top.
      // 0.8–1.3 s: the name slides up letter by letter. SVG transforms only.
      const pieces = q("[data-piece]:not([data-piece=star])");
      const from = [
        [-70, -40], [-60, 50], [-10, -70], [60, -60], [-30, -80], [20, -90], [80, 40], [70, 60], [-50, 20],
      ];
      gsap
        .timeline()
        .from(pieces, {
          x: (i) => from[i % from.length][0],
          y: (i) => from[i % from.length][1],
          rotation: (i) => (i % 2 ? 200 : -200),
          scale: 0.3,
          opacity: 0,
          duration: 0.62,
          ease: EASE.bounce,
          stagger: { each: 0.045, from: "center" },
        })
        .from(q("[data-piece=star]"), { scale: 0, rotation: -180, duration: 0.5, ease: EASE.bounce }, 0.68)
        .from(q("[data-word] > *"), { yPercent: 60, opacity: 0, duration: 0.5, ease: EASE.out, stagger: 0.06 }, 0.8);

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
        <div className="flex flex-col items-center gap-4">
          <LogoMark className="h-28 w-28 overflow-visible" />
          <p data-word className="flex gap-[0.28em] overflow-hidden font-display text-4xl font-semibold tracking-tight text-ink">
            {brand.accentName.split(" ").map((word) => (
              <span key={word} className="inline-block">
                <Accent text={word} />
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
