"use client";

import { useState } from "react";
import { Button } from "@/components/ui";

/** One card at a time; tap (or Space) turns it over with a 3D flip. */
export function FlashcardDeck({ cards }: { cards: { front: string; back: string }[] }) {
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  if (!cards.length) return null;
  const card = cards[i];
  const go = (d: -1 | 1) => {
    setFlipped(false);
    setI((n) => (n + d + cards.length) % cards.length);
  };

  return (
    <div className="max-w-xl">
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        aria-label={flipped ? "Show the front" : "Show the answer"}
        className="group block w-full [perspective:1200px] focus-visible:outline-none"
      >
        <div
          key={i}
          className="pop-in relative aspect-[3/2] w-full transition-transform duration-[var(--dur-panel)] ease-pop [transform-style:preserve-3d] motion-reduce:transition-none"
          style={{ transform: flipped ? "rotateY(180deg)" : "none" }}
        >
          <div className="absolute inset-0 flex items-center justify-center rounded-3xl border border-line bg-surface p-8 text-center font-display text-2xl font-semibold shadow-[0_24px_60px_-40px_rgb(26_43_74/0.5)] [backface-visibility:hidden] group-focus-visible:ring-2 group-focus-visible:ring-brand">
            {card.front}
          </div>
          <div className="absolute inset-0 flex items-center justify-center overflow-auto rounded-3xl border border-brand-strong/30 bg-brand/5 p-8 text-center text-lg leading-relaxed [backface-visibility:hidden] [transform:rotateY(180deg)]">
            {card.back}
          </div>
        </div>
      </button>
      <div className="mt-5 flex items-center justify-between gap-3">
        <Button type="button" variant="secondary" onClick={() => go(-1)}>
          ← Previous
        </Button>
        <span className="text-sm tabular-nums text-muted" aria-live="polite">
          {i + 1} / {cards.length}
        </span>
        <Button type="button" variant="secondary" onClick={() => go(1)}>
          Next →
        </Button>
      </div>
    </div>
  );
}
