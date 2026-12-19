"use client";

import { useRef, type ElementType, type ReactNode } from "react";
import { DUR, EASE, gsap, REVEAL, ScrollTrigger, SplitText, STAGGER, useGSAP } from "@/lib/motion";
import { Accent } from "./accent";
import { bootFlags, intro } from "./site-status";

/**
 * How reveals avoid both a flash and hidden text:
 * - CSS pre-hides [data-reveal="scroll"] only when the boot script set
 *   data-motion="ok", and [data-reveal="intro"] only while the first-visit
 *   loader is up (so the hero's text renders immediately on return visits).
 * - As soon as JS takes over an element it sets data-revealed (dropping the
 *   CSS rule) in the same tick GSAP sets its start state.
 * - If scripts never run, a CSS failsafe shows everything after 3 s.
 */
type Mode = "scroll" | "intro";

/** Intro delays, after the loader: the planet goes first, then the text (spec §3). */
const INTRO_TEXT_DELAY = 0.45;

function takeOver(el: HTMLElement) {
  el.dataset.revealed = "";
}

/** Rises 32 px into place: on scroll (top passes 85% of the viewport) or with the hero intro. */
export function Reveal({
  children,
  as: Tag = "div",
  mode = "scroll",
  delay = 0,
  className,
  stagger,
}: {
  children: ReactNode;
  as?: ElementType;
  mode?: Mode;
  delay?: number;
  className?: string;
  /** Reveal direct children one by one (cards) instead of the whole block. */
  stagger?: number;
}) {
  const ref = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      const { motionOk, loaderOn } = bootFlags();
      const targets = stagger ? Array.from(el.children) : el;
      if (!motionOk || (mode === "intro" && !loaderOn)) return takeOver(el);

      gsap.set(targets, { opacity: 0, y: REVEAL.y });
      takeOver(el);
      const vars = { opacity: 1, y: 0, duration: DUR.base, ease: EASE.story, stagger: stagger ?? 0 };
      if (mode === "intro") {
        return intro.on(() => gsap.to(targets, { ...vars, delay: INTRO_TEXT_DELAY + delay }));
      }
      gsap.to(targets, { ...vars, delay, scrollTrigger: { trigger: el, start: REVEAL.start, once: true } });
    },
    { scope: ref },
  );

  return (
    <Tag ref={ref} data-reveal={mode} className={className}>
      {children}
    </Tag>
  );
}

/**
 * Headline split into words (SplitText); each word slides up out of its own
 * clipped slot, then the accent letters wiggle (rotate -8° → 0°, bounce).
 * Copy uses *x* accent markers (see Accent).
 */
export function SplitHeading({
  text,
  as: Tag = "h2",
  mode = "scroll",
  delay = 0,
  className,
}: {
  text: string;
  as?: ElementType;
  mode?: Mode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      const { motionOk, loaderOn } = bootFlags();
      if (!motionOk || (mode === "intro" && !loaderOn)) return takeOver(el);

      // aria: "auto" puts the full sentence in an aria-label and hides the split pieces.
      const split = SplitText.create(el, { type: "words", mask: "words", aria: "auto" });
      // The masks clip glyph overhangs and text-shadow halos, so the split is undone
      // once the words have landed: the settled heading is plain text again.
      const accents = el.querySelectorAll<HTMLElement>(".accent-letter");
      gsap.set(split.words, { yPercent: 110 });
      gsap.set(accents, { rotation: -8, transformOrigin: "50% 80%" });
      takeOver(el);

      const tl = gsap
        .timeline({ paused: true, onComplete: () => split.revert() })
        .to(split.words, { yPercent: 0, duration: DUR.base + 0.2, ease: EASE.story, stagger: STAGGER.word })
        .fromTo(accents, { rotation: -8 }, { rotation: 0, duration: 0.6, ease: "elastic.out(1, 0.5)" }, ">-0.35");

      if (mode === "intro") return intro.on(() => tl.delay(INTRO_TEXT_DELAY + delay).play());
      ScrollTrigger.create({ trigger: el, start: REVEAL.start, once: true, onEnter: () => tl.delay(delay).play() });
    },
    { scope: ref },
  );

  return (
    <Tag ref={ref} data-reveal={mode} className={className}>
      <Accent text={text} />
    </Tag>
  );
}
