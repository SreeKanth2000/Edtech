"use client";

import { useRef } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/motion";
import { MarketingButton } from "./button";
import { SplitHeading } from "./reveal";
import { bootFlags } from "./site-status";

/** Torn-paper top edge: the same points flat (closed) and jagged (torn open), so GSAP can tween between them. */
const TEAR_X = Array.from({ length: 25 }, (_, i) => i * 60);
const TEAR_Y = TEAR_X.map((_, i) => (i % 2 ? 18 : 38) + ((i * 37) % 13) - 6);
const edge = (ys: number[]) => `M0 60 ${TEAR_X.map((x, i) => `L${x} ${ys[i]}`).join(" ")} L1440 60 Z`;
const TORN = edge(TEAR_Y);
const FLAT = edge(TEAR_Y.map(() => 60));

const CONFETTI = [
  { l: 6, t: 22, s: 18, c: "#ffc83d", shape: "tri" },
  { l: 14, t: 70, s: 12, c: "#3dd6a3", shape: "sq" },
  { l: 24, t: 38, s: 10, c: "#ffffff", shape: "tri" },
  { l: 78, t: 18, s: 16, c: "#ff6b5e", shape: "sq" },
  { l: 88, t: 62, s: 20, c: "#ffc83d", shape: "tri" },
  { l: 70, t: 80, s: 11, c: "#3dd6a3", shape: "tri" },
  { l: 94, t: 30, s: 9, c: "#ffffff", shape: "sq" },
  { l: 40, t: 84, s: 13, c: "#ff6b5e", shape: "tri" },
] as const;

/**
 * Final call to action (spec §11): a brand-blue band whose torn-paper top edge
 * tears open on enter, with paper confetti slowly drifting.
 */
export function FinalCta() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      if (!bootFlags().motionOk) return;
      const path = root.current?.querySelector("[data-tear]");
      if (path) {
        gsap.set(path, { attr: { d: FLAT } });
        ScrollTrigger.create({
          trigger: root.current,
          start: "top 85%",
          once: true,
          onEnter: () => gsap.to(path, { attr: { d: TORN }, duration: 0.8, ease: "power2.out" }),
        });
      }
      gsap.utils.toArray<HTMLElement>("[data-confetti]").forEach((el, i) => {
        gsap.to(el, {
          x: gsap.utils.random(-30, 30),
          y: gsap.utils.random(-26, 26),
          rotation: gsap.utils.random(-160, 160),
          duration: gsap.utils.random(5, 9),
          ease: "sine.inOut",
          repeat: -1,
          yoyo: true,
          delay: i * 0.2,
        });
      });
    },
    { scope: root },
  );

  return (
    <section ref={root} className="relative z-10 bg-bg pt-10">
      <svg aria-hidden viewBox="0 0 1440 60" preserveAspectRatio="none" className="block h-10 w-full md:h-14">
        <path data-tear d={TORN} fill="var(--brand-strong)" />
      </svg>
      <div className="relative -mt-px overflow-hidden bg-brand-strong text-white">
        {CONFETTI.map((c, i) => (
          <span
            key={i}
            data-confetti
            aria-hidden
            className="absolute opacity-80"
            style={{
              left: `${c.l}%`,
              top: `${c.t}%`,
              width: c.s,
              height: c.s,
              background: c.c,
              clipPath: c.shape === "tri" ? "polygon(50% 0, 100% 100%, 0 100%)" : undefined,
              borderRadius: c.shape === "sq" ? 3 : undefined,
            }}
          />
        ))}
        <div className="container-site relative py-24 text-center md:py-36">
          <SplitHeading text="Ready to *s*tart?" className="font-display text-display font-semibold tracking-tight" />
          <p className="mx-auto mt-5 max-w-xl text-body text-white/90">Create a free account and watch your first lesson today.</p>
          <div className="mt-10 flex justify-center">
            <MarketingButton href="/signup" variant="sun" size="lg">
              Start learning
            </MarketingButton>
          </div>
        </div>
      </div>
    </section>
  );
}
