"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DUR, EASE, gsap, ScrollTrigger, STAGGER, useGSAP } from "@/lib/motion";
import { Accent } from "./accent";
import { MarketingButton } from "./button";
import { PlanetIllustration } from "./planet/planet-illustration";
import { stage } from "./planet/state";
import { Reveal } from "./reveal";
import { sceneMode } from "./site-status";
import { scrollToTarget, useLenis } from "./smooth-scroll";

const STOPS = [
  {
    rail: "IGCSE",
    label: "Cambridge IGCSE Economics (0455)",
    title: "Curious *b*eginnings.",
    body: "The basic economic problem, markets and the role of government, through short lessons, worked diagrams and quick quizzes.",
    cta: "See IGCSE courses",
    href: "/courses/igcse/economics?board=cambridge",
    still: "beginnings",
  },
  {
    rail: "A Level",
    label: "Cambridge AS & A Level Economics (9708)",
    title: "Build real *u*nderstanding.",
    body: "Concepts explained step by step, then data response and essay practice that show exactly what's clicked and what needs another look.",
    cta: "See AS & A Level courses",
    href: "/courses/a-level/economics?board=cambridge",
    still: "understanding",
  },
  {
    rail: "IBDP",
    label: "IB Diploma Programme Economics",
    title: "Ace the *e*xams.",
    body: "SL and HL papers, timed past-paper style practice and Internal Assessment support, with teachers who answer your doubts.",
    cta: "See IBDP courses",
    href: "/courses/ib/economics",
    still: "boards",
  },
] as const;

/**
 * Scroll journey, IGCSE to AS & A Level to IBDP (spec §4). The server renders three
 * ordinary stacked sections with still images: that is also the version for
 * reduced motion and low-tier devices. Otherwise the section pins for 300%
 * of the viewport (200% on phones) and scroll drives the 3D camera through
 * three stops while the matching text panel slides in.
 */
export function Journey() {
  // Pinned only while the 3D stage is actually drawing. The stage owns that decision
  // (device tier, reduced motion, WebGL errors, frame rate), so the still planets and
  // the 3D scene can never show at the same time.
  const mode = useSyncExternalStore(sceneMode.subscribe, sceneMode.get, sceneMode.getServer);
  return mode === "3d" ? <PinnedJourney /> : <StaticJourney />;
}

function Heading() {
  return (
    <h2 className="font-display text-sm font-medium tracking-[0.14em] text-brand-strong uppercase">
      Your journey · IGCSE to A Level and IBDP
    </h2>
  );
}

function StopText({ stop, as: Tag = "h3" }: { stop: (typeof STOPS)[number]; as?: "h3" }) {
  return (
    <>
      <p data-line className="font-display text-base font-medium text-muted">{stop.label}</p>
      <Tag data-line className="mt-2 font-display text-h2 font-semibold tracking-tight text-ink">
        <Accent text={stop.title} />
      </Tag>
      <p data-line className="mt-4 max-w-[28rem] text-body text-muted">{stop.body}</p>
      <div data-line className="mt-7">
        <MarketingButton href={stop.href} variant="secondary">
          {stop.cta}
        </MarketingButton>
      </div>
    </>
  );
}

