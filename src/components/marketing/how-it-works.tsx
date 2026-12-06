"use client";

import { useRef } from "react";
import { DUR, EASE, gsap, REVEAL, ScrollTrigger, STAGGER, useGSAP } from "@/lib/motion";
import { Reveal, SplitHeading } from "./reveal";
import { bootFlags } from "./site-status";

/** Features the portal actually ships (student hub, phase 3). */
const INCLUDES = [
  { mark: "▶", color: "#69b4ff", title: "Video lessons", body: "Short recorded lessons per topic. Pause, rewind and rewatch any time." },
  { mark: "¶", color: "#ffd25e", title: "Clear notes", body: "Written notes and worked diagrams alongside every video." },
  { mark: "✓", color: "#5fd6a5", title: "Topic quizzes", body: "Instant marking with the correct answer and an explanation." },
  { mark: "✎", color: "#ff8a7e", title: "Marked assignments", body: "Exam-style tasks your teacher marks with written feedback." },
  { mark: "?", color: "#69b4ff", title: "Ask a doubt", body: "Post a question under any lesson; your teacher replies there." },
  { mark: "%", color: "#ffd25e", title: "Progress tracking", body: "See finished lessons, quiz scores and grades in one place." },
  { mark: "◎", color: "#5fd6a5", title: "Syllabus mapped", body: "Every lesson sits under its official syllabus unit and topic." },
  { mark: "⌂", color: "#ff8a7e", title: "Any device", body: "Phone, tablet or laptop, in any modern browser." },
] as const;

const STEPS = [
  { title: "Pick your syllabus", body: "Choose IBDP, IGCSE or AS & A Level Economics. Watch a free lesson first.", art: "map" },
  { title: "Learn at your pace", body: "Short videos, clear notes and examples you can pause and replay.", art: "book" },
  { title: "Practise and grow", body: "Quizzes after every topic, exam-style questions and a progress bar that keeps you going.", art: "trophy" },
] as const;

/* ---------- Paper illustrations (HTML panels so they can fold in 3D) ---------- */

function PaperMap() {
  const panels = ["#69b4ff", "#5fd6a5", "#ffd25e"];
  return (
    <div className="relative h-36 w-52 [perspective:700px]">
      <div className="flex h-full">
        {panels.map((c, i) => (
          <div
            key={c}
            data-fold-panel
            className="relative h-full flex-1 shadow-[inset_-6px_0_10px_-8px_rgba(27,35,64,0.35)]"
            style={{
              background: c,
              transformOrigin: i === 0 ? "100% 50%" : "0% 50%",
              clipPath: i === 1 ? "polygon(0 4%, 100% 0, 100% 100%, 0 96%)" : "polygon(0 0, 100% 4%, 100% 96%, 0 100%)",
            }}
          >
            {/* A dashed route across the map. */}
            <span className="absolute top-[55%] right-0 left-0 border-t-[3px] border-dashed border-white/80" style={{ transform: `rotate(${[-12, 9, -6][i]}deg)` }} />
          </div>
        ))}
      </div>
      {/* Map pin. */}
      <svg data-pin viewBox="0 0 24 32" className="absolute top-2 left-[58%] w-7 drop-shadow-[0_3px_0_rgba(27,35,64,0.2)]" aria-hidden>
        <path d="M12 0C5.4 0 0 5.2 0 11.7 0 20.5 12 32 12 32s12-11.5 12-20.3C24 5.2 18.6 0 12 0z" fill="#ff6b5e" />
        <circle cx="12" cy="11.5" r="4.5" fill="#fff" />
      </svg>
    </div>
  );
}

