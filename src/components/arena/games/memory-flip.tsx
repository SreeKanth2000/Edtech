"use client";

import { useState } from "react";
import { shuffle } from "@/lib/arena/content";
import { sfx } from "../engine/sound";
import { answer, type GameProps } from "../engine/types";
import { pairsOf } from "./pairs";

type Card = { key: string; pairId: string; side: "term" | "def"; text: string };

/** Twelve cards face down: find each term and its definition. Fewer misses, higher score. */
export default function MemoryFlip(p: GameProps) {
  const [{ cards, pairs }] = useState(() => {
    const ps = pairsOf(p.items, 6, p.rnd);
    const cs: Card[] = ps.flatMap((x) => [
      { key: `${x.id}-t`, pairId: x.id, side: "term" as const, text: x.term },
      { key: `${x.id}-d`, pairId: x.id, side: "def" as const, text: x.definition },
    ]);
    return { cards: shuffle(cs, p.rnd), pairs: new Map(ps.map((x) => [x.id, x])) };
  });
  const [open, setOpen] = useState<string[]>([]);
  const [found, setFound] = useState<Set<string>>(new Set());

  const flip = async (c: Card, el: HTMLElement) => {
    if (open.length === 2 || open.includes(c.key) || found.has(c.pairId)) return;
    sfx("flip");
    const next = [...open, c.key];
    setOpen(next);
    if (next.length < 2) return;
    const [a, b] = next.map((k) => cards.find((x) => x.key === k)!);
    // A pair is a term and its own definition; checking goes through the judge like every game.
    const def = a.side === "def" ? a : b;
    const term = a.side === "term" ? a : b;
    const sameSide = a.side === b.side;
    const v = sameSide ? { correct: false } : await answer(p, pairs.get(def.pairId)!, term.text, el, { loseLife: false, base: 150 });
    if (sameSide) p.round.wrong(null, el);
    setTimeout(
      () => {
        if (v.correct) {
          const f = new Set(found).add(def.pairId);
          setFound(f);
          if (f.size === pairs.size) p.round.finish({ won: true });
        }
        setOpen([]);
      },
      v.correct ? 350 : 900,
    );
  };

  return (
    <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-4" aria-label="Memory cards">
      {cards.map((c, i) => {
        const up = open.includes(c.key) || found.has(c.pairId);
        return (
          <li key={c.key} className="rise-in" style={{ animationDelay: `${i * 30}ms` }}>
            <button type="button" onClick={(e) => flip(c, e.currentTarget)} aria-label={up ? c.text : `Card ${i + 1}, face down`} data-flipped={up} className="flip arena-memory h-32 w-full sm:h-36">
              <span className="flip-inner block h-full w-full">
                <span className="flip-front arena-memory-back grid place-items-center rounded-2xl" aria-hidden="true" />
                <span className={`flip-back grid place-items-center overflow-hidden rounded-2xl border-2 p-2 text-center ${found.has(c.pairId) ? "border-mint bg-mint/15" : "border-line bg-surface"} ${c.side === "term" ? "font-display text-lg text-ink" : "text-xs leading-snug text-ink"}`}>
                  {c.text}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