/** Reduced motion / low tier / no JS: three stacked sections, each with a still of its scene. */
function StaticJourney() {
  const ref = useRef<HTMLElement>(null);
  // Tell the stage when this section is on screen, so the hero's planet steps aside
  // for the stop pictures instead of floating over them.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      stage.stillJourney = e.isIntersecting || e.boundingClientRect.top < 0;
    }, { rootMargin: "0px 0px -35% 0px" });
    io.observe(el);
    return () => {
      io.disconnect();
      stage.stillJourney = false;
    };
  }, []);
  return (
    <section ref={ref} id="journey" className="relative bg-bg">
      <div className="container-site section-pad-compact">
        <Heading />
        <div className="mt-10 space-y-16 md:space-y-20">
          {STOPS.map((stop, i) => (
            <Reveal key={stop.rail} className={`grid items-center gap-10 md:grid-cols-2 ${i % 2 ? "md:[&>*:first-child]:order-2" : ""}`}>
              <div>
                <StopText stop={stop} />
              </div>
              <PlanetIllustration variant={stop.still} className="mx-auto w-full max-w-[420px]" />
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Pinned, scroll-driven journey over the 3D planet. */
function PinnedJourney() {
  const root = useRef<HTMLElement>(null);
  const pin = useRef<ScrollTrigger | null>(null);
  const [active, setActive] = useState(0);
  const lenis = useLenis();

  useGSAP(
    () => {
      const phone = window.innerWidth < 768;
      // Hero → first stop as the section scrolls up into view.
      ScrollTrigger.create({
        trigger: root.current,
        start: "top bottom",
        end: "top top",
        refreshPriority: 1,
        onUpdate: (s) => {
          if (!pin.current?.isActive) stage.journey = s.progress;
        },
      });
      // Pinned: stops 1 → 3.
      pin.current = ScrollTrigger.create({
        trigger: root.current,
        start: "top top",
        end: phone ? "+=150%" : "+=200%",
        pin: true,
        anticipatePin: 1,
        // Measured first, so every trigger further down the page accounts for the pin spacing.
        refreshPriority: 1,
        onUpdate: (s) => {
          stage.journey = 1 + 2 * s.progress;
          setActive(Math.round(s.progress * 2));
        },
        onLeave: () => (stage.journey = 3),
      });
      ScrollTrigger.refresh();
      return () => {
        stage.journey = 0;
        pin.current = null;
      };
    },
    { scope: root },
  );

  // Hand-over, never a cross-fade: the old panel leaves fast (exits are quick),
  // the new one arrives just after it, so two blocks of text never overlap.
  // Its lines arrive in a short cascade, leading with the title.
  useGSAP(
    () => {
      gsap.utils.toArray<HTMLElement>("[data-stop]", root.current).forEach((panel, i) => {
        const lines = panel.querySelectorAll("[data-line]");
        if (i === active) {
          gsap.set(panel, { opacity: 1, y: 0 });
          gsap.fromTo(
            lines,
            { opacity: 0, y: 18 },
            { opacity: 1, y: 0, duration: DUR.base, ease: EASE.story, stagger: STAGGER.word, delay: 0.14, overwrite: true },
          );
        } else {
          gsap.to(panel, { opacity: 0, y: i < active ? -14 : 14, duration: DUR.micro, ease: EASE.out, overwrite: true });
        }
      });
    },
    { scope: root, dependencies: [active] },
  );

  const goTo = (i: number) => {
    const st = pin.current;
    if (!st) return;
    scrollToTarget(lenis, st.start + ((st.end - st.start) * i) / 2 + 2);
  };

  return (
    <section ref={root} id="journey" aria-label="Your journey, IGCSE to A Level and IBDP" className="relative h-svh overflow-hidden">
      <div className="container-site relative flex h-full flex-col justify-end pb-6 md:justify-center md:pb-0">
        <div className="relative md:w-[min(42%,30rem)]">
          <div className="sr-only md:not-sr-only md:mb-5">
            <Heading />
          </div>
          {/* Panels stack in one grid cell; only the active one is visible and focusable. */}
          <div className="grid">
            {STOPS.map((stop, i) => (
              <div
                key={stop.rail}
                data-stop
                inert={i !== active}
                aria-hidden={i !== active}
                style={{ opacity: i === 0 ? 1 : 0 }}
                className="[grid-area:1/1] rounded-3xl bg-surface/88 p-6 shadow-[0_20px_50px_-30px_rgba(27,35,64,0.45)] ring-1 ring-ink/6 backdrop-blur-md md:bg-transparent md:p-0 md:shadow-none md:ring-0 md:backdrop-blur-none"
              >
                <StopText stop={stop} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Progress rail: three labelled dots; click to jump to a stop. */}
      <nav aria-label="Journey stops" className="absolute top-[30%] right-[clamp(12px,3vw,40px)] -translate-y-1/2 md:top-1/2 md:right-[clamp(20px,4vw,56px)]">
        <ol className="relative flex flex-col items-end gap-6">
          <span aria-hidden className="absolute top-2 right-[7px] bottom-2 w-0.5 rounded-full bg-ink/10" />
          {STOPS.map((stop, i) => (
            <li key={stop.rail}>
              <button
                type="button"
                onClick={() => goTo(i)}
                aria-current={i === active ? "step" : undefined}
                aria-label={`Go to ${stop.label}`}
                className="group relative flex items-center gap-3 rounded-full py-1 pl-2"
              >
                <span
                  className={`font-display text-sm font-semibold tabular-nums transition-colors ${
                    i === active ? "text-ink" : "text-muted group-hover:text-ink"
                  }`}
                >
                  {stop.rail}
                </span>
                <span
                  className={`relative block size-4 rounded-full border-2 transition-[scale,background-color,border-color] duration-[var(--dur-panel)] ease-pop ${
                    i === active ? "scale-125 border-brand-strong bg-brand-strong" : "border-ink/30 bg-surface group-hover:border-ink/60"
                  }`}
                />
              </button>
            </li>
          ))}
        </ol>
      </nav>
    </section>
  );
}