function PaperBook() {
  return (
    <div className="relative h-36 w-56 [perspective:800px]">
      {/* Left cover and right cover. */}
      <div className="absolute inset-y-0 left-0 w-1/2 rounded-l-xl bg-[#ff6b5e] shadow-[0_6px_0_rgba(27,35,64,0.12)]" />
      <div className="absolute inset-y-0 right-0 w-1/2 rounded-r-xl bg-[#ff6b5e] shadow-[0_6px_0_rgba(27,35,64,0.12)]" />
      {/* Static open pages. */}
      <div className="absolute inset-y-2 left-2 w-[calc(50%-8px)] rounded-l-md bg-white">
        <Lines />
      </div>
      <div className="absolute inset-y-2 right-2 w-[calc(50%-8px)] rounded-r-md bg-[#fffaf0]">
        <Lines />
      </div>
      {/* Pages that flip from right to left around the spine. */}
      {[0, 1, 2].map((k) => (
        <div
          key={k}
          data-page
          className="absolute inset-y-2 right-2 w-[calc(50%-8px)] rounded-r-md bg-white shadow-[inset_8px_0_10px_-8px_rgba(27,35,64,0.25)] [backface-visibility:visible]"
          style={{ transformOrigin: "0% 50%" }}
        >
          <Lines />
        </div>
      ))}
      {/* The front cover, which swings open first. */}
      <div data-cover className="absolute inset-y-0 right-0 w-1/2 rounded-r-xl bg-[#e85548]" style={{ transformOrigin: "0% 50%" }}>
        <span className="absolute inset-x-5 top-6 h-2 rounded-full bg-white/70" />
        <span className="absolute inset-x-8 top-11 h-2 rounded-full bg-white/50" />
      </div>
      <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-[rgba(27,35,64,0.15)]" />
    </div>
  );
}

