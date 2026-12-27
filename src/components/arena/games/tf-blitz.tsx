"use client";

import { useEffect, useRef, useState } from "react";
import type { ItemOf } from "@/lib/arena/content";
import { answer, type GameProps } from "../engine/types";
import { useDeck } from "./use-deck";
import { Glyph } from "../icons";

/** Swipe right for true, left for false. Right answers add a second to the clock. */
export default function TfBlitz(p: GameProps) {
  const deck = useDeck(p, () => p.items.filter((i) => i.type === "tf"));
  useEffect(() => p.round.setup({ seconds: 30 }), [p.round]);
  const card = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; dx: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const item = deck.current as ItemOf<"tf"> | null;

  const decide = async (truth: boolean) => {
    if (!item || busy || !card.current) return;
    setBusy(true);
    const el = card.current;
    const v = await answer(p, item, String(truth), el, { loseLife: false });
    if (v.correct) p.round.addTime(1000);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    await el.animate([{ transform: el.style.transform || "none" }, { transform: reduce ? "none" : `translateX(${truth ? 120 : -120}%) rotate(${truth ? 14 : -14}deg)`, opacity: 0 }], { duration: reduce ? 120 : 260, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "forwards" }).finished.catch(() => {});
    el.style.transform = "";
    deck.next();
    setBusy(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "t") decide(true);
      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "f") decide(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!item) return null;
  return (
    <div className="space-y-5">
      <div className="relative mx-auto grid h-72 max-w-lg place-items-center">
        <div
          key={deck.key}
          ref={card}
          className="arena-panel arena-unfold absolute inset-0 grid cursor-grab touch-none place-items-center p-8 text-center select-none active:cursor-grabbing"
          onPointerDown={(e) => {
            drag.current = { x: e.clientX, dx: 0 };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            drag.current.dx = e.clientX - drag.current.x;
            e.currentTarget.style.transform = `translateX(${drag.current.dx}px) rotate(${drag.current.dx / 18}deg)`;
          }}
          onPointerUp={(e) => {
            const dx = drag.current?.dx ?? 0;
            drag.current = null;
            if (Math.abs(dx) > 80) decide(dx > 0);
            else e.currentTarget.animate([{ transform: e.currentTarget.style.transform }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(0.23, 1, 0.32, 1)" }).onfinish = () => card.current && (card.current.style.transform = "");
          }}
        >
          <p className="text-balance font-display text-2xl text-ink">{item.statement}</p>
        </div>
      </div>
      <div className="mx-auto grid max-w-lg grid-cols-2 gap-3">
        <button type="button" disabled={busy} onClick={() => decide(false)} className="arena-btn flex items-center justify-center gap-2 rounded-2xl bg-coral py-4 font-display text-xl text-white">
          <Glyph name="back" /> False
        </button>
        <button type="button" disabled={busy} onClick={() => decide(true)} className="arena-btn flex items-center justify-center gap-2 rounded-2xl bg-mint py-4 font-display text-xl text-ink">
          True <Glyph name="back" className="rotate-180" />
        </button>
      </div>
      <p className="text-center text-xs text-muted">Swipe or drag the card, or use the arrow keys</p>
    </div>
  );
}
