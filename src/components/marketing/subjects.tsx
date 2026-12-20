"use client";

import { qualificationHref } from "@/lib/content/catalogue";
import Link from "@/components/app-link";
import { useId, useRef, useState } from "react";
import { DUR, EASE, gsap, useGSAP } from "@/lib/motion";
import { Reveal, SplitHeading } from "./reveal";
import { stage } from "./planet/state";
import { bootFlags } from "./site-status";
import { SUBJECTS } from "./subjects-data";



/** A small folded-paper tile with the subject's mark. */
function PaperIcon({ color, glyph }: { color: string; glyph: string }) {
  return (
    <span
      aria-hidden
      className="relative grid size-11 shrink-0 place-items-center rounded-lg font-display text-base font-semibold text-ink shadow-[0_3px_0_rgba(27,35,64,0.12)] md:size-14 md:text-lg"
      style={{ background: color, clipPath: "polygon(0 0, 72% 0, 100% 28%, 100% 100%, 0 100%)" }}
    >
      {/* The folded-down corner. */}
      <span className="absolute top-0 right-0 size-[28%] rounded-bl-md bg-white/55" />
      <span className={`relative ${glyph.length > 2 ? "text-[0.7rem] md:text-sm" : ""}`}>{glyph}</span>
    </span>
  );
}

/**
 * Subjects (spec §5): one full-width row per qualification, one open at a time. Opening a row
 * unfolds its panel like paper (rotateX -90° → 0°, back.out, 0.6 s). Each row
 * is a disclosure button; its panel is a region labelled by that button.
 */
export function Subjects() {
  const root = useRef<HTMLElement>(null);
  const uid = useId();
  const [open, setOpen] = useState<number | null>(0);
  const [leaving, setLeaving] = useState<number | null>(null);

  const toggle = (i: number) => {
    setLeaving(open);
    setOpen(open === i ? null : i);
  };

  useGSAP(
    () => {
      const animate = bootFlags().motionOk;
      const panel = (i: number) => root.current?.querySelector<HTMLElement>(`[data-panel="${i}"]`);

      if (leaving !== null && leaving !== open) {
        const el = panel(leaving);
        if (el && animate) {
          gsap.to(el, { height: 0, duration: DUR.fast + 0.1, ease: EASE.inOut, onComplete: () => setLeaving(null) });
        } else setLeaving(null);
      }
      if (open !== null) {
        const el = panel(open);
        const fold = el?.querySelector<HTMLElement>("[data-fold]");
        if (!el || !fold) return;
        if (!animate) return void gsap.set(el, { height: "auto" });
        gsap.fromTo(el, { height: 0 }, { height: "auto", duration: DUR.base, ease: EASE.out });
        gsap.fromTo(
          fold,
          { rotationX: -90, opacity: 0, transformOrigin: "50% 0%", transformPerspective: 900 },
          { rotationX: 0, opacity: 1, duration: DUR.base, ease: EASE.bounce },
        );
      }
    },
    { scope: root, dependencies: [open] },
  );

  return (
    <section ref={root} id="subjects" className="relative z-10 bg-bg" onMouseLeave={() => (stage.focusSubject = open ?? -1)}>
      <div className="container-site section-pad-compact">
        <SplitHeading text="Three syllabi, *o*ne place." className="font-display text-h2 font-semibold tracking-tight text-ink" />

        <Reveal as="ul" stagger={0.06} className="mt-8 border-t-2 border-ink/10 md:mt-10 lg:max-w-[60%]">
          {SUBJECTS.map((s, i) => {
            const isOpen = open === i;
            const shown = isOpen || leaving === i;
            return (
              <li key={s.slug} className="border-b-2 border-ink/10">
                <h3>
                  <button
                    type="button"
                    id={`${uid}-b${i}`}
                    aria-expanded={isOpen}
                    aria-controls={`${uid}-p${i}`}
                    onClick={() => toggle(i)}
                    onMouseEnter={() => (stage.focusSubject = i)}
                    onFocus={() => (stage.focusSubject = i)}
                    className="group relative flex w-full items-center gap-4 overflow-hidden py-4 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-brand-strong md:gap-6 md:py-5"
                  >
                    {/* Hover: the subject's colour fills the row from the left. */}
                    <span
                      aria-hidden
                      className="absolute inset-0 origin-left scale-x-0 transition-transform duration-350 ease-out group-hover:scale-x-100 motion-reduce:transition-none"
                      style={{ background: `color-mix(in oklab, ${s.color} 22%, var(--bg))` }}
                    />
                    <span className="relative flex flex-1 items-center gap-4 transition-transform duration-350 ease-out group-hover:translate-x-3 motion-reduce:transition-none md:gap-6">
                      <PaperIcon color={s.color} glyph={s.glyph} />
                      <span className="font-display text-[clamp(1.5rem,1.1rem+1.8vw,2.6rem)] leading-tight font-semibold tracking-tight text-ink">
                        {s.name}
                      </span>
                    </span>
                    {/* "+" that turns into "−" when open. */}
                    <span
                      aria-hidden
                      className={`relative mr-1 grid size-11 shrink-0 place-items-center rounded-full ring-2 transition-[background-color,box-shadow] duration-250 md:size-12 ${
                        isOpen ? "bg-ink ring-ink" : "bg-surface ring-ink/15 group-hover:ring-ink/40"
                      }`}
                    >
                      <span className={`absolute h-0.5 w-4 rounded-full ${isOpen ? "bg-surface" : "bg-ink"}`} />
                      <span
                        className={`absolute h-4 w-0.5 rounded-full transition-transform duration-250 ${isOpen ? "scale-y-0 bg-surface" : "bg-ink"}`}
                      />
                    </span>
                  </button>
                </h3>
                <div
                  id={`${uid}-p${i}`}
                  role="region"
                  aria-labelledby={`${uid}-b${i}`}
                  data-panel={i}
                  hidden={!shown}
                  className="overflow-hidden"
                >
                  <div data-fold className="pb-7 md:pl-20">
                    <div
                      className="rounded-2xl p-5 md:max-w-3xl md:p-7"
                      style={{ background: `color-mix(in oklab, ${s.color} 14%, var(--surface))` }}
                    >
                      <p className="text-body text-ink/85">{s.body}</p>
                      <p className="mt-4 font-display text-xs font-semibold tracking-[0.14em] text-ink/70 uppercase">
                        Syllabus units · {s.version}
                      </p>
                      <ul className="mt-2 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                        {s.units.map((u) => (
                          <li key={u} className="flex gap-2 text-sm text-ink/85">
                            <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full" style={{ background: s.color }} />
                            {u}
                          </li>
                        ))}
                      </ul>
                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        {s.chips.map((c) => (
                          <span key={c} className="rounded-full bg-surface px-3 py-1 font-display text-sm font-semibold text-ink ring-1 ring-ink/10">
                            {c}
                          </span>
                        ))}
                        <Link
                          href={qualificationHref(s.slug)}
                          className="link-draw ml-auto font-display font-semibold text-brand-strong"
                        >
                          View {s.name} courses <span aria-hidden>→</span>
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </Reveal>
      </div>
    </section>
  );
}