function Lines() {
  return (
    <div className="space-y-2 p-3 pt-4">
      {[90, 70, 85, 60, 75].map((w, i) => (
        <span key={i} className="block h-1.5 rounded-full bg-ink/12" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}

function PaperTrophy() {
  return (
    <div className="relative grid h-36 w-40 place-items-center [perspective:600px]">
      <div data-trophy>
        <svg viewBox="0 0 120 130" className="w-28" aria-hidden>
          {/* Handles */}
          <path d="M28 22H10c0 22 10 34 26 36" fill="none" stroke="#e0a91f" strokeWidth="8" strokeLinejoin="round" />
          <path d="M92 22h18c0 22-10 34-26 36" fill="none" stroke="#e0a91f" strokeWidth="8" strokeLinejoin="round" />
          {/* Cup: two folded halves */}
          <path d="M26 12h34v62c-20-2-34-22-34-48z" fill="#ffd25e" />
          <path d="M60 12h34v14c0 26-14 46-34 48z" fill="#ffc83d" />
          {/* Stem and base */}
          <path d="M52 74h16l4 22H48z" fill="#e0a91f" />
          <rect x="34" y="96" width="52" height="12" rx="3" fill="#2f80ff" />
          <rect x="26" y="108" width="68" height="14" rx="4" fill="#1a5fd6" />
          {/* Star */}
          <path d="M60 28l5 10 11 1.6-8 7.8 1.9 11L60 53.2l-9.9 5.2 1.9-11-8-7.8 11-1.6z" fill="#fff" opacity="0.9" />
        </svg>
      </div>
      {[0, 1, 2, 3, 4].map((k) => (
        <span
          key={k}
          data-spark
          aria-hidden
          className="absolute size-2.5"
          style={{
            background: ["#ff6b5e", "#3dd6a3", "#2f80ff", "#ffc83d", "#ff6b5e"][k],
            clipPath: "polygon(50% 0, 100% 100%, 0 100%)",
            left: `${[18, 80, 10, 88, 50][k]}%`,
            top: `${[20, 18, 62, 58, 2][k]}%`,
          }}
        />
      ))}
    </div>
  );
}

const ART = { map: PaperMap, book: PaperBook, trophy: PaperTrophy };

/** One fold animation per illustration, played once when its card enters view. */
function playArt(card: HTMLElement, art: (typeof STEPS)[number]["art"]) {
  const tl = gsap.timeline({ paused: true });
  const q = gsap.utils.selector(card);
  if (art === "map") {
    const [a, b, c] = q("[data-fold-panel]");
    gsap.set(b, { rotationY: 0 });
    gsap.set(a, { rotationY: 175 });
    gsap.set(c, { rotationY: -175 });
    gsap.set(q("[data-pin]"), { y: -30, opacity: 0 });
    tl.to(a, { rotationY: 0, duration: 0.6, ease: EASE.inOut })
      .to(c, { rotationY: 0, duration: 0.6, ease: EASE.inOut }, "-=0.25")
      .to(q("[data-pin]"), { y: 0, opacity: 1, duration: 0.5, ease: "bounce.out" });
  } else if (art === "book") {
    gsap.set(q("[data-cover]"), { rotationY: 0 });
    gsap.set(q("[data-page]"), { rotationY: 0 });
    tl.to(q("[data-cover]"), { rotationY: -180, duration: 0.7, ease: EASE.inOut })
      .to(q("[data-cover]"), { opacity: 0, duration: 0.01 })
      .to(q("[data-page]"), { rotationY: -178, duration: 0.55, ease: EASE.inOut, stagger: 0.18 }, "-=0.2");
  } else {
    gsap.set(q("[data-trophy]"), { scale: 0, y: 40, rotationY: 0 });
    gsap.set(q("[data-spark]"), { scale: 0 });
    tl.to(q("[data-trophy]"), { scale: 1, y: 0, duration: 0.6, ease: EASE.bounce })
      .to(q("[data-trophy]"), { rotationY: 360, duration: 0.9, ease: EASE.inOut }, "-=0.25")
      .to(q("[data-spark]"), { scale: 1, rotation: 180, duration: 0.5, ease: EASE.bounce, stagger: 0.05 }, "-=0.5");
  }
  return tl;
}

/**
 * How it works (spec §6): three cards that rise in, each paper illustration
 * folding open once as its card enters; on desktop a paper plane flies along
 * a dashed path joining the cards as the section scrolls by.
 */
export function HowItWorks() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      if (!bootFlags().motionOk) {
        root.current?.querySelectorAll<HTMLElement>("[data-reveal]").forEach((el) => (el.dataset.revealed = ""));
        // Show the book open, as it ends after the animation.
        gsap.set("[data-cover], [data-page]", { display: "none" });
        return;
      }
      const cards = gsap.utils.toArray<HTMLElement>("[data-step]");
      gsap.set(cards, { opacity: 0, y: REVEAL.y });
      gsap.set("[data-badge]", { scale: 0 });
      root.current?.querySelector<HTMLElement>("[data-cards]")?.setAttribute("data-revealed", "");

      // Cards rise in together with a 0.1 s stagger; each one then plays its fold.
      ScrollTrigger.create({
        trigger: "[data-cards]",
        start: REVEAL.start,
        once: true,
        onEnter: () => {
          gsap.to(cards, { opacity: 1, y: 0, duration: DUR.base, ease: EASE.out, stagger: STAGGER.card });
          gsap.to("[data-badge]", { scale: 1, duration: 0.5, ease: EASE.bounce, stagger: STAGGER.card, delay: 0.3 });
        },
      });
      cards.forEach((card, i) => {
        const tl = playArt(card, STEPS[i].art);
        ScrollTrigger.create({ trigger: card, start: "top 75%", once: true, onEnter: () => tl.delay(0.35 + i * 0.1).play() });
      });

      // Plane along the dashed path, scrubbed by scroll (desktop only: the path is hidden on phones).
      const mm = gsap.matchMedia();
      mm.add("(min-width: 768px)", () => {
        gsap.set("[data-plane]", { visibility: "visible" });
        gsap.to("[data-plane]", {
          motionPath: { path: "#hiw-path", align: "#hiw-path", alignOrigin: [0.5, 0.5], autoRotate: true },
          ease: "none",
          scrollTrigger: { trigger: "[data-cards]", start: "top 80%", end: "bottom 40%", scrub: 0.6 },
        });
      });
    },
    { scope: root },
  );

  return (
    <section ref={root} id="how-it-works" className="relative z-10 scroll-mt-20 bg-bg">
      <div className="container-site section-pad-compact">
        <SplitHeading text="Learning that *f*its your day." className="max-w-[16ch] font-display text-h2 font-semibold tracking-tight text-ink" />

        <div className="relative mt-10 md:mt-16">
          {/* Dashed paper-plane route joining the cards (desktop). */}
          <svg aria-hidden className="pointer-events-none absolute -top-14 left-0 hidden h-28 w-full md:block" viewBox="0 0 1000 110" preserveAspectRatio="none">
            <path
              id="hiw-path"
              d="M40 90 C 180 -10, 300 -10, 360 60 S 560 120, 640 40 S 880 -20, 980 70"
              fill="none"
              stroke="rgba(27,35,64,0.25)"
              strokeWidth="2"
              strokeDasharray="7 9"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div data-plane aria-hidden className="pointer-events-none invisible absolute top-0 left-0 z-10 hidden w-10 md:block">
            <svg viewBox="0 0 40 28" className="w-10 drop-shadow-[0_4px_4px_rgba(27,35,64,0.2)]">
              <path d="M0 14 40 0 26 28 18 17z" fill="#fff" stroke="#1b2340" strokeOpacity="0.2" />
              <path d="M18 17 40 0 14 22z" fill="#dfe8ff" />
            </svg>
          </div>

          <ol data-cards data-reveal="scroll" className="relative grid gap-6 md:grid-cols-3 md:gap-8">
            {STEPS.map((s, i) => {
              const Art = ART[s.art];
              return (
                <li
                  key={s.title}
                  data-step
                  className="relative flex flex-col rounded-[28px] bg-surface p-6 shadow-[0_6px_0_rgba(27,35,64,0.06),0_30px_60px_-40px_rgba(27,35,64,0.5)] ring-1 ring-ink/6 md:p-7"
                >
                  <div className="grid h-40 place-items-center rounded-2xl bg-[linear-gradient(160deg,#fff4e0,#eaf3ff)]">
                    <Art />
                  </div>
                  <span
                    data-badge
                    aria-hidden
                    className="absolute top-4 left-4 grid size-11 place-items-center rounded-full bg-accent font-display text-lg font-bold text-ink shadow-[0_4px_0_#c9921a]"
                  >
                    {i + 1}
                  </span>
                  <h3 className="mt-5 font-display text-h3 font-semibold text-ink">
                    <span className="sr-only">Step {i + 1}: </span>
                    {s.title}
                  </h3>
                  <p className="mt-2 text-body text-muted">{s.body}</p>
                </li>
              );
            })}
          </ol>
        </div>

        <h3 className="mt-14 font-display text-sm font-medium tracking-[0.14em] text-brand-strong uppercase md:mt-16">
          What every course includes
        </h3>
        <Reveal as="ul" stagger={STAGGER.card / 2} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {INCLUDES.map((f) => (
            <li
              key={f.title}
              className="group rounded-2xl bg-surface p-5 ring-1 ring-ink/6 shadow-[0_6px_0_rgba(27,35,64,0.06),0_24px_50px_-36px_rgba(27,35,64,0.5)] transition-shadow duration-300 hover:shadow-[0_6px_0_rgba(27,35,64,0.06),0_40px_70px_-34px_rgba(27,35,64,0.55)]"
            >
              <span aria-hidden className="grid size-9 place-items-center rounded-lg font-display text-sm font-bold text-ink" style={{ background: f.color }}>
                {f.mark}
              </span>
              <p className="mt-3 font-display text-lg font-semibold text-ink">{f.title}</p>
              <p className="mt-1 text-sm text-muted">{f.body}</p>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
