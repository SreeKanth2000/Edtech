"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Site-wide effects, mounted once in the root layout.
 *
 * Low-power flag: on weak devices (≤ 4 cores and ≤ 4 GB, or Data Saver) it sets
 * html[data-lowfx], and CSS drops backdrop blur and parallax there.
 *
 * Parallax: any element with data-depth="n" drifts up to n px toward the pointer
 * and slides n % of the scroll distance (capped), on its own transform (the
 * `translate` property, written per element: never through a CSS variable on a
 * parent, which would restyle every child). One write per element per frame,
 * mouse/trackpad only for the pointer part, and nothing at all with reduced motion
 * or on low-power devices. Marketing and Brain Arena layers use depths of 8–24;
 * dashboards stay light (2–6).
 */
export function Effects() {
  const path = usePathname();

  useEffect(() => {
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    const weak = ((nav.hardwareConcurrency || 8) <= 4 && (nav.deviceMemory ?? 8) <= 4) || Boolean(nav.connection?.saveData);
    if (weak) document.documentElement.dataset.lowfx = "";
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (document.documentElement.dataset.lowfx !== undefined) return;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    let layers: { el: HTMLElement; depth: number }[] = [];
    const collect = () => {
      layers = Array.from(document.querySelectorAll<HTMLElement>("[data-depth]")).map((el) => ({ el, depth: Number(el.dataset.depth) || 0 }));
    };
    collect();
    // Pages stream in after navigation: look again once they've settled.
    const later = window.setTimeout(collect, 600);

    let px = 0, py = 0, tx = 0, ty = 0, frame = 0;
    const draw = () => {
      frame = 0;
      // Ease toward the pointer so the layers glide rather than snap.
      tx += (px - tx) * 0.12;
      ty += (py - ty) * 0.12;
      const scroll = window.scrollY;
      for (const { el, depth } of layers) {
        const sy = Math.max(-depth * 4, Math.min(depth * 4, -scroll * depth * 0.01));
        el.style.translate = `${(tx * depth).toFixed(2)}px ${(ty * depth + sy).toFixed(2)}px`;
      }
      if (Math.abs(px - tx) > 0.001 || Math.abs(py - ty) > 0.001) frame = requestAnimationFrame(draw);
    };
    const kick = () => {
      if (!frame && layers.length) frame = requestAnimationFrame(draw);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      px = (e.clientX / window.innerWidth - 0.5) * 2;
      py = (e.clientY / window.innerHeight - 0.5) * 2;
      kick();
    };
    if (fine) window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", kick, { passive: true });
    kick();
    return () => {
      window.clearTimeout(later);
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", kick);
      for (const { el } of layers) el.style.translate = "";
    };
  }, [path]);

  return null;
}
