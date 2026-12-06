"use client";

import { useRef } from "react";
import { bootFlags } from "@/components/marketing/site-status";
import { DUR, EASE, gsap, useGSAP } from "@/lib/motion";

/** Set after the first page has rendered: only later navigations play the transition. */
let navigated = false;

/**
 * Page transitions between marketing pages: the new page rises in softly
 * under a brief paper-coloured wipe. Not on the first load (the loader and
 * hero intro own that) and not for reduced motion.
 */
export default function SiteTemplate({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const first = !navigated;
      navigated = true;
      if (first || !bootFlags().motionOk) return;
      const wipe = root.current?.querySelector<HTMLElement>("[data-wipe]");
      const page = root.current?.querySelector<HTMLElement>("[data-page]");
      if (!wipe || !page) return;
      gsap
        .timeline()
        .fromTo(wipe, { yPercent: 0, autoAlpha: 1 }, { yPercent: -100, duration: DUR.base + 0.1, ease: EASE.inOut })
        .set(wipe, { autoAlpha: 0 })
        .fromTo(page, { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: DUR.base, ease: EASE.out, clearProps: "transform" }, 0.15);
    },
    { scope: root },
  );

  return (
    <div ref={root}>
      <div
        data-wipe
        aria-hidden
        className="pointer-events-none invisible fixed inset-0 z-[55] bg-[linear-gradient(180deg,var(--bg)_0%,var(--bg)_96%,rgba(27,35,64,0.08)_100%)]"
      />
      <div data-page>{children}</div>
    </div>
  );
}
