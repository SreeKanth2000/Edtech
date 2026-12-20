"use client";

import Lenis from "lenis";
import { isHistoryNavigation } from "@/components/page-transition";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { gsap, prefersReducedMotion, ScrollTrigger } from "@/lib/motion";

const LenisContext = createContext<Lenis | null>(null);

/** The page's Lenis instance, or null (reduced motion, or not mounted yet). */
export const useLenis = () => useContext(LenisContext);

/** Scroll to an element or position: smooth through Lenis when it's running, native otherwise. */
export function scrollToTarget(lenis: Lenis | null, target: HTMLElement | number, offset = 0) {
  if (lenis) {
    lenis.scrollTo(target, { offset, duration: 1.4 });
    return;
  }
  const top = typeof target === "number" ? target : target.getBoundingClientRect().top + window.scrollY + offset;
  window.scrollTo({ top, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

/**
 * Weighty smooth scrolling for marketing pages, driven by GSAP's ticker so
 * ScrollTrigger animations stay in step with it. Off for reduced motion:
 * the page then scrolls natively.
 */
export function SmoothScroll({ children }: { children: React.ReactNode }) {
  const [lenis, setLenis] = useState<Lenis | null>(null);
  const path = usePathname();

  useEffect(() => {
    if (prefersReducedMotion()) return;

    const instance = new Lenis({
      lerp: 0.085,
      wheelMultiplier: 0.9,
      touchMultiplier: 1.2,
      anchors: { offset: -88 },
      autoRaf: false,
    });
    // The first-visit loader owns the screen until it finishes; it calls start().
    if (document.documentElement.dataset.loader === "on") instance.stop();
    instance.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => instance.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    setLenis(instance);

    return () => {
      gsap.ticker.remove(tick);
      instance.destroy();
      setLenis(null);
    };
  }, []);

  // New marketing page: start at the top (Back/Forward keeps the restored
  // position) and re-measure every ScrollTrigger.
  useEffect(() => {
    if (!isHistoryNavigation()) lenis?.scrollTo(0, { immediate: true, force: true });
    const id = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => cancelAnimationFrame(id);
  }, [path, lenis]);

  return <LenisContext.Provider value={lenis}>{children}</LenisContext.Provider>;
}
